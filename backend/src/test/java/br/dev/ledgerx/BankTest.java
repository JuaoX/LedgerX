package br.dev.ledgerx;

import br.dev.ledgerx.ledger.Ledger;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.IntFunction;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.config.annotation.authentication.configuration.AuthenticationConfiguration;
import org.springframework.security.core.AuthenticationException;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.kafka.KafkaContainer;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.apache.kafka.clients.consumer.KafkaConsumer;
import org.apache.kafka.common.serialization.StringDeserializer;

import static org.junit.jupiter.api.Assertions.*;
import static org.awaitility.Awaitility.await;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties={"management.server.port=0","management.tracing.export.enabled=false"})
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class BankTest {
    static final PostgreSQLContainer db = new PostgreSQLContainer("postgres:19.0");
    static final KafkaContainer broker = new KafkaContainer("apache/kafka:4.4.0");
    static final String anaPassword = UUID.randomUUID().toString();
    static final String topic = "ledger.movements.v1";

    @DynamicPropertySource
    static void settings(DynamicPropertyRegistry properties) {
        db.start();
        broker.start();
        properties.add("spring.datasource.url",db::getJdbcUrl);
        properties.add("spring.datasource.username",db::getUsername);
        properties.add("spring.datasource.password",db::getPassword);
        properties.add("spring.kafka.bootstrap-servers",broker::getBootstrapServers);
        properties.add("demo.ana", () -> anaPassword);
        for (var login : List.of("leo","admin"))
            properties.add("demo." + login, () -> UUID.randomUUID().toString());
    }

    @Autowired AuthenticationConfiguration authentication;
    @Autowired Ledger ledger;
    @Autowired JdbcClient sql;
    @Autowired KafkaTemplate<String,String> kafka;

    long count(String query) {
        return sql.sql(query).query(Long.class).single();
    }

    void reconciled() {
        assertEquals(0,count("select sum(balance) from account"));
        assertEquals(0,count("select count(*) from account where number<>0 and balance<0"));
        assertEquals(0,count("""
            select count(*) from account where balance is distinct from
            (select sum(delta) from posting where account_no=number)
            """));
        assertEquals(0,count("""
            select count(*) from movement m where
            (select count(*)<>2 or sum(delta)<>0 from posting p where p.movement_id=m.id)
            """));
        assertEquals(count("select count(*) from movement"),count("select count(*) from outbox"));
    }

    void drained() {
        await().atMost(Duration.ofSeconds(120)).untilAsserted(() -> {
            assertEquals(0,count("select count(*) from outbox where published_at is null"));
            assertEquals(0,count("select count(*) from outbox o left join inbox i using(event_id) where i.event_id is null"));
        });
    }

    @Test @Order(0)
    void credentials() throws Exception {
        var manager = authentication.getAuthenticationManager();
        var valid = UsernamePasswordAuthenticationToken.unauthenticated("ana",anaPassword);
        var user = manager.authenticate(valid);
        assertTrue(user.isAuthenticated());
        assertEquals("ana",user.getName());
        assertTrue(user.getAuthorities().stream().noneMatch(a -> a.getAuthority().equals("ROLE_ADMIN")));
        var wrong = UsernamePasswordAuthenticationToken.unauthenticated("ana",UUID.randomUUID().toString());
        assertThrows(AuthenticationException.class,() -> manager.authenticate(wrong));
    }

    @Test @Order(1)
    void brokerOutageAndPoisonMessage() throws Exception {
        drained();
        var client = broker.getDockerClient();
        client.pauseContainerCmd(broker.getContainerId()).exec();
        UUID id;
        try {
            id = ledger.send("ana", UUID.randomUUID(),1001,2001,11).id();
            await().during(Duration.ofSeconds(9)).atMost(Duration.ofSeconds(15))
                .until(() -> count("select count(*) from outbox where published_at is null")==1);
        } finally {
            client.unpauseContainerCmd(broker.getContainerId()).exec();
        }
        drained();
        kafka.send(topic,id.toString(),id.toString()).get(10,TimeUnit.SECONDS);
        kafka.send(topic,id.toString(),"invalid-event").get(10,TimeUnit.SECONDS);
        Map<String,Object> config = Map.of("bootstrap.servers",broker.getBootstrapServers(),
                "group.id",UUID.randomUUID().toString(),"auto.offset.reset","earliest");
        try (var reader = new KafkaConsumer<>(config,new StringDeserializer(),new StringDeserializer())) {
            reader.subscribe(List.of(topic + ".dlt"));
            await().pollInSameThread().atMost(Duration.ofSeconds(45)).until(() ->
                !reader.poll(Duration.ofMillis(500)).isEmpty());
        }
        assertEquals(5,count("select count(*) from inbox"));
        ledger.reverse("admin",UUID.randomUUID(),id);
        reconciled();
    }

    private <T> List<T> race(int n, IntFunction<T> work) throws Exception {
        var ready = new CountDownLatch(n);
        var start = new CountDownLatch(1);
        try (var pool = Executors.newVirtualThreadPerTaskExecutor()) {
            var futures = new ArrayList<Future<T>>();
            for (int i=0;i<n;i++) {
                int index = i;
                futures.add(pool.submit(() -> {
                    ready.countDown();
                    assertTrue(start.await(30,TimeUnit.SECONDS), "Largada não autorizada a tempo");
                    return work.apply(index);
                }));
            }
            boolean waiting = ready.await(25,TimeUnit.SECONDS);
            start.countDown();
            assertTrue(waiting);
            var results = new ArrayList<T>();
            for (var f : futures) results.add(f.get(120,TimeUnit.SECONDS));
            return results;
        }
    }

    @Test @Order(2)
    void concurrentTransfers() throws Exception {
        long initial = count("select count(*) from movement");
        var balances = ledger.accounts("ana");
        var counterparty = ledger.accounts("leo");
        long started = System.nanoTime();
        var ids = race(1000, i -> i%2==0
                ? ledger.send("ana",UUID.randomUUID(),1001,2001,3).id()
                : ledger.send("leo",UUID.randomUUID(),2001,1001,3).id());
        assertEquals(1000,new HashSet<>(ids).size());
        assertEquals(initial+1000,count("select count(*) from movement"));
        assertEquals(balances,ledger.accounts("ana"));
        assertEquals(counterparty,ledger.accounts("leo"));
        System.out.printf("1000 transferências confirmadas e saldos verificados em %d ms%n",
                TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - started));
        reconciled();
        drained();
    }

    @Test @Order(3)
    void retryAndCompensation() throws Exception {
        var key = UUID.randomUUID();
        long n = count("select count(*) from movement");
        var ids = race(100,i -> ledger.send("ana",key,1001,2001,1200).id());
        assertEquals(1,new HashSet<>(ids).size());
        assertEquals(n+1,count("select count(*) from movement"));
        assertThrows(DataAccessException.class,() -> ledger.send("ana",key,1001,2001,1201));
        assertThrows(DataAccessException.class,() -> ledger.reverse("ana",UUID.randomUUID(),ids.getFirst()));
        var reversals = race(20,i -> {
            try {
                ledger.reverse("admin",UUID.randomUUID(),ids.getFirst());
                return true;
            } catch (DataAccessException ex) {
                return false;
            }
        });
        assertEquals(1,Collections.frequency(reversals,true));
        assertEquals(n+2,count("select count(*) from movement"));
        assertThrows(DataAccessException.class,() -> ledger.send("leo",UUID.randomUUID(),1001,2001,1));
        assertThrows(RuntimeException.class,() -> ledger.statement("ana",2001,Long.MAX_VALUE,1));
        var page = ledger.statement("ana",1001,Long.MAX_VALUE,2);
        assertTrue(page.entries().getLast().reversed());
        assertTrue(ledger.statement("ana",1001,page.next(),2).entries().getFirst().sequence()<page.next());
        reconciled();
    }

    @Test @Order(4)
    void competingWithdrawals() throws Exception {
        var winners = race(20,i -> {
            try {
                ledger.send("ana",UUID.randomUUID(),1002,2001,50000);
                return true;
            } catch (DataAccessException ex) {
                return false;
            }
        });
        assertEquals(1,Collections.frequency(winners,true));
        assertEquals(25000,count("select balance from account where number=1002"));
        reconciled();
    }
}
