package br.dev.ledgerx.events;

import java.util.UUID;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeoutException;
import io.micrometer.core.instrument.MeterRegistry;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
public class Relay {
    static final String TOPIC = "ledger.movements.v1";
    private final JdbcClient sql;
    private final KafkaTemplate<String,String> kafka;
    private final MeterRegistry metrics;

    Relay(JdbcClient sql, KafkaTemplate<String,String> kafka, MeterRegistry metrics) {
        this.sql = sql;
        this.kafka = kafka;
        this.metrics = metrics;
        metrics.gauge("ledger.outbox.pending",this,relay -> relay.pending());
    }

    private long pending() {
        return sql.sql("select count(*) from outbox where published_at is null").query(Long.class).single();
    }

    // Um único agendador. O envio não segura conexão nem locks de contas.
    @Scheduled(fixedDelayString="${ledger.relay-ms:250}")
    public void publish() {
        var batch = sql.sql("""
            select event_id from outbox where published_at is null
            order by created_at,event_id limit 100
            """).query(UUID.class).list();
        for (var id : batch) {
            try {
                kafka.send(TOPIC,id.toString(),id.toString()).get(9,TimeUnit.SECONDS);
                sql.sql("update outbox set published_at=now() where event_id=? and published_at is null")
                        .param(id).update();
                metrics.counter("ledger.outbox.sent").increment();
            } catch (InterruptedException ex) {
                Thread.currentThread().interrupt();
                return;
            } catch (ExecutionException | TimeoutException | RuntimeException ex) {
                metrics.counter("ledger.outbox.errors").increment();
                return;
            }
        }
    }
}
