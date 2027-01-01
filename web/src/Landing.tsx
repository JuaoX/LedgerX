import { useEffect, useState } from 'react'
import {
  ArrowUpRight,
  Menu,
  X,
  Plus,
  Coffee,
  Leaf,
  Atom,
  Database,
  Workflow,
  Container,
} from 'lucide-react'
import { isDemo } from './api'
import { Logo, Mini, Wallet } from './Art'

const features = [
  ['Transferências', 'entre contas', 'Transferir', 'ana'],
  ['Saldo e', 'extrato', 'Ver extrato', 'leo'],
  ['Estorno', 'administrativo', 'Estornar', 'admin'],
  ['Acesso por', 'perfil', 'Escolher conta', 'ana'],
] as const
const questions = [
  [
    'Como faço minha primeira transferência?',
    'Entre como Ana, escolha a conta 1001 e envie um valor para a conta 2001 do Léo. Depois, entre como Léo para conferir a entrada no extrato.',
  ],
  [
    'O que acontece se eu enviar duas vezes?',
    'Cada confirmação tem uma chave única. Se a resposta falhar, use “Tentar novamente” para repetir o pedido com a mesma chave. O valor só sai uma vez.',
  ],
  [
    'Como funciona um estorno?',
    'Copie o código da transferência no extrato. Entre como administrador e informe o código em Estornar. Se houver saldo suficiente no destino, o LedgerX registra a devolução e preserva o lançamento original.',
  ],
  [
    'Posso usar dinheiro real?',
    'Não. Os perfis, as contas e todos os valores são fictícios. O LedgerX é um projeto de estudo sem conexão com bancos reais.',
  ],
]
if (isDemo) {
  questions.unshift([
    'O que roda nesta demonstração?',
    'O React usa o PGlite para executar as regras SQL do LedgerX nesta aba. Os perfis simulam o acesso. A demonstração não executa o backend Java nem o Kafka. Para testar autenticação, concorrência e eventos, siga as instruções do Docker Compose no GitHub.',
  ])
}

const tech = isDemo ? [
  [Atom, 'React'],
  [Database, 'PGlite'],
  [Workflow, 'SQL'],
] as const : [
  [Coffee, 'Java'],
  [Leaf, 'Spring'],
  [Database, 'PostgreSQL'],
  [Workflow, 'Kafka'],
  [Atom, 'React'],
  [Container, 'Docker'],
] as const

export function Landing({ enter }: { enter: (login: string) => void }) {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) =>
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add('arrived')
            observer.unobserve(e.target)
          }
        }),
      { threshold: 0.12 },
    )
    document.querySelectorAll('.reveal').forEach((el) => observer.observe(el))
    return () => observer.disconnect()
  }, [])
  return (
    <>
      <header>
        <Logo />
        <nav className={open ? 'open' : ''} onClick={() => setOpen(false)}>
          <a href="#recursos">Recursos</a>
          <a href="#como">Como funciona</a>
          <a href="#duvidas">Dúvidas</a>
        </nav>
        <button className="outline" onClick={() => enter('ana')}>
          Acessar conta <ArrowUpRight size={21} />
        </button>
        <button
          aria-label="Menu"
          aria-expanded={open}
          className="menu icon"
          onClick={() => setOpen(!open)}
        >
          {open ? <X /> : <Menu />}
        </button>
      </header>
      <main>
        <section className="hero">
          <h1>
            Um banco digital
            <br />
            com dinheiro
            <br />
            fictício.
          </h1>
          <Wallet />
          <div>
            <p>Faça transferências, acompanhe o saldo e teste estornos em contas de demonstração.</p>
            <button className="primary" onClick={() => enter('ana')}>
              Experimentar o LedgerX <ArrowUpRight />
            </button>
          </div>
        </section>
        <ul className="stack" aria-label="Tecnologias do projeto">
          {tech.map(([Icon, name]) => (
            <li key={name}>
              <Icon />
              {name}
            </li>
          ))}
        </ul>
        <section id="recursos">
          <div className="headline">
            <h2>
              <mark>Recursos</mark>
            </h2>
            <p>Escolha o que quer testar. Você pode trocar de perfil a qualquer momento.</p>
          </div>
          <div className="tiles">
            {features.map(([a, b, action, login], i) => (
              <button className={'tile reveal tile' + i} key={a} onClick={() => enter(login)}>
                <span>
                  <mark>{a}</mark>
                  <br />
                  <mark>{b}</mark>
                </span>
                <Mini kind={i} />
                <span className="action">
                  <ArrowUpRight />
                  {action}
                </span>
              </button>
            ))}
          </div>
        </section>
        <section id="como" className="reveal explain">
          <div>
            <h2>Como funciona</h2>
            <p>
              Envie R$ 25,00 da Ana para o Léo. O mesmo valor sai de uma conta e entra na outra. Os dois
              lançamentos ficam no extrato.
            </p>
            <button className="primary" onClick={() => enter('ana')}>
              Entrar como Ana <ArrowUpRight />
            </button>
          </div>
          <div className="pair">
            <span>
              Ana <b>− R$ 25,00</b>
            </span>
            <span>
              Léo <b>+ R$ 25,00</b>
            </span>
          </div>
        </section>
        <section id="duvidas">
          <div className="headline">
            <h2>
              <mark>Dúvidas frequentes</mark>
            </h2>
          </div>
          {questions.map(([q, a]) => (
            <details key={q} className="reveal">
              <summary>
                {q}
                <Plus />
              </summary>
              <p>{a}</p>
            </details>
          ))}
        </section>
      </main>
      <footer>
        <img src={import.meta.env.BASE_URL + 'wordmark.png'} alt="LedgerX" />
        <span>Projeto de estudo · Dinheiro fictício</span>
        <a href={isDemo ? 'https://github.com/JuaoX/LedgerX' : import.meta.env.BASE_URL + 'openapi.yaml'}>
          {isDemo ? 'Código no GitHub' : 'OpenAPI'} <ArrowUpRight size={18} />
        </a>
      </footer>
    </>
  )
}
