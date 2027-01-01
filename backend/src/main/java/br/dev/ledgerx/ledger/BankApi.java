package br.dev.ledgerx.ledger;

import java.util.List;
import java.util.UUID;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.security.core.Authentication;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
public class BankApi {
    private final Ledger ledger;

    BankApi(Ledger ledger) {
        this.ledger = ledger;
    }

    public record Session(String login, boolean admin, String csrf) {}

    @GetMapping("/session")
    Session session(Authentication auth, CsrfToken token) {
        boolean admin = auth != null && auth.getAuthorities().stream()
                .anyMatch(a -> a.getAuthority().equals("ROLE_ADMIN"));
        return new Session(auth == null ? null : auth.getName(), admin, token.getToken());
    }

    @GetMapping("/accounts")
    List<Ledger.Account> accounts(Authentication auth) {
        return ledger.accounts(auth.getName());
    }

    @GetMapping("/accounts/{number}/statement")
    Ledger.Page entries(Authentication auth, @PathVariable @Min(1) @Max(9999) int number,
            @RequestParam(defaultValue="9223372036854775807") @Positive long before,
            @RequestParam(defaultValue="8") @Min(1) @Max(50) int size) {
        return ledger.statement(auth.getName(),number,before,size);
    }

    // O formulário usa strings decimais canônicas. Rejeita frações, expoentes e overflow.
    public record Payment(@NotBlank @Pattern(regexp="[1-9][0-9]{0,3}") String from,
                          @NotBlank @Pattern(regexp="[1-9][0-9]{0,3}") String to,
                          @NotBlank @Pattern(regexp="[1-9][0-9]{0,7}|100000000") String cents) {}

    @PostMapping("/transfers")
    Ledger.Receipt transfer(Authentication auth, @RequestHeader("Idempotency-Key") UUID key,
                            @Valid @RequestBody Payment payment) {
        return ledger.send(auth.getName(),key,Integer.parseInt(payment.from()),
                Integer.parseInt(payment.to()),Long.parseLong(payment.cents()));
    }

    @PostMapping("/transfers/{id}/reversal")
    Ledger.Receipt reverse(Authentication auth, @RequestHeader("Idempotency-Key") UUID key,
                           @PathVariable UUID id) {
        return ledger.reverse(auth.getName(),key,id);
    }
}
