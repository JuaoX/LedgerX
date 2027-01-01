import { PGlite } from '@electric-sql/pglite'
import schema from '../../backend/src/main/resources/db/migration/V1__ledger.sql?raw'
import demo from '../../backend/src/main/resources/db/migration/V2__demo.sql?raw'
import { ApiError, type Account, type Entry, type Page } from '../src/contracts'

const failures: Record<string, [string, number]> = {
  LX001: ['INVALID', 400],
  LX002: ['FORBIDDEN', 403],
  LX003: ['NOT_FOUND', 404],
  LX004: ['KEY_CONFLICT', 409],
  LX005: ['REVERSED', 409],
  LX006: ['INSUFFICIENT', 409],
}

export async function createLedger() {
  const db = await PGlite.create()
  await db.exec(schema)
  await db.exec(demo)

  async function statement(actor: string, number: string, before?: string): Promise<Page> {
    const owner = await db.query('select 1 from account where owner_login=$1 and number=$2', [
      actor, number,
    ])
    if (!owner.rows.length) throw new ApiError('NOT_FOUND', 404)
    const { rows } = await db.query<Entry>(
      `select p.sequence::int as sequence, m.id, to_char(m.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as date, p.delta::text as delta,
              case when p.delta>0 then m.source else m.destination end as counterparty,
              m.original, r.id is not null as reversed
         from posting p join movement m on m.id=p.movement_id
         left join movement r on r.original=m.id
        where p.account_no=$1 and p.sequence < $2 order by p.sequence desc limit 9`,
      [number, before ?? '9223372036854775807'],
    )
    return { entries: rows.slice(0, 8), next: rows.length > 8 ? rows[7]!.sequence : null }
  }

  return async (actor: string, path: string, data?: object, key?: string) => {
    try {
      if (path === 'accounts') {
        return (await db.query<Account>(
          'select number,label,balance::text as balance from account where owner_login=$1 order by number',
          [actor],
        )).rows
      }
      const page = /^accounts\/(\d+)\/statement(?:\?before=(\d+))?$/.exec(path)
      if (page) return await statement(actor, page[1]!, page[2])
      if (!key) throw new ApiError('INVALID', 400)
      const reversal = /^transfers\/([a-f0-9-]{36})\/reversal$/i.exec(path)
      if (reversal && actor !== 'admin') throw new ApiError('FORBIDDEN', 403)
      if (!reversal && (path !== 'transfers' || !data)) throw new ApiError('INVALID', 400)
      const { from, to, cents } = (data ?? {}) as Record<string, string>
      const { rows } = await db.query<{ id: string }>(
        'select transfer($1,$2,$3,$4,$5,$6) as id',
        reversal ? [actor, key, null, null, null, reversal[1]] : [actor, key, from, to, cents, null],
      )
      return rows[0]
    } catch (error) {
      if (error instanceof ApiError) throw error
      const failure = failures[(error as { code?: string }).code ?? '']
      throw failure ? new ApiError(...failure) : new ApiError('LOCAL', 500)
    }
  }
}
