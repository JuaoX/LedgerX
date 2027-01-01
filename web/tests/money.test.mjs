import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cents, money } from '../src/money.ts'
test('converte sem ponto flutuante', () => {
  for (const [a, b] of [
    ['1', '100'],
    ['0,01', '1'],
    ['1.2', '120'],
    ['1000000,00', '100000000'],
    ['12,39', '1239'],
  ])
    assert.equal(cents(a), b)
  assert.equal(money('-100001'), '− R$ 1.000,01')
})
test('rejeita frações de centavo, zero, notação exponencial e excesso', () => {
  for (const raw of ['', '0', '0,00', '1.000,00', '0,009', '00', '-10', '1e3', '1000000,01', '1,2.0'])
    assert.equal(cents(raw), null)
})
