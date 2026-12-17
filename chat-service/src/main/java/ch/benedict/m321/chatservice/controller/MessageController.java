package ch.benedict.m321.chatservice.controller;

import ch.benedict.m321.chatservice.dto.AcceptedResponse;
import ch.benedict.m321.chatservice.dto.ChatMessage;
import ch.benedict.m321.chatservice.dto.SendMessageRequest;
import ch.benedict.m321.chatservice.service.RoomHistoryService;
import ch.benedict.m321.chatservice.service.MessageService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

/**
 * Bietet Annahme und Verlauf unter derselben Nachrichtenadresse an.
 *
 * Der Gateway leitet die Aufrufe aus dem Browser über das Docker-Netz weiter.
 */
@RestController
@RequiredArgsConstructor
public class MessageController {

    private final MessageService messageService;
    private final RoomHistoryService roomHistoryService;

    /** Der erste Eintritt in einen Raum braucht Verlauf, bevor der Browser eine Ereignis-ID kennt. */
    @GetMapping("/messages")
    public List<ChatMessage> history(@RequestParam String roomId) {
        UUID room = RequestUuid.parse(roomId);
        return roomHistoryService.load(room);
    }

    /**
     * Nimmt eine Nachricht entgegen.
     *
     * Antwort ist 202 und nicht 201, weil die Nachricht angenommen, aber
     * noch nirgends gespeichert ist. Der Statuscode sagt genau das aus,
     * was das System tut.
     */
    @PostMapping("/messages")
    public ResponseEntity<AcceptedResponse> send(@Valid @RequestBody SendMessageRequest request) {
        AcceptedResponse response = messageService.accept(request);
        ResponseEntity.BodyBuilder responseBuilder = ResponseEntity.accepted();
        return responseBuilder.body(response);
    }
}
