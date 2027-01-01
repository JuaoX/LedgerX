// Adaptador local para testar React e o SQL sem servidor HTTP, Spring ou Kafka.
const { chromium } = require('playwright-core'),
  { PGlite } = require('@electric-sql/pglite'),
  fs = require('fs'),
  assert = require('node:assert/strict')
;(async () => {
  const db = await PGlite.create(),
    browser = await chromium.launch({ channel: 'chrome' })
  try {
    const sql = async (q, args = []) => (await db.query(q, args)).rows
    const dir = 'backend/src/main/resources/db/migration/'
    for (const name of fs.readdirSync(dir)) await db.exec(fs.readFileSync(dir + name, 'utf8'))
    const page = await browser.newPage({
      reducedMotion: 'reduce',
      viewport: { width: 1360, height: 975 },
    })
    page.setDefaultTimeout(4000)
    await require('./assets.cjs')(page)
    page.on('pageerror', console.error)
    let login = null,
      attempts = []
    await page.route('**/api/**', async (route) => {
      const req = route.request(),
        path = new URL(req.url()).pathname.slice(5)
      let json = {}
      if (path === 'login') login = new URLSearchParams(req.postData()).get('username')
      if (path === 'logout') login = null
      if (path === 'session') json = { login, csrf: 'fixture', admin: login === 'admin' }
      if (path === 'accounts')
        json = await sql(
          'select number,balance::text as balance,label from account where owner_login=$1 order by number',
          [login],
        )
      if (path.endsWith('statement'))
        json = {
          next: null,
          entries: await sql(
            'select p.sequence,m.id,m.created_at as date,p.delta::text as delta,case when p.delta>0 then m.source else m.destination end as counterparty,m.original,r.id is not null as reversed from posting p join movement m on m.id=p.movement_id left join movement r on r.original=m.id where p.account_no=$1 order by sequence desc',
            [path.split('/')[1]],
          ),
        }
      if (path === 'transfers') {
        const { from, to, cents } = req.postDataJSON()
        const key = req.headers()['idempotency-key']
        attempts.push(key)
        json = (await sql('select transfer($1,$2,$3,$4,$5,null) id', [login, key, from, to, cents]))[0]
        if (attempts.length === 1) return route.abort()
      }
      if (path.endsWith('reversal'))
        json = (
          await sql('select transfer($1,$2,null,null,null,$3) id', [
            login,
            req.headers()['idempotency-key'],
            path.split('/')[1],
          ])
        )[0]
      return route.fulfill({ json })
    })
    await page.goto('http://localhost:4107/')
    fs.mkdirSync('results', { recursive: true })
    await page.evaluate(() => document.fonts.ready)
    for (const width of [320, 390, 820, 1440]) {
      await page.setViewportSize({ width, height: 960 })
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
    }
    await page.screenshot({ path: 'results/inicio.png' })
    await page.setViewportSize({ width: 1360, height: 975 })
    const click = (text) => page.getByText(text, { exact: true }).first().click()
    async function enter(name) {
      await click('Acessar conta')
      await page.locator('dialog select').selectOption(name)
      await page.locator('[type=password]').fill('fixture')
      await click('Entrar')
      await page.locator('.balance').waitFor()
    }
    await enter('ana')
    await page.getByLabel('Conta de destino').selectOption('2001')
    await page.getByLabel('Valor (R$)').fill('25,00')
    await click('Revisar transferência')
    await click('Confirmar')
    await click('Tentar novamente')
    const id = await page.locator('[role=status] code').innerText()
    assert.equal(attempts[0], attempts[1])
    assert.equal(attempts.length, 2)
    assert.equal((await sql('select balance from account where number=1001'))[0].balance, 422500)
    await click('Sair')
    await enter('admin')
    await click('Estornar')
    await page.getByLabel('Código da transferência').fill(id)
    await click('Revisar estorno')
    await click('Confirmar')
    await page.locator('[role=status]').waitFor()
    await click('Sair')
    await enter('ana')
    await page.getByText('Estorno · Conta 2001').waitFor()
    assert.equal((await sql('select balance from account where number=1001'))[0].balance, 425000)
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: 'results/painel.png', fullPage: true })
    for (let width of [320, 390, 768, 1280]) {
      await page.setViewportSize({ width, height: 820 })
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
    }
    console.log('OK: fluxo UI / PGlite, mesma chave no retry e saldo restaurado. Sem Spring.')
  } finally {
    await browser.close()
    await db.close()
  }
})()
