# 001 · Duas partidas e saldo projetado

**Aceita.** O valor de cada conta é a soma dos seus lançamentos. A coluna de saldo evita recalcular o histórico em cada débito. PostgreSQL armazena centavos em bigint. O servidor valida os dígitos e o limite, usa long na entrada e devolve valores como texto decimal inteiro. O painel calcula com BigInt.

A única função de escrita de dinheiro concedida à aplicação é `transfer`. Em READ COMMITTED ela serializa pedidos pela chave, bloqueia as contas em ordem numérica, confere titular e saldo e insere o movimento. O gatilho gera as duas partidas opostas e o evento. Outro gatilho valida cada partida, aplica a variação e o CHECK impede saldo negativo em contas comuns. Se um passo falhar, todos voltam juntos.

A conta 0 emite R$ 9.200,00 durante a migração. Não participa de transferências de clientes. UPDATE, DELETE e TRUNCATE de lançamentos e movimentos são recusados por gatilhos. Uma pessoa com privilégios de proprietário ainda poderia alterar o esquema. A proteção vale para o papel restrito da aplicação.

Estorno é integral. Exige perfil administrador no servidor e na rotina SQL. O inverso referencia o original com UNIQUE e exige saldo no recebedor. Não se estornam emissão nem outro estorno. Se o destinatário gastou o saldo, o pedido falha sem criar dívida.

## Verificação

Reconcilie a projeção e o livro com as consultas de `scripts/reconcile.sql`. Um resultado não vazio indica divergência. Em ambiente com escritas simultâneas, use um snapshot único.
