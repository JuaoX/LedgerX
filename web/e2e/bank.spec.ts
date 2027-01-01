import { test, expect } from '@playwright/test'

test('sessão, isolamento, resposta perdida, extrato e estorno administrativo', async ({ page }) => {
  async function login(name: string) {
    await page.getByRole('button', { name: 'Acessar conta' }).click()
    await page.getByLabel('Perfil de demonstração').selectOption(name)
    await page.getByLabel('Senha da demonstração').fill(process.env['DEMO_' + name.toUpperCase()]!)
    await page.getByRole('button', { name: 'Entrar', exact: true }).click()
    await expect(page.locator('.balance')).toBeVisible()
  }
  await page.goto('/')
  const request = page.context().request
  expect((await request.get('/api/accounts')).status()).toBe(401)
  expect((await request.post('/api/login')).status()).toBe(403)
  await login('ana')
  expect((await request.get('/api/accounts/2001/statement')).status()).toBe(404)
  expect((await request.get('/api/accounts/1001/statement?before=abc')).status()).toBe(400)
  const accounts = async () => BigInt((await (await request.get('/api/accounts')).json())[0].balance)
  const before = await accounts()
  const csrf = (await (await request.get('/api/session')).json()).csrf
  const headers = { 'X-CSRF-TOKEN': csrf, 'Idempotency-Key': crypto.randomUUID() }
  expect(
    (
      await request.post('/api/transfers', { headers, data: { from: '1001', to: '2001', cents: '1.1' } })
    ).status(),
  ).toBe(400)
  await page.getByLabel('Conta de destino').selectOption('2001')
  await page.getByLabel('Valor (R$)').fill('12,34')
  await page.getByText('Revisar transferência').click()
  await page.route(
    '**/api/transfers',
    async (route) => {
      const original = await route.fetch()
      expect(original.status()).toBe(200)
      await route.abort()
    },
    { times: 1 },
  )
  await page.getByText('Confirmar', { exact: true }).click()
  await page.getByText('Tentar novamente', { exact: true }).click()
  const id = await page.getByRole('status').locator('code').innerText()
  expect(await accounts()).toBe(before - 1234n)
  expect((await request.post('/api/transfers/' + id + '/reversal', { headers })).status()).toBe(403)
  await page.getByText('Sair', { exact: true }).click()
  await login('admin')
  expect((await request.get('/api/accounts/1001/statement')).status()).toBe(404)
  await page.getByText('Estornar', { exact: true }).click()
  await page.getByLabel('Código da transferência').fill(id)
  await page.getByText('Revisar estorno').click()
  await page.getByText('Confirmar', { exact: true }).click()
  await expect(page.getByRole('status')).toBeVisible()
  const compensation = await page.getByRole('status').locator('code').innerText()
  expect(compensation).not.toBe(id)
  await page.getByText('Sair', { exact: true }).click()
  await login('ana')
  expect(await accounts()).toBe(before)
  // O volume pode conter estornos anteriores. Identifique as duas linhas desta execução.
  const statement = page.getByRole('article')
  const refund = statement.filter({ has: page.getByTitle(compensation, { exact: true }) })
  const sent = statement.filter({ has: page.getByTitle(id, { exact: true }) })
  await expect(refund.getByText('Estorno · Conta 2001')).toBeVisible()
  await expect(sent).toContainText('Estornada')
})
