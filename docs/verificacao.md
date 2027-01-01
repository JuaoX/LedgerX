# Guia de verificação

[Voltar ao LedgerX](../README.md)

## Contrato e diagnóstico

O [OpenAPI 3.2.1](../web/public/openapi.yaml) também fica em [localhost:8080/openapi.yaml](http://localhost:8080/openapi.yaml). Preserve o cookie de sessão, consulte `GET /api/session` e envie o campo `csrf` em `X-CSRF-TOKEN` nos POSTs. Após login, obtenha o token novamente. Para cada intenção de transferência ou estorno, envie um UUID em `Idempotency-Key`.

Exemplo de corpo para `POST /api/transfers` com R$ 25,00.

```json
{"from":"1001","to":"2001","cents":"2500"}
```

Erros da API trazem `code`. Exemplos incluem `INSUFFICIENT`, `KEY_CONFLICT` e `REVERSED`. Um timeout após o envio deixa o resultado incerto. Repita com a mesma chave.

| Serviço | Acesso |
|---|---|
| Grafana | [Painel LedgerX](http://localhost:3000/d/ledgerx) · usuário admin, senha por `docker compose exec -T grafana cat /run/keys/password` |
| Prometheus | [Alvos](http://localhost:9090/targets) · coleta interna em app:8081 a cada cinco segundos |
| Jaeger | [Traces](http://localhost:16686) · serviço ledgerx, amostragem de 10% |
| PostgreSQL e Kafka | Apenas rede do Compose |

Com o Compose ativo e sem transferências em andamento, rode `./scripts/observe.ps1` no PowerShell. O script verifica o documento OpenAPI, confirma que o Prometheus enxerga a aplicação e a outbox vazia e consulta o painel `ledgerx` e as duas fontes de dados do Grafana. Por fim, ele envia uma requisição de sessão com `traceparent` e procura o mesmo identificador no Jaeger. A verificação não altera os saldos.

Para exercitar o modo degradado, pare o Kafka, transfira pelo painel e consulte as pendências. Após iniciar o broker, repita a consulta até a fila esvaziar.

```powershell
docker compose stop kafka
# Confirme uma transferência no painel.
docker compose exec -T db psql -U ledger_owner -d ledger -c "select count(*) from outbox where published_at is null"
docker compose start kafka
docker compose exec -T db psql -U ledger_owner -d ledger -c "select count(*) from outbox o left join inbox i using(event_id) where i.event_id is null"
Get-Content -Raw scripts/reconcile.sql | docker compose exec -T db psql -v ON_ERROR_STOP=1 -U ledger_owner -d ledger
```

A reconciliação financeira deve produzir quatro resultados vazios. A auditoria de eventos pode demorar mais que a publicação.

## Testes

### Verificação completa no Windows

Com Docker Desktop ativo, JDK 25, Node 26, pnpm, Chrome e k6 disponíveis, execute na raiz do projeto em PowerShell.

```powershell
.\scripts\verify.ps1
```

O script usa Maven no PATH ou baixa a distribuição portátil com verificação SHA-512 em `.tools`. Compila os fontes, sobe o Compose, roda Maven verify, recusa relatórios antigos ou testes ignorados, testa a API no Chrome e interrompe o Kafka do LedgerX para verificar a recuperação de um evento. Depois roda o k6 instalado no host, compara os saldos, o livro e as entregas e chama `scripts/observe.ps1`. O script para na primeira falha e registra as etapas em `results/verify-<data-hora>`. Não compartilhe a pasta inteira de logs sem revisar o conteúdo.

Use uma instância de demonstração sem outros clientes transferindo durante o teste. A queda de Kafka e a carga usam as contas 1001 e 1002. Os testes integrados criam lançamentos reais no livro fictício e deixam os serviços ativos. Verifique o espaço disponível no disco virtual do Docker e no disco do Windows antes de começar.

### Integração com JUnit e Testcontainers

Com JDK 25, Maven e Docker disponíveis, rode `mvn -B -f backend/pom.xml verify`. O teste usa bancos descartáveis, sem tocar nos dados do Compose.

| Cenário de BankTest | Critério |
|---|---|
| 1.000 tarefas virtuais largando juntas, 16 conexões no pool | 1.000 IDs, saldo final exato e reconciliação sem divergência |
| 100 envios da mesma intenção | Um único movimento e um único ID |
| 20 pedidos de estorno simultâneos | Uma única compensação |
| 20 débitos disputando o mesmo saldo | Um vencedor, conta sem descoberto |
| Pausa real do contêiner Kafka e retomada | Commit durante a pausa, publicação e consumo de todos os eventos, deduplicação e mensagem inválida na DLT |
| Acesso | Credenciais válidas e inválidas, escopo por titular e paginação |

### Painel e navegador

Com Node 26, pnpm 12.31.0 e o Compose ativo, use um ambiente de demonstração com saldo suficiente. O teste registra uma transferência e um estorno permanentes.

```powershell
$env:DEMO_ANA = docker compose exec -T app cat /run/ledger/demo.ana
$env:DEMO_ADMIN = docker compose exec -T app cat /run/ledger/demo.admin
Push-Location web
pnpm install --frozen-lockfile
pnpm run test
pnpm run build
pnpm exec playwright install chromium
pnpm e2e
Pop-Location
Remove-Item Env:DEMO_ANA, Env:DEMO_ADMIN
```

O teste HTTP confere login, CSRF, tentativas de acesso entre perfis e estorno. O navegador descarta deliberadamente a primeira resposta de transferência após a confirmação do servidor e tenta de novo.

### Verificação rápida sem Docker

A partir da raiz, com o build em `web/dist` e Chrome instalado, execute os comandos abaixo. O adaptador de navegador é exclusivo de teste e não faz autenticação real. A conexão única do PGlite não comprova concorrência.

```powershell
npm install --prefix scripts --no-save --package-lock=false "@electric-sql/pglite@0.5.8" "playwright-core@1.66.1"
node scripts/ledger-smoke.mjs
node scripts/browser-smoke.cjs
```

### Carga com k6

Com os serviços ativos, rode `./scripts/load.ps1` no Windows. O script grava a máquina e o resumo em `results/<data-hora>/machine.json` e `k6.json`. O cenário usa dez usuários virtuais com 100 operações cada. Cada usuário alterna um centavo entre as contas 1001 e 1002. A execução completa acrescenta mil movimentos ao histórico. Requer saldo nas duas contas.

Os limites configurados são 1.000 iterações, todos os checks bem-sucedidos, nenhuma falha HTTP e p95 de transferência abaixo de 1 s.

O [workflow](../.github/workflows/verify.yml) executa Maven, Compose, Playwright, k6 e as verificações de observabilidade. Ele guarda os resultados da máquina do runner e não faz deploy.

## Primeira rodada de medições

### Verificação integrada de 01/01/2027

O script `scripts/verify.ps1` terminou com `PASS LedgerX` às 11h29min20s (UTC−3).

Ambiente local com Windows build 26300, AMD Ryzen 5 5500, 12 processadores lógicos e 15,87 GiB de RAM. Docker Engine 29.10.2 com 12 CPUs e 7,69 GiB, Compose 5.8.1, Maven 3.10.3 e Temurin 25.0.5.1. O JUnit executou o código Java com PostgreSQL 19.0 e Kafka 4.4.0 em contêineres isolados. Foram seis testes, zero falhas, zero erros e zero ignorados.

| Método JUnit | Comprovação | Tempo do teste |
|---|---|---:|
| `loginCsrfScopeAndLogout` | Sessão, CSRF, credenciais, bloqueio de estorno para usuário comum e logout | 2,952 s |
| `credentials` | Autenticação válida, senha incorreta rejeitada e papel sem privilégio administrativo | 1,200 s |
| `brokerOutageAndPoisonMessage` | Broker pausado, evento pendente, retomada, deduplicação, mensagem inválida na fila de falhas e estorno | 11,277 s |
| `concurrentTransfers` | 1.000 IDs únicos, saldos iniciais recompostos, soma zero, sem saldo indevido, livro e eventos conferidos | 13,058 s |
| `retryAndCompensation` | 100 repetições geraram um movimento. A chave com valor divergente foi recusada. Só um de 20 estornos concorrentes passou. Isolamento e paginação conferidos | 0,171 s |
| `competingWithdrawals` | Um de 20 débitos de R$ 500,00 passou. Restaram R$ 250,00 na reserva | 0,020 s |

Na prova de concorrência, 1.000 tarefas virtuais aguardaram a mesma largada e disputaram um pool de 16 conexões. Foram 500 transferências de três centavos em cada sentido. A medição interna até a confirmação dos movimentos e a comparação dos saldos foi de **1.376 ms**. O tempo total do método também inclui reconciliação e espera pelos eventos.

- **Painel** · Dois testes Node passaram durante o build com TypeScript 7.1.2 em modo estrito e Vite 8.4.6. O Playwright concluiu o cenário no Chrome em 2,8 s, com a API do Compose. Após descartar a resposta de uma transferência já confirmada, o navegador repetiu o envio e verificou um débito único de R$ 12,34. O administrador compensou a operação e o saldo voltou ao valor inicial.
- **Kafka no Compose** · Com o contêiner parado, dois envios de um centavo com a mesma chave devolveram o mesmo ID. O evento permaneceu na outbox sem registro na inbox. Após a partida do broker, houve uma única entrada de consumo e a transferência de volta recompôs os saldos. A garantia de deduplicação diz respeito ao efeito no banco.
- **Carga HTTP local** · k6 2.4.0, dez usuários virtuais, cem transferências de um centavo por usuário, alternando a direção. A carga durou 6,395 s e registrou 156,38 iterações/s. Houve 1.030 verificações bem-sucedidas em 1.030 requisições, incluindo sessões e logins, com zero falhas HTTP. As transferências tiveram mediana de 25,71 ms, média de 58,98 ms, **p95 de 193,93 ms** e máximo de 548,80 ms. Todos os limites passaram. O banco registrou exatamente 1.000 novos movimentos, saldos preservados, quatro consultas de conciliação vazias e zero eventos pendentes.

Os arquivos de [máquina](../docs/medicoes/2027-01-01/machine.json) e [resumo k6](../docs/medicoes/2027-01-01/k6.json) documentam uma execução curta na mesma máquina do servidor. Os números dependem desse ambiente. A carga HTTP e a prova de concorrência Java são experimentos separados.

### Observabilidade em 01/01/2027

A verificação das 11h29 cobria os fluxos bancários e não detectou o encerramento do Grafana. O contêiner original saiu com código 139 e o kernel do WSL registrou o sinal 11. A causa exata não foi isolada. Com a [imagem oficial Ubuntu da mesma versão](https://grafana.com/grafana/download/13.4.1?edition=oss&platform=docker) e os arquivos de provisionamento montados individualmente, o teste separado das 16h12 (UTC−3) passou.

| Verificação | Resultado |
|---|---|
| OpenAPI | A aplicação serviu o documento 3.2.1 do LedgerX |
| Prometheus | Alvo `ledgerx` ativo e zero eventos pendentes |
| Grafana | Banco interno saudável. A API autenticada retornou o painel `ledgerx` com seis gráficos e as fontes Prometheus e Jaeger |
| Jaeger | A consulta pelo identificador da requisição a `/api/session` encontrou o serviço `ledgerx` |

As medições das 11h29 e das 16h12 vêm de execuções locais separadas. Para repetir as duas etapas em sequência, use `./scripts/verify.ps1`. O roteiro Windows e o workflow agora incluem a checagem de observabilidade após a carga.

## Versões e referências

Versões escolhidas a partir da documentação e das páginas de versões oficiais. O BOM do Spring Boot controla os artefatos Java compatíveis.

- [Java 25 LTS](https://www.oracle.com/java/technologies/java-se-support-roadmap.html), [Maven 3.10.3](https://maven.apache.org/download.cgi) e [Spring Boot 4.2.1](https://docs.spring.io/spring-boot/system-requirements.html).
- [Dependências gerenciadas](https://docs.spring.io/spring-boot/appendix/dependency-versions/coordinates.html) incluindo Spring Security 7.2.1, Flyway 12.11.0, JUnit 6.1.3, Testcontainers 2.0.5 e OpenTelemetry.
- [PostgreSQL 19.0](https://www.postgresql.org/support/versioning/), [Kafka 4.4.0](https://kafka.apache.org/quickstart/) e [OpenAPI 3.2.1](https://spec.openapis.org/oas/latest.html).
- [React 19.3.1](https://react.dev/versions), [Vite 8.4.6](https://github.com/vitejs/vite/releases/tag/v8.4.6), [TypeScript 7.1.2](https://github.com/microsoft/TypeScript/releases/tag/v7.1.2) e [Node 26 LTS](https://nodejs.org/en/about/previous-releases).
- [Prometheus 3.17.0](https://prometheus.io/download/), [Grafana 13.4.1](https://grafana.com/grafana/download), [Jaeger 2.23.0](https://www.jaegertracing.io/docs/2.23/getting-started/) e [k6 2.4.0](https://github.com/grafana/k6/releases/tag/v2.4.0).
