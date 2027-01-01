export interface Session {
  login: string | null
  admin: boolean
  csrf: string
}
export interface Account {
  number: number
  label: string
  balance: string
}
export interface Entry {
  sequence: number
  id: string
  date: string
  delta: string
  counterparty: number
  original: string | null
  reversed: boolean
}
export interface Page {
  entries: Entry[]
  next: number | null
}
const errors: Record<string, string> = {
  INVALID: 'Confira os dados informados.',
  KEY_CONFLICT: 'A chave já foi usada com outros dados.',
  NOT_FOUND: 'Conta ou transferência não encontrada.',
  REVERSED: 'Esta transferência já foi estornada.',
  INSUFFICIENT: 'Saldo insuficiente na conta de débito.',
  LIMIT: 'Muitas tentativas. Aguarde um minuto.',
  SESSION: 'Sua sessão expirou. Entre novamente.',
  CREDENTIALS: 'Perfil ou senha incorretos.',
  FORBIDDEN: 'Acesso negado ou sessão expirada. Entre novamente.',
}
export class ApiError extends Error {
  constructor(publicCode: string, httpStatus: number) {
    super(errors[publicCode] ?? 'Sem confirmação do servidor. Tente novamente.')
    this.status = httpStatus
  }
  readonly status: number
}

export async function api<T>(path: string, csrf?: string, data?: object, key?: string): Promise<T> {
  const headers = new Headers()
  if (csrf) headers.set('X-CSRF-TOKEN', csrf)
  if (key) headers.set('Idempotency-Key', key)
  if (data && !(data instanceof URLSearchParams)) headers.set('Content-Type', 'application/json')
  try {
    const response = await fetch('/api/' + path, {
      method: csrf ? 'POST' : 'GET',
      headers,
      cache: 'no-store',
      body: data instanceof URLSearchParams ? data : JSON.stringify(data),
    })
    if (!response.ok) {
      if ((response.status === 401 || response.status === 403) && path !== 'login')
        window.dispatchEvent(new Event('expired'))
      throw new ApiError((await response.json()).code, response.status)
    }
    return response.status === 204 ? (undefined as T) : ((await response.json()) as T)
  } catch (e) {
    if (e instanceof ApiError) throw e
    throw new ApiError('UNAVAILABLE', 0)
  }
}
