package ch.benedict.m321.chatservice.controller;

import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.util.UUID;

/** Verlauf und SSE sollen dieselbe Schreibweise für HTTP-Kennungen verlangen. */
final class RequestUuid {

    /** Enthält nur die gemeinsame HTTP-Prüfung. */
    private RequestUuid() {
    }

    /** Verkürzte UUID-Schreibweisen gehören nicht zum HTTP-Vertrag. */
    static UUID parse(String value) {
        try {
            UUID id = UUID.fromString(value);
            String canonical = id.toString();
            if (!canonical.equalsIgnoreCase(value)) {
                throw new IllegalArgumentException("Non-canonical UUID");
            }
            return id;
        } catch (IllegalArgumentException exception) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid UUID");
        }
    }
}
