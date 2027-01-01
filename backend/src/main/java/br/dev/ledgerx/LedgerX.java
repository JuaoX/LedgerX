package br.dev.ledgerx;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableScheduling;

@EnableScheduling
@SpringBootApplication
public class LedgerX {
    public static void main(String[] args) {
        SpringApplication.run(LedgerX.class, args);
    }
}
