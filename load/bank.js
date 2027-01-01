import http from 'k6/http'
import { check, fail } from 'k6'

const base = __ENV.LEDGER_URL || 'http://app:8080/api'
if (!/^http:\/\/(app:8080|127\.0\.0\.1:\d{1,5}|localhost:\d{1,5})\/api$/.test(base)) {
  throw new Error('A carga deve apontar para o LedgerX local.')
}
const password = __ENV.DEMO_ANA || open('/run/ledger/demo.ana').trim()
export const options = {
  scenarios: {
    transfers: { executor: 'per-vu-iterations', vus: 10, iterations: 100, maxDuration: '3m' },
  },
  noCookiesReset: true,
  thresholds: {
    checks: ['rate==1'],
    http_req_failed: ['rate==0'],
    'http_req_duration{op:transfer}': ['p(95)<1000'],
    iterations: ['count==1000'],
  },
}
let csrf
function session() {
  const response = http.get(base + '/session')
  if (!check(response, { sessao: (r) => r.status === 200 && !!r.json('csrf') })) fail('sessão')
  return response.json('csrf')
}
export default function () {
  if (!csrf) {
    const login = http.post(
      base + '/login',
      { username: 'ana', password },
      { headers: { 'X-CSRF-TOKEN': session() } },
    )
    if (!check(login, { login: (r) => r.status === 204 })) fail('login')
    csrf = session()
  }
  const [from, to] = __ITER % 2 === 0 ? ['1001', '1002'] : ['1002', '1001']
  const response = http.post(base + '/transfers', JSON.stringify({ from, to, cents: '1' }), {
    headers: {
      'Content-Type': 'application/json',
      'X-CSRF-TOKEN': csrf,
      'Idempotency-Key': crypto.randomUUID(),
    },
    tags: { op: 'transfer' },
  })
  check(response, { transferencia: (r) => r.status === 200 && !!r.json('id') })
}
export function handleSummary(data) {
  return { stdout: JSON.stringify(data, null, 2) + '\n' }
}
