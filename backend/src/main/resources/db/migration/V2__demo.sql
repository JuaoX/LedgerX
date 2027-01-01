INSERT INTO customer(login,administrator) VALUES ('ana',false), ('leo',false), ('admin',true);
INSERT INTO account(number,owner_login,label) VALUES
    (0,NULL,'Emissão'), (1001,'ana','Conta principal'), (1002,'ana','Reserva'),
    (2001,'leo','Conta principal'), (3001,'admin','Conta principal');
INSERT INTO movement(request_key,source,destination,cents) VALUES
    (gen_random_uuid(),0,1001,425000), (gen_random_uuid(),0,1002,75000),
    (gen_random_uuid(),0,2001,300000), (gen_random_uuid(),0,3001,120000);

-- O Compose cria esta role antes do Flyway. Testcontainers usa um banco isolado.
DO $$
BEGIN
    IF EXISTS (SELECT FROM pg_roles WHERE rolname='ledger_app') THEN
        GRANT USAGE ON SCHEMA public TO ledger_app;
        GRANT SELECT ON account, movement, posting, outbox, inbox TO ledger_app;
        GRANT UPDATE(published_at) ON outbox TO ledger_app;
        GRANT INSERT(event_id) ON inbox TO ledger_app;
        GRANT EXECUTE ON FUNCTION transfer(text,uuid,integer,integer,bigint,uuid) TO ledger_app;
    END IF;
END $$;
