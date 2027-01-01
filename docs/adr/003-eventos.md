# 003 · Entrega pelo menos uma vez

**Aceita.** PostgreSQL é a fonte de verdade. Uma chamada síncrona ao broker no meio da transferência criaria uma dependência de disponibilidade e uma janela de inconsistência.

O gatilho salva o UUID na outbox no mesmo commit. Uma tarefa de instância única lê lotes de até 100, envia o UUID como chave e valor em `ledger.movements.v1` e só então marca a publicação após a confirmação do Kafka. A chamada não segura as contas nem uma transação SQL. Falha ou timeout mantém o item pendente. A retomada começa pelos mais antigos.

Uma interrupção entre o ACK e a marcação pode produzir duplicatas. O consumidor confirma a entrega inserindo na inbox com chave primária e ON CONFLICT DO NOTHING. A gravação ocorre antes de retornar ao listener, cujo ack é por registro. O consumidor não movimenta dinheiro.

Após duas novas tentativas de consumo, o registro vai para `ledger.movements.v1.dlt`, com partição e offset originais na chave. Se o envio à fila falhar, o recuperador lança erro. Uma falha de entrega ao broker permanece na outbox. Uma falha definitiva de processamento vai para a DLT. A recuperação da DLT é manual, após corrigir a causa e validar o identificador.

Há um único broker e uma instância da aplicação. Perda do volume, expiração da retenção e operação de várias réplicas não são cobertas. Não há garantia de ordem global dos eventos. O histórico usa a ordem do livro.
