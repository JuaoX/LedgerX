import { useEffect, useState } from 'react'
import {
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  Copy,
  Eye,
  EyeOff,
  LogOut,
  RefreshCw,
  Undo2,
} from 'lucide-react'
import { api, ApiError, isDemo, type Account, type Page, type Session } from './api'
import { Logo } from './Art'
import { cents, money } from './money'

type Operation =
  { key: string; reversal: string } | { key: string; from: string; to: string; cents: string }
type Props = { session: Session; logout: () => Promise<void> }
const names: Record<string, string> = { ana: 'Ana', leo: 'Léo', admin: 'Administrador' }

function Operations({
  session,
  account,
  refresh,
}: {
  session: Session
  account: Account
  refresh: () => void
}) {
  const pending = isDemo ? null : sessionStorage
  const storage = 'pending-' + session.login
  const [op, setOp] = useState<Operation | null>(() =>
    JSON.parse(pending?.getItem(storage) ?? 'null'),
  )
  const [undo, setUndo] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [receipt, setReceipt] = useState('')
  const [retry, setRetry] = useState(!!op)
  const [to, setTo] = useState('')
  const [amount, setAmount] = useState('')
  const [code, setCode] = useState('')
  async function confirm() {
    if (!op || busy) return
    setBusy(true)
    setError('')
    try {
      pending?.setItem(storage, JSON.stringify(op))
      const response =
        'reversal' in op
          ? await api<{ id: string }>(
              'transfers/' + op.reversal + '/reversal',
              session.csrf,
              undefined,
              op.key,
            )
          : await api<{ id: string }>(
              'transfers',
              session.csrf,
              { from: op.from, to: op.to, cents: op.cents },
              op.key,
            )
      setReceipt(response.id)
      pending?.removeItem(storage)
      setOp(null)
      setRetry(false)
      setTo('')
      setAmount('')
      setCode('')
      refresh()
    } catch (e) {
      const uncertain =
        !(e instanceof ApiError) ||
        e.status === 0 ||
        e.status >= 500 ||
        e.status === 401 ||
        e.status === 403
      if (!uncertain) {
        pending?.removeItem(storage)
        setOp(null)
      }
      setRetry(uncertain)
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="panel">
      <div className="row">
        <h2>{op ? 'Confirmar operação' : undo ? 'Estornar' : 'Transferir'}</h2>
        {session.admin && !op && (
          <button
            className="text"
            onClick={() => {
              setUndo(!undo)
              setError('')
              setReceipt('')
            }}
          >
            <Undo2 size={17} />
            {undo ? 'Transferir' : 'Estornar'}
          </button>
        )}
      </div>
      {op ? (
        <div className="review">
          {'reversal' in op ? (
            <p>
              Devolver o valor integral da transferência <code>{op.reversal}</code>?
            </p>
          ) : (
            <p>
              Enviar <strong>{money(op.cents)}</strong> da conta {op.from} para a conta {op.to}?
            </p>
          )}
          {retry && (
            <small>
              O resultado ainda é incerto. Tente novamente com a mesma chave para consultar ou concluir a
              operação.
            </small>
          )}
          <button disabled={busy} className="primary" onClick={confirm}>
            {busy ? 'Enviando…' : retry ? 'Tentar novamente' : 'Confirmar'}
          </button>
          {!retry && (
            <button className="text" disabled={busy} onClick={() => setOp(null)}>
              Voltar
            </button>
          )}
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            setError('')
            setReceipt('')
            const key = crypto.randomUUID()
            if (undo) {
              if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(code.trim()))
                return setError('Informe o código completo da transferência.')
              setOp({ key, reversal: code.trim() })
            } else {
              const value = cents(amount)
              if (!value)
                return setError('Use um valor de R$ 0,01 a R$ 1.000.000,00, sem separador de milhar.')
              if (to === String(account.number))
                return setError('Escolha outra conta para receber o valor.')
              setOp({ key, from: String(account.number), to, cents: value })
            }
          }}
        >
          {undo ? (
            <label>
              Código da transferência
              <input
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Cole o código do extrato"
              />
            </label>
          ) : (
            <>
              <label>
                Conta de destino
                <select value={to} onChange={(e) => setTo(e.target.value)} required>
                  <option value="">Selecione a conta</option>
                  {['1001 · Ana', '1002 · Ana (reserva)', '2001 · Léo', '3001 · Administrador']
                    .filter((x) => !x.startsWith(String(account.number)))
                    .map((x) => (
                      <option key={x} value={x.slice(0, 4)}>
                        {x}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Valor (R$)
                <input
                  inputMode="decimal"
                  maxLength={10}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  required
                  placeholder="0,00"
                />
              </label>
            </>
          )}
          <button className="primary">
            {undo ? 'Revisar estorno' : 'Revisar transferência'} <ArrowUpRight size={20} />
          </button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
      {receipt && (
        <p role="status">
          Operação concluída. <code>{receipt}</code>
        </p>
      )}
    </section>
  )
}

export function Dashboard({ session, logout }: Props) {
  const [accounts, setAccounts] = useState<Account[]>([])
  const [number, setNumber] = useState(0)
  const [hidden, setHidden] = useState(false)
  const [revision, setRevision] = useState(0)
  const [pages, setPages] = useState<number[]>([])
  const [page, setPage] = useState<Page | null>(null)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState('')
  const account = accounts.find((a) => a.number === number) ?? accounts[0]
  const active = account?.number
  function refresh() {
    setPages([])
    setRevision((x) => x + 1)
    setError('')
  }
  useEffect(() => {
    let live = true
    api<Account[]>('accounts')
      .then((a) => {
        if (live) setAccounts(a)
      })
      .catch((e) => {
        if (live) setError(e.message)
      })
    return () => {
      live = false
    }
  }, [revision])
  useEffect(() => {
    if (!active) return
    let live = true
    setPage(null)
    api<Page>('accounts/' + active + '/statement' + (pages.length ? '?before=' + pages.at(-1) : ''))
      .then((p) => {
        if (live) setPage(p)
      })
      .catch((e) => {
        if (live) setError(e.message)
      })
    return () => {
      live = false
    }
  }, [active, pages, revision])
  return (
    <>
      <header>
        <Logo />
        {!isDemo && <span className="demo">Demonstração</span>}
        <button className="outline" onClick={() => logout().catch((e) => setError(e.message))}>
          Sair <LogOut size={18} />
        </button>
      </header>
      <main className="bank">
        <div className="row">
          <h1>Olá, {names[session.login!]}.</h1>
          <button className="icon" aria-label="Atualizar" onClick={refresh}>
            <RefreshCw />
          </button>
        </div>
        {error && (
          <p role="alert">
            {error}{' '}
            <button className="text" onClick={refresh}>
              Atualizar
            </button>
          </p>
        )}
        {account ? (
          <>
            <div className="bankgrid">
              <section className="panel balance">
                <select
                  aria-label="Conta de origem"
                  value={account.number}
                  onChange={(e) => {
                    setNumber(Number(e.target.value))
                    setPage(null)
                    setPages([])
                  }}
                >
                  {accounts.map((a) => (
                    <option key={a.number} value={a.number}>
                      {a.label} · {a.number}
                    </option>
                  ))}
                </select>
                <div>
                  <p>
                    Saldo disponível{' '}
                    <button
                      className="icon"
                      onClick={() => setHidden(!hidden)}
                      aria-label={hidden ? 'Mostrar saldo' : 'Ocultar saldo'}
                    >
                      {hidden ? <EyeOff /> : <Eye />}
                    </button>
                  </p>
                  <strong>{hidden ? '••••••' : money(account.balance)}</strong>
                </div>
                <small>Dinheiro fictício</small>
              </section>
              <Operations session={session} key={account.number} account={account} refresh={refresh} />
            </div>
            <section className="statement">
              <div className="headline">
                <h2>
                  <mark>Extrato</mark>
                </h2>
                <span>Conta {account.number}</span>
              </div>
              {!page && !error && <p>Carregando extrato…</p>}
              {page?.entries.length === 0 && <p>Nenhum lançamento nesta conta.</p>}
              {page?.entries.map((row) => (
                <article key={row.sequence}>
                  <span className="direction">
                    {BigInt(row.delta) > 0n ? <ArrowDownLeft /> : <ArrowUpRight />}
                  </span>
                  <div>
                    <b>
                      {row.counterparty === 0
                        ? 'Saldo inicial'
                        : (row.original ? 'Estorno' : BigInt(row.delta) > 0n ? 'Recebido' : 'Enviado') +
                          ' · Conta ' +
                          row.counterparty}
                    </b>
                    <small>
                      {new Date(row.date).toLocaleString('pt-BR')}
                      {row.reversed ? ' · Estornada' : ''}
                    </small>
                    {row.counterparty !== 0 && (
                      <button
                        className="text copy"
                        title={row.id}
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(row.id)
                            setCopied(row.id)
                          } catch {
                            setError('Código da operação ' + row.id)
                          }
                        }}
                      >
                        {copied === row.id ? <Check /> : <Copy />}
                        {copied === row.id ? 'Copiado' : 'Copiar código'}
                      </button>
                    )}
                  </div>
                  <b>
                    {BigInt(row.delta) > 0n ? '+ ' : ''}
                    {money(row.delta)}
                  </b>
                </article>
              ))}
              <div className="row pagination">
                <button
                  className="outline"
                  disabled={!pages.length || !page}
                  onClick={() => setPages(pages.slice(0, -1))}
                >
                  Anterior
                </button>
                <span>Página {pages.length + 1}</span>
                <button
                  className="outline"
                  disabled={!page?.next}
                  onClick={() => page?.next && setPages([...pages, page.next])}
                >
                  Próxima
                </button>
              </div>
            </section>
          </>
        ) : (
          !error && <p>Carregando contas…</p>
        )}
      </main>
    </>
  )
}
