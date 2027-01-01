import assert from 'node:assert/strict'
import { chromium, expect } from '@playwright/test'
import { preview } from 'vite'

const server = process.env.PAGES_URL ? null : await preview({
  configFile: 'pages.config.mjs',
  preview: { host: '127.0.0.1', port: 4173 },
})
const url = process.env.PAGES_URL ?? `http://127.0.0.1:${server.httpServer.address().port}/LedgerX/`
const browser = await chromium.launch(process.env.LEDGER_CHROME ? { channel: 'chrome' } : {})
const errors = []
try {
  const context = await browser.newContext({ reducedMotion: 'reduce' })
  const assetTypes = new Set()
  context.on('request', (request) => {
    if (!request.url().startsWith('http')) return
    const parsed = new URL(request.url())
    if (!request.url().startsWith(url) || parsed.pathname.includes('/api/') || request.method() !== 'GET')
      errors.push('Requisição inesperada: ' + parsed.pathname)
    assetTypes.add(parsed.pathname.split('.').at(-1))
  })
  context.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.status() + ' ' + r.url())
  })
  context.on('page', (p) => {
    p.setDefaultTimeout(12000)
    p.on('pageerror', (e) => errors.push(e.message))
  })
  const page = await context.newPage()
  const click = (name, tab = page) => tab.getByRole('button', { name, exact: true }).click()
  async function enter(name, tab = page) {
    await click('Acessar conta', tab)
    await expect(tab.locator('[type=password]')).toHaveCount(0)
    await tab.locator('dialog select').selectOption(name)
    await click('Entrar', tab)
    await tab.locator('.balance, dialog [role=alert]').first().waitFor({ timeout: 60000 })
    assert.equal(await tab.locator('dialog [role=alert]').count(), 0)
    await expect(tab.locator('.demo-notice')).toContainText('sem backend Java nem Kafka')
    assert.equal(tab.url(), url)
  }
  async function send(amount) {
    await page.getByLabel('Conta de destino').selectOption('2001')
    await page.getByLabel('Valor (R$)').fill(amount)
    await click('Revisar transferência')
    await click('Confirmar')
  }
  async function undo(id) {
    await page.getByLabel('Código da transferência').fill(id)
    await click('Revisar estorno')
    await click('Confirmar')
  }
  const balance = (value, tab = page) => expect(tab.locator('.balance strong')).toHaveText('R$ ' + value)
  await page.goto(url)
  await expect(page.locator('.demo-notice')).toContainText('sem backend Java nem Kafka')
  await page.evaluate(() => document.fonts.ready)
  for (const width of [320, 390, 820, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
    if (process.env.CAPTURE_DEMO && [390, 1440].includes(width))
      await page.screenshot({ path: '../results/demo-' + width + '.png' })
  }
  assert(!assetTypes.has('wasm'))
  await enter('ana')
  assert(assetTypes.has('wasm') && assetTypes.has('data'))
  await expect(page.getByLabel('Conta de origem').locator('option')).toHaveCount(2)
  await expect(page.getByRole('button', { name: 'Estornar' })).toHaveCount(0)
  await balance('4.250,00')
  await send('5000')
  await expect(page.getByRole('alert')).toContainText('Saldo insuficiente')
  await balance('4.250,00')
  await send('25,00')
  await balance('4.225,00')
  const id = await page.locator('[role=status] code').innerText()
  await click('Sair')
  await enter('leo')
  await balance('3.025,00')
  await expect(page.getByLabel('Conta de origem').locator('option')).toHaveCount(1)
  await expect(page.locator('article').first()).toContainText('Recebido · Conta 1001')
  await expect(page.locator('article').first()).not.toContainText('Invalid Date')
  console.log('PASS perfis, saldo insuficiente, transferência e extrato')

  const other = await context.newPage()
  await other.goto(url)
  await enter('leo', other)
  await balance('3.000,00', other)
  await other.close()
  await balance('3.025,00')
  console.log('PASS isolamento entre abas')

  await click('Sair')
  await enter('admin')
  await click('Estornar')
  await undo(id)
  await expect(page.getByRole('status')).toContainText('Operação concluída')
  await undo(id)
  await expect(page.getByRole('alert')).toContainText('já foi estornada')
  await click('Sair')
  await enter('ana')
  await balance('4.250,00')
  await expect(page.locator('article')).toHaveCount(3)
  await expect(page.locator('article').nth(1)).toContainText('Estornada')
  console.log('PASS estorno único e preservação do original')

  for (let i = 1; i <= 6; i++) {
    await send('0,01')
    await balance('4.249,' + (100 - i))
  }
  await expect(page.locator('article')).toHaveCount(8)
  await click('Próxima')
  await expect(page.locator('article')).toHaveCount(1)
  await expect(page.locator('article')).toContainText('Saldo inicial')
  await click('Anterior')
  await expect(page.locator('article')).toHaveCount(8)
  page.once('dialog', (d) => d.dismiss())
  await click('Reiniciar demo')
  await balance('4.249,94')
  page.once('dialog', (d) => d.accept())
  await click('Reiniciar demo')
  await enter('ana')
  await balance('4.250,00')
  await expect(page.locator('article')).toHaveCount(1)
  assert.deepEqual(errors, [])
  console.log('PASS paginação, reinício, ausência de chamadas externas e à API')
} catch (e) {
  console.error(errors)
  for (const tab of browser.contexts()[0]?.pages() ?? [])
    console.error((await tab.locator('body').innerText()).slice(-450))
  throw e
} finally {
  await browser.close()
  await server?.close()
}
