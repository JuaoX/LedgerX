# 004 · Aplicação única e demonstração local

**Aceita.** O monólito reúne acesso, livro e eventos. Spring Boot serve o build do React e a API na mesma origem. A sessão em memória expira por inatividade e se perde ao reiniciar a aplicação. A proteção CSRF se aplica também ao login. O limite local por IP usa janelas fixas de um minuto, 30 requisições de login e 6.000 para as demais rotas da API. O servidor ignora cabeçalhos de IP enviados pelo cliente. Um NAT pode agrupar usuários.

Ana, Léo e administrador são perfis fixos. As senhas aleatórias ficam em volumes privados do projeto Docker e são codificadas com BCrypt para autenticação em memória. A tela mostra como consultar a senha com acesso ao Docker local. O administrador usa o código informado pelo titular, sem consultar contas alheias. A lista de destinos é um diretório fictício estático.

O pool usa ledger_app com leitura do livro, execução da função e permissões mínimas para confirmar eventos. O Flyway possui credenciais de proprietário montadas no mesmo contêiner apenas para migrar. A separação limita o SQL comum, mas não protege contra comprometimento do processo. A função confia no ator informado pelo servidor. Não há RLS por sessão individual.

As portas publicadas usam loopback. O ambiente local usa HTTP, rede interna Docker e um broker sem autenticação. A aplicação não registra corpos, credenciais, saldos nem identificadores de contas em logs próprios. Os traces de diagnóstico ficam em memória no Jaeger. A interface de operações é deliberadamente local. Não a exponha à internet.
