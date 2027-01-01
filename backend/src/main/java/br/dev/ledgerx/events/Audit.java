package br.dev.ledgerx.events;

import java.util.UUID;
import java.util.concurrent.TimeUnit;
import io.micrometer.core.instrument.MeterRegistry;
import org.springframework.context.annotation.Bean;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.kafka.listener.DefaultErrorHandler;
import org.springframework.stereotype.Component;
import org.springframework.util.backoff.FixedBackOff;

@Component
class Audit {
    private final JdbcClient sql;

    Audit(JdbcClient sql) {
        this.sql = sql;
    }

    // O efeito do consumidor é o registro de entrega. Nunca reaplica uma transferência.
    @KafkaListener(topics=Relay.TOPIC)
    void accept(String value) {
        var id = UUID.fromString(value);
        if (!id.toString().equals(value)) throw new IllegalArgumentException("invalid event");
        sql.sql("insert into inbox(event_id) values (?) on conflict do nothing").param(id).update();
    }

    @Bean
    static DefaultErrorHandler retryThenQuarantine(KafkaTemplate<String,String> kafka, MeterRegistry metrics) {
        return new DefaultErrorHandler((record, failure) -> {
            try {
                String origin = record.partition() + "-" + record.offset();
                kafka.send(Relay.TOPIC + ".dlt",origin,String.valueOf(record.value()))
                        .get(9,TimeUnit.SECONDS);
                metrics.counter("ledger.audit.quarantined").increment();
            } catch (InterruptedException ex) {
                Thread.currentThread().interrupt();
                throw new IllegalStateException("interrupted");
            } catch (Exception ex) {
                // Sem confirmação da DLT, o offset original não avança.
                throw new IllegalStateException("quarantine unavailable");
            }
        },new FixedBackOff(500,2));
    }
}
