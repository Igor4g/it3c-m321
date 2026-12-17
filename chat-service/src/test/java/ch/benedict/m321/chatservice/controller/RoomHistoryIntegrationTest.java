package ch.benedict.m321.chatservice.controller;

import ch.benedict.m321.chatservice.dto.ChatMessage;
import ch.benedict.m321.chatservice.service.RecentMessageBuffer;
import ch.benedict.m321.chatservice.support.TestChat;
import ch.benedict.m321.chatservice.support.TestDatabase;
import org.junit.jupiter.api.Test;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.containers.RabbitMQContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.net.http.HttpResponse;
import java.time.Instant;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;

/** Prüft den HTTP-Verlauf mit SQL, frischen Nachrichten und getrennten Räumen. */
@Testcontainers
class RoomHistoryIntegrationTest {

    @Container
    static PostgreSQLContainer<?> database = TestDatabase.create();

    @Container
    static RabbitMQContainer broker = new RabbitMQContainer("rabbitmq:3.13-management");

    /** Gleiche IDs verschmelzen, gleicher Text in verschiedenen Nachrichten bleibt erhalten. */
    @Test
    void combinesStoredAndRecentMessagesInStableRoomOrder() throws Exception {
        String[] settings = TestDatabase.arguments(database);
        try (TestChat application = new TestChat(broker, settings)) {
            UUID room = UUID.randomUUID();
            UUID otherRoom = UUID.randomUUID();
            Instant time = Instant.parse("2026-12-17T15:00:00Z");
            Instant earlier = time.minusSeconds(1);
            ChatMessage oldest = message("ffffffff-ffff-ffff-ffff-fffffffffff0", room, earlier);
            ChatMessage stored = message("00000000-0000-0000-0000-000000000001", room, time);
            ChatMessage pending = message("80000000-0000-0000-0000-000000000001", room, time);
            ChatMessage foreign = message("ffffffff-ffff-ffff-ffff-fffffffffff1", otherRoom, time);
            TestDatabase.save(application, stored);
            TestDatabase.save(application, oldest);
            TestDatabase.save(application, foreign);
            RecentMessageBuffer recent = application.context.getBean(RecentMessageBuffer.class);
            recent.add(pending);
            recent.add(stored);
            recent.add(foreign);

            ChatMessage[] expected = {oldest, stored, pending};
            ChatMessage[] actual = read(application, room);
            assertArrayEquals(expected, actual);
            ChatMessage[] expectedOther = {foreign};
            ChatMessage[] actualOther = read(application, otherRoom);
            assertArrayEquals(expectedOther, actualOther);
        }
    }

    /** Ein gültiger leerer Raum ist von einem fehlerhaften Aufruf unterscheidbar. */
    @Test
    void returnsEmptyHistoryAndRejectsMissingOrInvalidRoom() throws Exception {
        String[] settings = TestDatabase.arguments(database);
        try (TestChat application = new TestChat(broker, settings)) {
            UUID room = UUID.randomUUID();
            ChatMessage[] empty = read(application, room);
            assertEquals(0, empty.length);
            HttpResponse<String> missing = application.get("/messages", null);
            int missingStatus = missing.statusCode();
            assertEquals(400, missingStatus);
            HttpResponse<String> invalid = application.get("/messages?roomId=1-1-1-1-1", null);
            int invalidStatus = invalid.statusCode();
            assertEquals(400, invalidStatus);
        }
    }

    /** Eine ausgefallene DB ergibt 503 statt einer unvollständigen Erfolgsliste. */
    @Test
    void returnsServiceUnavailableWithoutDatabase() throws Exception {
        String url = "--spring.datasource.url=jdbc:postgresql://127.0.0.1:1/chat?connectTimeout=1";
        try (TestChat application = new TestChat(broker, url)) {
            UUID room = UUID.randomUUID();
            HttpResponse<String> response = application.get("/messages?roomId=" + room, null);
            int status = response.statusCode();
            assertEquals(503, status);
        }
    }

    /** Vergleicht auch Antwortformat und Nachrichtenfelder über echtes HTTP. */
    private ChatMessage[] read(TestChat application, UUID room) throws Exception {
        HttpResponse<String> response = application.get("/messages?roomId=" + room, null);
        int status = response.statusCode();
        assertEquals(200, status);
        String body = response.body();
        return application.mapper.readValue(body, ChatMessage[].class);
    }

    /** Feste IDs und gleicher Text machen die Sortierung und Zusammenführung prüfbar. */
    private ChatMessage message(String id, UUID room, Instant time) {
        UUID messageId = UUID.fromString(id);
        return new ChatMessage(messageId, room, "sender", "Sender", "Same text", time);
    }
}
