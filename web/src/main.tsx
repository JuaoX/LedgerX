import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowRight, X } from 'lucide-react'
import '@fontsource-variable/space-grotesk'
import './style.css'
import { api, type Session } from './api'
import { Landing } from './Landing'
import { Dashboard } from './Dashboard'

function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState('ana')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const expired = useRef(false)
  useEffect(() => {
    if (!session && expired.current) {
      expired.current = false
      dialog.current?.showModal()
    }
  }, [session])
  function open(login: string) {
    setProfile(login)
    setError('')
    dialog.current?.showModal()
  }
  useEffect(() => {
    let live = true
    const expire = () => {
      live = false
      expired.current = true
      setSession(null)
      setProfile('ana')
      setError('Sua sessão expirou. Entre novamente.')
    }
    window.addEventListener('expired', expire)
    api<Session>('session')
      .then((s) => {
        if (live && s.login && !dialog.current?.open) setSession(s)
      })
      .catch(() => {})
    return () => {
      live = false
      window.removeEventListener('expired', expire)
    }
  }, [])
  if (session?.login)
    return (
      <Dashboard
        session={session}
        logout={async () => {
          await api('logout', session.csrf)
          setSession(null)
          window.scrollTo({ top: 0, behavior: 'instant' })
        }}
      />
    )
  return (
    <>
      <Landing enter={open} />
      <dialog
        ref={dialog}
        aria-labelledby="access-title"
        onClose={() => dialog.current?.querySelector('form')?.reset()}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            if (busy) return
            const password = String(new FormData(e.currentTarget).get('password'))
            setBusy(true)
            setError('')
            try {
              const s = await api<Session>('session')
              await api('login', s.csrf, new URLSearchParams({ username: profile, password }))
              const active = await api<Session>('session')
              if (!active.login) throw new Error('Entre novamente para continuar.')
              dialog.current?.close()
              history.replaceState(null, '', '/')
              setSession(active)
              window.scrollTo({ top: 0, behavior: 'instant' })
            } catch (e) {
              setError((e as Error).message)
            } finally {
              setBusy(false)
            }
          }}
        >
          <div className="row">
            <h2 id="access-title">Acessar conta</h2>
            <button
              className="icon"
              type="button"
              aria-label="Fechar"
              onClick={() => dialog.current?.close()}
            >
              <X />
            </button>
          </div>
          <label>
            Perfil de demonstração
            <select value={profile} onChange={(e) => setProfile(e.target.value)}>
              <option value="ana">Ana · 1001 e 1002</option>
              <option value="leo">Léo · 2001</option>
              <option value="admin">Administrador · 3001</option>
            </select>
          </label>
          <label>
            Senha da demonstração
            <input
              type="password"
              name="password"
              autoComplete="current-password"
              required
              maxLength={72}
            />
          </label>
          <small>
            Use a senha local deste perfil. Para consultá-la, execute na pasta do projeto{' '}
            <code>docker compose exec app cat /run/ledger/demo.{profile}</code>
          </small>
          {error && <p role="alert">{error}</p>}
          <button disabled={busy} className="primary">
            {busy ? 'Entrando…' : 'Entrar'} <ArrowRight />
          </button>
        </form>
      </dialog>
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
