# 005 · Demonstração interativa no GitHub Pages

**Decisão aceita.** Publicar o painel em [GitHub Pages](https://juaox.github.io/LedgerX/) com um banco PGlite em memória por aba. O visitante pode experimentar as operações sem instalar ferramentas ou fornecer credenciais.

## O que é executado

O [build do Pages](../../web/pages.config.mjs) troca o cliente HTTP pelo [adaptador local](../../web/pages/api.ts). Na primeira entrada, o navegador baixa o WebAssembly e executa [as migrações V1 e V2](../../backend/src/main/resources/db/migration). As transferências e os estornos chamam a função SQL `transfer`. O extrato usa a sequência dos lançamentos como cursor.

**A demonstração não executa o backend Java nem o Kafka.** Os perfis são simulados. A outbox recebe registros locais, sem publicação ou consumo. Não há autenticação Spring Security, API HTTP, observabilidade do servidor ou concorrência entre clientes. As medições do ambiente integrado no README se aplicam à versão Docker.

Os dados ficam na memória da aba. Sair troca o perfil e preserva as operações. Recarregar ou reiniciar descarta tudo. O primeiro acesso depende do download do PGlite e do suporte a WebAssembly. Use somente dados fictícios.

## Verificação local

Com Node.js 26 e pnpm 12.31.0, na raiz do repositório, execute os comandos abaixo.

```sh
cd web
pnpm install --frozen-lockfile
npm install --prefix pages --no-package-lock --ignore-scripts
pnpm run build:pages
pnpm exec playwright install chromium
pnpm run test:pages
pnpm exec vite preview --config pages.config.mjs
```

O [teste de navegador](../../web/pages/smoke.mjs) usa o site compilado sob `/LedgerX/`. Verifica transferências, saldo insuficiente, isolamento entre abas, estorno único, paginação e reinício. Falha se a página chamar a API ou outro domínio. O [workflow](../../.github/workflows/pages.yml) publica somente `web/dist-pages` após os testes na branch principal.

O Docker mantém o build padrão, com requisições para `/api` e senhas locais. O modo de execução é definido na compilação. Uma falha na API nunca ativa o modo de demonstração.
