// npm install --prefix scripts --no-save @electric-sql/pglite@0.5.8
import { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'

const db = await PGlite.create()
const path = 'backend/src/main/resources/db/migration/'
const one = async (sql, args = []) => (await db.query(sql, args)).rows[0]
const send = async (actor, from, to, cents, key = randomUUID(), original = null) =>
  (await one('select transfer($1,$2,$3,$4,$5,$6) as id', [actor, key, from, to, cents, original])).id
const reverse = (actor, id, key) => send(actor, null, null, null, key, id)

try {
  console.log((await one('select version()')).version)
  await db.exec('create role ledger_app')
  for (const file of readdirSync(path).sort()) await db.exec(readFileSync(path + file, 'utf8'))
  await db.exec('set role ledger_app')
  const key = randomUUID()
  const id = await send('ana', 1001, 2001, 1200, key)
  for (let i = 1; i < 100; i++) assert.equal(await send('ana', 1001, 2001, 1200, key), id)
  assert.equal((await one('select count(*) n from movement')).n, 5)
  await assert.rejects(send('ana', 1001, 2001, 1201, key), { code: 'LX004' })
  await assert.rejects(send('leo', 1001, 2001, 1), { code: 'LX003' })
  await assert.rejects(send('ana', 1001, 1001, 1), { code: 'LX001' })
  await assert.rejects(send('ana', 1001, 2001, 0), { code: 'LX001' })
  await assert.rejects(send('ana', 1001, 0, 1), { code: 'LX001' })
  await assert.rejects(send('ana', 1001, 2001, 425000), { code: 'LX006' })
  await assert.rejects(reverse('ana', id), { code: 'LX002' })
  const undo = randomUUID()
  const result = await reverse('admin', id, undo)
  assert.equal(await reverse('admin', id, undo), result)
  await assert.rejects(reverse('admin', id), { code: 'LX005' })
  await assert.rejects(reverse('admin', result), { code: 'LX003' })
  assert.equal((await one('select balance from account where number=1001')).balance, 425000)
  await assert.rejects(db.exec('update account set balance=1'), { code: '42501' })
  await assert.rejects(db.exec('delete from posting'), { code: '42501' })
  await db.exec('reset role')
  await assert.rejects(db.exec('update movement set cents=2'), { code: 'LX010' })
  await assert.rejects(db.exec('delete from posting'), { code: 'LX010' })
  await db.exec('begin')
  await send('ana', 1001, 2001, 1)
  await db.exec('rollback')
  // O favorecido já usou o valor. Recuse a compensação antes de violar o saldo.
  await db.exec('begin')
  const spent = await send('ana', 1001, 2001, 100)
  await send('leo', 2001, 1001, 300100)
  await assert.rejects(reverse('admin', spent), { code: 'LX006' })
  await db.exec('rollback')

  // Uma falha no último passo também deve desfazer as duas partidas e os saldos.
  await db.exec('alter table outbox add constraint simulate_failure check (false) not valid')
  await assert.rejects(send('ana', 1001, 2001, 20), { code: '23514' })
  await db.exec('alter table outbox drop constraint simulate_failure')
  assert.equal((await one('select balance from account where number=1001')).balance, 425000)
  assert.equal((await one('select count(*) n from movement')).n, 6)
  await db.exec('set role ledger_app')
  const t = performance.now()
  for (let i = 0; i < 1000; i++) {
    if (i % 2) await send('ana', 1001, 2001, 7)
    else await send('leo', 2001, 1001, 7)
  }
  console.log('1000 sequenciais em ms', Math.round(performance.now() - t))
  assert.equal((await one('select count(*) n from outbox')).n, 1006)
  assert.equal((await one('select count(*) n from posting')).n, 2012)
  assert.equal((await one('select sum(balance)::bigint s from account')).s, 0)
  assert.equal(
    await one('select movement_id from posting group by 1 having count(*)<>2 or sum(delta)<>0'),
    undefined,
  )
  assert.equal(
    await one(
      'select number from account a where balance<>(select sum(delta) from posting where account_no=a.number) or (number<>0 and balance<0)',
    ),
    undefined,
  )
  console.log('OK: 100 repetições, estorno, rejeições, rollback, 1006 movimentos, 2012 partidas')
} finally {
  await db.close()
}
