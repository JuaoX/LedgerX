BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;

SELECT number, balance, coalesce(sum(delta), 0) AS book
FROM account LEFT JOIN posting ON account_no = number
GROUP BY number
HAVING balance <> coalesce(sum(delta), 0) OR (number <> 0 AND balance < 0);

SELECT m.id FROM movement m LEFT JOIN posting p ON m.id = p.movement_id
GROUP BY m.id
HAVING count(p.sequence) <> 2 OR sum(delta) <> 0
    OR count(*) FILTER (WHERE p.account_no=m.source AND p.delta=-m.cents) <> 1
    OR count(*) FILTER (WHERE p.account_no=m.destination AND p.delta=m.cents) <> 1;

SELECT sum(balance) AS total FROM account HAVING sum(balance) <> 0;
SELECT id FROM movement LEFT JOIN outbox ON event_id=id WHERE event_id IS NULL;

COMMIT;
