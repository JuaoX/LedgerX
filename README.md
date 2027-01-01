# LedgerX

[![Verificar LedgerX](https://github.com/JuaoX/LedgerX/actions/workflows/verify.yml/badge.svg?branch=main)](https://github.com/JuaoX/LedgerX/actions/workflows/verify.yml)
**Java 25 · Spring Boot · PostgreSQL · Kafka · React · TypeScript**

O que acontece se o banco concluir uma transferência e o navegador perder a resposta? No LedgerX, o cliente pode repetir a confirmação com a mesma chave e receber o comprovante original. O saldo muda uma única vez.

Este banco digital de demonstração usa dinheiro fictício. O projeto explora concorrência, partidas dobradas e entrega de eventos em um monólito modular.

**[Experimentar o LedgerX no navegador ↗](https://juaox.github.io/LedgerX/)** · Sem instalação ou senha

> **A demo no GitHub Pages não executa o backend Java nem o Kafka.** O painel React usa o PGlite para executar as mesmas regras SQL de transferência e estorno no navegador. A escolha de perfil simula o login. Cada aba tem seu próprio banco em memória.

Entre como **Ana**, envie R$ 25,00 para **2001** e copie o código da transferência. Use **Sair** para entrar como **Léo** na mesma aba e conferir o crédito. Troque para **Administrador** e cole o código em **Estornar**. Recarregar a página ou confirmar **Reiniciar demo** restaura os saldos iniciais.

Para avaliar Spring Security, transações concorrentes, entrega de eventos e recuperação do Kafka, [execute a versão completa com Docker Compose](#como-rodar) ou consulte os [testes de integração](https://github.com/JuaoX/LedgerX/actions/workflows/verify.yml). Veja [como a demo funciona e como reproduzi-la](docs/adr/005-demo.md).

[Executar](#como-rodar) · [Arquitetura](#arquitetura) · [Resultados](#resultados-medidos) · [OpenAPI](web/public/openapi.yaml) · [Decisões técnicas](docs/adr)

![LedgerX no navegador](docs/screens/inicio.png)

## Por onde começar no código

| Pergunta | Implementação | Evidência |
|---|---|---|
| Duas transferências podem gastar o mesmo saldo? | [Bloqueio das contas e partidas](backend/src/main/resources/db/migration/V1__ledger.sql) | [Concorrência e saques simultâneos](backend/src/test/java/br/dev/ledgerx/BankTest.java) |
| Uma resposta perdida pode gerar outro débito? | [Confirmação no painel](web/src/Dashboard.tsx) | [Playwright descarta a resposta e tenta de novo](web/e2e/bank.spec.ts) |
| O que acontece se o Kafka parar? | [Publicador da outbox](backend/src/main/java/br/dev/ledgerx/events/Relay.java) e [consumidor](backend/src/main/java/br/dev/ledgerx/events/Audit.java) | [Parada e retomada do contêiner](scripts/verify.ps1) |
| Como conferir os saldos? | [Consultas e estornos](backend/src/main/java/br/dev/ledgerx/ledger/Ledger.java) | [Reconciliação independente em SQL](scripts/reconcile.sql) |

## Como rodar

Com Git e Docker Compose disponíveis, execute em um terminal com acesso ao Docker. A primeira inicialização baixa as dependências e compila o painel e a API.

```sh
git clone https://github.com/JuaoX/LedgerX.git
cd LedgerX
docker compose up --build -d
```

Aguarde o Spring Boot iniciar, abra [localhost:8080](http://localhost:8080) e clique em **Acessar conta**. Em outro terminal, consulte apenas a senha do perfil que deseja usar. Cada comando imprime uma credencial local. Evite compartilhar a saída.

| Perfil | Contas e saldos iniciais | Senha local |
|---|---|---|
| Ana | 1001 · R$ 4.250,00 e 1002 · R$ 750,00 | `docker compose exec -T app cat /run/ledger/demo.ana` |
| Léo | 2001 · R$ 3.000,00 | `docker compose exec -T app cat /run/ledger/demo.leo` |
| Administrador | 3001 · R$ 1.200,00 | `docker compose exec -T app cat /run/ledger/demo.admin` |

O serviço init cria as senhas uma vez em volumes Docker e encerra. A conta técnica 0 tem saldo inicial de −R$ 9.200,00. O total das cinco contas é zero. Use `docker compose down` para parar preservando os volumes. A remoção de volumes apaga o livro, as senhas e a fila.

### Roteiro de demonstração

1. Entre como Ana e transfira R$ 25,00 da conta 1001 para 2001. Revise e confirme. Copie o código no extrato.
2. Saia e entre como Léo. Confira o crédito de R$ 25,00. Se usar duas janelas simultâneas, separe as sessões com perfis de navegador distintos.
3. Entre como administrador, clique em **Estornar**, cole o código e confirme. O administrador vê apenas a própria conta. O código permite compensar a operação sem abrir o extrato do titular.
4. Volte à conta da Ana. O lançamento original permanece marcado como estornado. A nova entrada recompõe o saldo de R$ 4.250,00.

![Extrato da Ana após o estorno](docs/screens/painel.png)

<details>
<summary>Recursos na página inicial</summary>

![Atalhos para as operações e perfis](docs/screens/recursos.png)

</details>

As capturas são do build React no Chrome. Para o painel, um adaptador de teste serviu as respostas a partir do SQL executado no PGlite. O teste integrado usa o servidor Java real.

## Arquitetura

O diagrama descreve a versão completa executada com Docker Compose. No GitHub Pages, o [adaptador local](web/pages/api.ts) substitui o cliente HTTP e acessa o PGlite diretamente.

```mermaid
flowchart TD
    UI["React e TypeScript"] --> API["Spring Boot e Security"]
    API --> DB["PostgreSQL · livro, saldo e outbox"]
    DB --> R["Publicador agendado"]
    R --> K["Kafka"]
    K --> C["Consumidor de auditoria"]
    C --> I["Inbox no PostgreSQL"]
    C --> D["Fila de falhas"]

```

API, publicador e consumidor pertencem ao mesmo processo Java. O painel é servido na mesma origem. O módulo `access` controla sessão, CSRF, autorização e limite por IP. O módulo `ledger` consulta contas e extratos e chama a função transacional do PostgreSQL. O módulo `events` publica e confirma eventos.

- **Concorrência.** Um lock transacional por chave precede os locks das contas em ordem numérica. O saldo da origem é conferido sob bloqueio. O banco também proíbe saldos negativos fora da conta 0.
- **Precisão.** A API recebe e devolve centavos como texto decimal inteiro. O painel usa BigInt, o servidor usa long na escrita e o banco usa bigint. O valor de cada transferência fica entre R$ 0,01 e R$ 1.000.000,00, sujeito ao saldo.
- **Repetição.** O mesmo pedido confirmado retorna o mesmo UUID. Outra operação com a chave já usada recebe 409. O navegador preserva uma confirmação incerta na aba para permitir nova tentativa.
- **Eventos.** A indisponibilidade do Kafka mantém a outbox pendente. O consumidor deduplica por UUID. A entrega é pelo menos uma vez. Duas novas tentativas precedem a fila de falhas.
- **Extrato.** O cursor exclusivo evita repetir linhas ao paginar. A página padrão contém oito entradas, com máximo de 50.

As decisões e os limites estão documentados em [livro](docs/adr/001-livro.md), [idempotência](docs/adr/002-idempotencia.md), [eventos](docs/adr/003-eventos.md) e [execução](docs/adr/004-execucao.md).

## Resultados medidos

Em 1º de janeiro de 2027, o [roteiro completo](scripts/verify.ps1) passou no Windows com Ryzen 5 5500, 12 processadores lógicos e 15,87 GiB de RAM. A aplicação e o gerador de carga estavam na mesma máquina.

| Cenário | Resultado local |
|---|---|
| JUnit e Testcontainers | 6 testes com PostgreSQL 19 e Kafka 4.4 no conjunto de integração. Nenhuma falha, erro ou teste ignorado |
| 1.000 transferências concorrentes | 1.000 IDs distintos. Confirmações e comparação dos saldos em 1.286 ms. Método completo com reconciliação e entrega em 19,634 s |
| 100 pedidos com a mesma chave | Um movimento. Alteração do valor recusada |
| 20 tentativas de estorno da mesma operação | Um único lançamento compensatório |
| Kafka desligado | Transferência e repetição aceitas. Evento pendente entregue após a retomada, com um registro de consumo |
| Chrome e Playwright | Login, isolamento das contas, resposta perdida e estorno administrativo em 2,1 s |
| k6, 10 usuários virtuais | 1.000 transferências em 6,61 s. Mediana de 24,05 ms e p95 de 203,60 ms. Zero falhas HTTP |
| Reconciliação e observabilidade | Saldos preservados, zero divergências e zero eventos pendentes. Prometheus, painel do Grafana e rastreamento no Jaeger validados |

As mil tarefas Java disputaram 16 conexões com o banco. O k6 mediu separadamente a API HTTP, com 100 transferências por usuário virtual. Esses números descrevem uma execução curta e local.

[Dados do k6](docs/medicoes/2027-01-01/integrada/k6.json) · [Máquina usada](docs/medicoes/2027-01-01/integrada/machine.json) · [Como reproduzir os testes e explorar as métricas](docs/verificacao.md)

## Limites

Projeto de estudo local com contas simuladas. Não recebe pagamentos, PIX, cartões ou dados pessoais reais. As sessões e o limite de requisições são locais ao processo. A outbox e a inbox não têm política de limpeza. A fila de falhas exige revisão manual. O broker é único e não protege contra perda definitiva do volume. Não há alta disponibilidade, TLS público, recuperação de desastre nem garantia de desempenho de produção.

## Desenvolvimento

A branch `main` contém a versão integrada. Mudanças seguem em branches curtas, com Conventional Commits e revisão por pull request. Veja o [guia de contribuição](CONTRIBUTING.md) e o [workflow de integração contínua](.github/workflows/verify.yml).
