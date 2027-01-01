export function cents(raw: string) {
  const match = /^(0|[1-9][0-9]{0,6})(?:[,.]([0-9]{1,2}))?$/.exec(raw.trim())
  if (!match) return null
  const value = BigInt(match[1]!) * 100n + BigInt((match[2] ?? '').padEnd(2, '0'))
  return value > 0n && value <= 100000000n ? value.toString() : null
}

export function money(value: string) {
  const n = BigInt(value)
  const abs = n < 0n ? -n : n
  return (
    (n < 0n ? '− ' : '') +
    'R$ ' +
    (abs / 100n).toLocaleString('pt-BR') +
    ',' +
    (abs % 100n).toString().padStart(2, '0')
  )
}
