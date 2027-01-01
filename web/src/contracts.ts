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
  DEMO: 'Não foi possível abrir a demonstração. Confira sua conexão e recarregue a página.',
  LOCAL: 'Falha no banco desta aba. Recarregue a página para reiniciar a demonstração.',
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
