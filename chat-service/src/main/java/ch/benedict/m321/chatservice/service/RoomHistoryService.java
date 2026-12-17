package ch.benedict.m321.chatservice.service;

import ch.benedict.m321.chatservice.dto.ChatMessage;
import ch.benedict.m321.chatservice.repository.MessageHistoryRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Ergänzt den gespeicherten Raumverlauf um Nachrichten, die gerade erst eingetroffen sind. */
@Service
@RequiredArgsConstructor
public class RoomHistoryService {

    private final MessageHistoryRepository history;
    private final RecentMessageBuffer recentMessages;

    /** Liest den Puffer zuerst, damit eine während der Abfrage gespeicherte Nachricht sichtbar bleibt. */
    public List<ChatMessage> load(UUID roomId) {
        List<ChatMessage> recent = recentMessages.snapshot();
        List<ChatMessage> stored = loadStored(roomId);
        Map<UUID, ChatMessage> byId = new HashMap<>();
        for (ChatMessage message : stored) {
            UUID id = message.id();
            byId.put(id, message);
        }
        for (ChatMessage message : recent) {
            UUID messageRoom = message.roomId();
            if (roomId.equals(messageRoom)) {
                UUID id = message.id();
                byId.putIfAbsent(id, message);
            }
        }
        Collection<ChatMessage> unique = byId.values();
        List<ChatMessage> ordered = new ArrayList<>(unique);
        ordered.sort(this::compare);
        return ordered;
    }

    /** Bei einem DB-Ausfall kann der Puffer keinen vollständigen Verlauf ersetzen. */
    private List<ChatMessage> loadStored(UUID roomId) {
        try {
            return history.listByRoom(roomId);
        } catch (DataAccessException exception) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "History temporarily unavailable");
        }
    }

    /** Gleichzeitige Nachrichten werden wie in PostgreSQL nach kanonischer UUID geordnet. */
    private int compare(ChatMessage first, ChatMessage second) {
        Instant firstTime = first.sentAt();
        Instant secondTime = second.sentAt();
        int byTime = firstTime.compareTo(secondTime);
        if (byTime != 0) {
            return byTime;
        }
        UUID firstUuid = first.id();
        UUID secondUuid = second.id();
        String firstId = firstUuid.toString();
        String secondId = secondUuid.toString();
        return firstId.compareTo(secondId);
    }
}
