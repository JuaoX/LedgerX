CREATE TABLE customer (
    login text PRIMARY KEY,
    administrator boolean NOT NULL DEFAULT false
);

CREATE TABLE account (
    number integer PRIMARY KEY CHECK (number BETWEEN 0 AND 9999),
    owner_login text REFERENCES customer,
    label text NOT NULL,
    balance bigint NOT NULL DEFAULT 0,
    CHECK ((number = 0) = (owner_login IS NULL)),
    CHECK (number = 0 OR balance >= 0)
);

CREATE TABLE movement (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    request_key uuid NOT NULL UNIQUE,
    actor text REFERENCES customer,
    source integer NOT NULL REFERENCES account,
    destination integer NOT NULL REFERENCES account CHECK (destination <> 0),
    cents bigint NOT NULL CHECK (cents BETWEEN 1 AND 100000000),
    original uuid UNIQUE REFERENCES movement,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    CHECK (source <> destination),
    CHECK ((source = 0) = (actor IS NULL)),
    CHECK (source <> 0 OR original IS NULL)
);

CREATE TABLE posting (
    sequence bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    movement_id uuid NOT NULL REFERENCES movement,
    account_no integer NOT NULL REFERENCES account,
    delta bigint NOT NULL CHECK (delta <> 0),
    UNIQUE (movement_id, account_no)
);
CREATE INDEX statement_idx ON posting(account_no, sequence DESC);

CREATE TABLE outbox (
    event_id uuid PRIMARY KEY REFERENCES movement,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    published_at timestamptz
);
CREATE INDEX outbox_due ON outbox(created_at) WHERE published_at IS NULL;
CREATE TABLE inbox (
    event_id uuid PRIMARY KEY REFERENCES movement,
    received_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE FUNCTION deny_changes() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'immutable' USING ERRCODE = 'LX010';
END $$;

CREATE TRIGGER permanent_posting BEFORE UPDATE OR DELETE OR TRUNCATE ON posting
    FOR EACH STATEMENT EXECUTE FUNCTION deny_changes();
CREATE TRIGGER permanent_movement BEFORE UPDATE OR DELETE OR TRUNCATE ON movement
    FOR EACH STATEMENT EXECUTE FUNCTION deny_changes();

-- A única projeção do saldo vem das partidas, já protegidas pelos locks.
CREATE FUNCTION apply_posting() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM movement m WHERE m.id = NEW.movement_id AND
        ((m.source = NEW.account_no AND NEW.delta = -m.cents) OR
         (m.destination = NEW.account_no AND NEW.delta = m.cents))
    ) THEN
        RAISE EXCEPTION 'invalid_posting' USING ERRCODE = 'LX011';
    END IF;
    UPDATE account SET balance = balance + NEW.delta WHERE number = NEW.account_no;
    RETURN NEW;
END $$;
CREATE TRIGGER apply_delta AFTER INSERT ON posting FOR EACH ROW EXECUTE FUNCTION apply_posting();

CREATE FUNCTION book_movement() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO posting(movement_id,account_no,delta)
    VALUES (NEW.id,NEW.source,-NEW.cents),(NEW.id,NEW.destination,NEW.cents);
    INSERT INTO outbox(event_id) VALUES (NEW.id);
    RETURN NEW;
END $$;
CREATE TRIGGER double_entry AFTER INSERT ON movement FOR EACH ROW EXECUTE FUNCTION book_movement();

-- READ COMMITTED. A chave é global. Uma colisão de hash apenas serializa duas chaves.
CREATE FUNCTION transfer(p_actor text, p_key uuid, p_from integer, p_to integer,
                         p_cents bigint, p_original uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
    prior movement%ROWTYPE;
    result_id uuid;
    debit account%ROWTYPE;
BEGIN
    IF p_key IS NULL OR p_actor IS NULL THEN
        RAISE EXCEPTION 'invalid' USING ERRCODE = 'LX001';
    END IF;
    IF p_original IS NOT NULL THEN
        IF NOT EXISTS (SELECT 1 FROM customer WHERE login=p_actor AND administrator) THEN
            RAISE EXCEPTION 'forbidden' USING ERRCODE = 'LX002';
        END IF;
        SELECT destination, source, cents INTO p_from, p_to, p_cents
        FROM movement WHERE id=p_original AND original IS NULL AND source<>0;
        IF NOT FOUND THEN RAISE EXCEPTION 'missing' USING ERRCODE = 'LX003'; END IF;
    END IF;
    IF p_from IS NULL OR p_to IS NULL OR p_from<=0 OR p_to<=0 OR p_from=p_to
       OR p_cents IS NULL OR p_cents NOT BETWEEN 1 AND 100000000 THEN
        RAISE EXCEPTION 'invalid' USING ERRCODE = 'LX001';
    END IF;

    PERFORM pg_advisory_xact_lock(hashtextextended(p_key::text, 0));
    SELECT * INTO prior FROM movement WHERE request_key=p_key;
    IF FOUND THEN
        IF (prior.actor, prior.source, prior.destination, prior.cents, prior.original)
            IS DISTINCT FROM (p_actor, p_from, p_to, p_cents, p_original) THEN
            RAISE EXCEPTION 'conflict' USING ERRCODE = 'LX004';
        END IF;
        RETURN prior.id;
    END IF;

    PERFORM number FROM account WHERE number IN (p_from,p_to) ORDER BY number FOR UPDATE;
    SELECT * INTO debit FROM account WHERE number=p_from;
    IF NOT FOUND OR (p_original IS NULL AND debit.owner_login<>p_actor)
        OR NOT EXISTS (SELECT 1 FROM account WHERE number=p_to) THEN
        RAISE EXCEPTION 'missing' USING ERRCODE = 'LX003';
    END IF;
    IF p_original IS NOT NULL AND EXISTS (SELECT 1 FROM movement WHERE original=p_original) THEN
        RAISE EXCEPTION 'reversed' USING ERRCODE = 'LX005';
    END IF;
    IF debit.balance < p_cents THEN
        RAISE EXCEPTION 'insufficient' USING ERRCODE = 'LX006';
    END IF;

    INSERT INTO movement(request_key,actor,source,destination,cents,original)
        VALUES (p_key,p_actor,p_from,p_to,p_cents,p_original) RETURNING id INTO result_id;
    RETURN result_id;
END $$;
REVOKE ALL ON FUNCTION transfer(text,uuid,integer,integer,bigint,uuid) FROM PUBLIC;
