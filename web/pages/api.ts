import './notice.css'
import { ApiError, type Session } from '../src/contracts'
export * from '../src/contracts'
export const isDemo = true

// Cada carregamento da página começa sem perfil e sem dados persistidos.
let login: string | null = null
let database: ReturnType<typeof openDatabase> | undefined

async function openDatabase() {
  const { createLedger } = await import('./ledger')
  return createLedger()
}

async function localRequest(path: string, data?: object, key?: string) {
  if (path === 'session') return { login, admin: login === 'admin', csrf: '' } satisfies Session
  if (path === 'logout') {
    login = null
    return
  }
  if (path === 'login') {
    const profile = data instanceof URLSearchParams && data.get('username')
    if (!profile || !['ana', 'leo', 'admin'].includes(profile)) throw new ApiError('INVALID', 400)
    try {
      database ??= openDatabase()
      await database
    } catch {
      database = undefined
      throw new ApiError('DEMO', 503)
    }
    login = profile
    return
  }
  if (!login || !database) throw new ApiError('SESSION', 401)
  const actor = login
  const ledger = await database
  return ledger(actor, path, data, key)
}

export const api: typeof import('../src/api').api = async <T>(
  path: string, _csrf?: string, data?: object, key?: string,
): Promise<T> => (await localRequest(path, data, key)) as T
