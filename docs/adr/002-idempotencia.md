# 002 · Uma intenção por chave

**Aceita.** A chave UUID é global e acompanha uma única confirmação. O servidor identifica o ator pela sessão. Antes de consultar o movimento, a função adquire um lock transacional consultivo pela chave. Colisões no hash podem serializar operações independentes, sem alterar a igualdade do UUID.

Um registro encontrado devolve o mesmo identificador se ator, origem, destino, centavos e referência de estorno coincidirem. Qualquer divergência gera conflito. A restrição UNIQUE é a última defesa. Apenas pedidos confirmados reservam uma chave permanentemente. Uma falha antes do commit desfaz a reserva.

O cliente mantém o pedido ainda sem confirmação em sessionStorage por perfil e aba. Uma nova tentativa usa a mesma chave. Fechar a aba pode perder a chave. Confira o extrato antes de criar uma intenção nova. Os IDs públicos das operações são independentes das chaves.

Cada operação de dinheiro usa o mesmo caminho de bloqueio. O extrato usa a sequência decrescente de cada partida com cursor exclusivo. Novas partidas da mesma conta ficam antes da página lida. Ao atualizar, a navegação volta à primeira página.
