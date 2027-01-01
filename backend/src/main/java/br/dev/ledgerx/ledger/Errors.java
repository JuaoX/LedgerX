package br.dev.ledgerx.ledger;

import java.sql.SQLException;
import org.springframework.dao.DataAccessException;
import org.springframework.beans.TypeMismatchException;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.ErrorResponse;

@RestControllerAdvice
class Errors {
    record Problem(String code) {}

    @ExceptionHandler({TypeMismatchException.class, HttpMessageNotReadableException.class})
    ResponseEntity<Problem> invalid() {
        return error(400,"INVALID");
    }

    @ExceptionHandler(Ledger.MissingAccount.class)
    ResponseEntity<Problem> missing() {
        return error(404,"NOT_FOUND");
    }

    @ExceptionHandler(DataAccessException.class)
    ResponseEntity<Problem> database(DataAccessException ex) {
        for (Throwable cause = ex; cause != null; cause = cause.getCause()) {
            if (!(cause instanceof SQLException sql)) continue;
            return switch (String.valueOf(sql.getSQLState())) {
                case "LX001" -> error(400,"INVALID");
                case "LX002" -> error(403,"FORBIDDEN");
                case "LX003" -> error(404,"NOT_FOUND");
                case "LX004" -> error(409,"KEY_CONFLICT");
                case "LX005" -> error(409,"REVERSED");
                case "LX006" -> error(409,"INSUFFICIENT");
                default -> error(503,"UNAVAILABLE");
            };
        }
        return error(503,"UNAVAILABLE");
    }

    @ExceptionHandler(Exception.class)
    ResponseEntity<Problem> fallback(Exception e) {
        if (e instanceof ErrorResponse web) return error(web.getStatusCode().value(),"INVALID");
        return error(500,"UNAVAILABLE");
    }

    private ResponseEntity<Problem> error(int status, String code) {
        return ResponseEntity.status(status).body(new Problem(code));
    }
}
