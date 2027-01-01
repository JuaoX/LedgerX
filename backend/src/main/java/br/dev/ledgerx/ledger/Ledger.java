package br.dev.ledgerx.ledger;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class Ledger {
    private final JdbcClient sql;

    public Ledger(JdbcClient sql) {
        this.sql = sql;
    }

    public record Account(int number, String label, String balance) {}
    public record Entry(long sequence, UUID id, Instant date, String delta,
                        int counterparty, UUID original, boolean reversed) {}
    public record Page(List<Entry> entries, Long next) {}
    public record Receipt(UUID id) {}

    public List<Account> accounts(String login) {
        return sql.sql("select number,label,balance::text as balance from account where owner_login=? order by number")
                .param(login).query(Account.class).list();
    }

    public Page statement(String login, int number, long before, int size) {
        if (!sql.sql("select exists(select 1 from account where number=? and owner_login=?)")
                .params(number,login).query(Boolean.class).single()) throw new MissingAccount();
        var rows = sql.sql("""
                select p.sequence,m.id,m.created_at,p.delta,
                       case when p.delta>0 then m.source else m.destination end,
                       m.original, r.id is not null
                from posting p join movement m on m.id=p.movement_id
                left join movement r on r.original=m.id
                where p.account_no=? and p.sequence < ?
                order by p.sequence desc limit ?
                """).params(number,before,size+1)
                .query((rs,n) -> new Entry(rs.getLong(1),rs.getObject(2,UUID.class),
                        rs.getTimestamp(3).toInstant(),rs.getString(4),rs.getInt(5),
                        rs.getObject(6,UUID.class),rs.getBoolean(7))).list();
        return rows.size() <= size ? new Page(rows,null)
                : new Page(rows.subList(0,size),rows.get(size-1).sequence());
    }

    @Transactional
    public Receipt send(String login, UUID key, int from, int to, long cents) {
        return sql.sql("select transfer(?,?,?,?,?,null)")
                .params(login,key,from,to,cents).query((rs,n) -> new Receipt(rs.getObject(1,UUID.class))).single();
    }

    @Transactional
    public Receipt reverse(String login, UUID key, UUID id) {
        return sql.sql("select transfer(?,?,null,null,null,?)")
                .params(login,key,id).query((rs,n) -> new Receipt(rs.getObject(1,UUID.class))).single();
    }

    static class MissingAccount extends RuntimeException {}
}
