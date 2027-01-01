# Como contribuir

Use dados fictícios e reproduza o cenário localmente. Para defeitos de concorrência, descreva a ordem das operações, a quantidade de clientes e o saldo esperado em centavos.

## Fluxo de trabalho

1. Atualize `main` com `git pull --ff-only` e crie uma branch curta com `git switch -c fix/cursor-extrato`. Use `feat/`, `fix/`, `test/` ou `docs/` conforme a intenção.
2. Separe as mudanças por finalidade. Siga [Conventional Commits](https://www.conventionalcommits.org/pt-br/v1.0.0/), por exemplo `fix(ledger): preserva a ordem do extrato ao paginar`.
3. Inclua uma regressão para cada defeito corrigido. Para alterar o esquema, adicione uma nova migração Flyway e preserve as que já foram aplicadas.
4. Abra um pull request para `main`, explique o risco e informe os testes executados. Aguarde a integração contínua passar. Remova a branch após integrar.

## O que verificar

- **Livro contábil** — dois lançamentos opostos por movimento, saldo reconciliado e nenhuma conta de cliente negativa. Estornos preservam a operação original.
- **Falhas e repetições** — a mesma chave com os mesmos dados retorna o mesmo ID. A outbox e o movimento são gravados juntos. Reentregas não podem mudar o saldo.
- **Acesso** — o servidor valida a titularidade e exige perfil de administrador para estornar. Nunca inclua credenciais, cookies, tokens ou arquivos de ambiente em um relatório.
- **Painel** — para mudanças visuais, confira teclado, movimento reduzido e larguras de celular e desktop.

O [guia de verificação](docs/verificacao.md) detalha os comandos e o efeito dos testes nos volumes locais. Use uma instância de demonstração exclusiva, pois o roteiro interrompe o Kafka e adiciona movimentos ao extrato.
