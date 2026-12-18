const joinForm = document.querySelector("#join-form");
const joinView = document.querySelector("#join-view");
const displayName = document.querySelector("#display-name");
const roomSelection = document.querySelector("#join-room");
const roomView = document.querySelector("#room-view");
const roomTitle = document.querySelector("#room-title");
const leaveRoomButton = document.querySelector("#leave-room");
const historyStatus = document.querySelector("#history-status");
const retryHistoryButton = document.querySelector("#retry-history");
const messageList = document.querySelector("#message-list");
const timeFormatter = new Intl.DateTimeFormat("de-CH", {
    hour: "2-digit",
    minute: "2-digit"
});

const randomParts = new Uint32Array(4);
crypto.getRandomValues(randomParts);
const senderId = randomParts.join("-");
let currentRoom = null;

/** Prüft den Anzeigenamen, bevor die Raumansicht geöffnet wird. */
function enterRoom(event) {
    event.preventDefault();
    const name = displayName.value.trim();
    if (name === "") {
        displayName.setCustomValidity("Bitte gib einen Namen ein.");
        displayName.reportValidity();
        return;
    }
    displayName.value = name;
    const selectedRoom = roomSelection.selectedOptions[0];
    currentRoom = {
        id: selectedRoom.value,
        name: selectedRoom.textContent,
        messages: new Map(),
        historyRequest: null,
        stream: null
    };
    roomTitle.textContent = currentRoom.name;
    joinView.hidden = true;
    roomView.hidden = false;
    leaveRoomButton.focus();
    openStream(currentRoom);
}

/** Erlaubt nach einer Korrektur des Namens erneut das Absenden. */
function clearNameError() {
    displayName.setCustomValidity("");
}

/** Beendet das Laden, damit die alte Antwort keine andere Auswahl überschreibt. */
function leaveRoom() {
    const room = currentRoom;
    currentRoom = null;
    room.stream.close();
    if (room.historyRequest) {
        room.historyRequest.abort();
    }
    retryHistoryButton.hidden = true;
    historyStatus.textContent = "";
    messageList.replaceChildren();
    roomView.hidden = true;
    joinView.hidden = false;
    roomSelection.focus();
}

/** Der Live-Empfang beginnt vor dem Verlauf, damit beim Einstieg keine Lücke entsteht. */
function openStream(room) {
    historyStatus.textContent = "Verbindung wird aufgebaut …";
    const roomId = encodeURIComponent(room.id);
    const stream = new EventSource(`/api/stream?roomId=${roomId}`);
    room.stream = stream;

    // Auch nach dem Wechsel zurück in denselben Raum zählt nur die aktuelle Auswahl.
    stream.addEventListener("open", () => {
        if (currentRoom === room) {
            loadHistory(room);
        }
    });

    // SSE-Ereignisse und der Verlauf verwenden dieselbe Nachrichten-ID.
    stream.addEventListener("message", event => {
        if (currentRoom !== room) {
            return;
        }
        const message = JSON.parse(event.data);
        if (message.roomId === room.id) {
            receiveMessage(room, message);
        }
    });
}

/** Der Verlaufsabruf darf auch nach einem schnellen Wechsel keine alte Ansicht ändern. */
async function loadHistory(room) {
    if (room.historyRequest) {
        room.historyRequest.abort();
    }
    const request = new AbortController();
    room.historyRequest = request;
    historyStatus.textContent = "Verlauf wird geladen …";
    retryHistoryButton.hidden = true;
    const roomId = encodeURIComponent(room.id);

    try {
        const response = await fetch(`/api/messages?roomId=${roomId}`, {
            signal: request.signal,
            cache: "no-store"
        });
        if (!response.ok) {
            throw new Error("History request failed");
        }
        const messages = await response.json();
        if (currentRoom !== room || room.historyRequest !== request) {
            return;
        }
        mergeHistory(room, messages);
    } catch {
        if (currentRoom === room && room.historyRequest === request) {
            historyStatus.textContent = "Der Verlauf konnte nicht geladen werden.";
            retryHistoryButton.hidden = false;
        }
    } finally {
        if (room.historyRequest === request) {
            room.historyRequest = null;
        }
    }
}

/** Wiederholt nur die Abfrage für den aktuell gewählten Raum. */
function retryHistory() {
    loadHistory(currentRoom);
}

/** Die geordnete Historie kommt zuerst, danach noch fehlende Live-Ereignisse. */
function mergeHistory(room, history) {
    const combined = new Map();
    for (const message of history) {
        if (message.roomId === room.id) {
            combined.set(message.id, message);
        }
    }
    for (const message of room.messages.values()) {
        if (!combined.has(message.id)) {
            combined.set(message.id, message);
        }
    }
    room.messages = combined;
    const rows = document.createDocumentFragment();
    for (const message of combined.values()) {
        const row = createMessageRow(message);
        rows.append(row);
    }
    messageList.replaceChildren(rows);
    messageList.scrollTop = messageList.scrollHeight;
    historyStatus.textContent = combined.size === 0 ? "Noch keine Nachrichten." : "";
}

/** Die ID verhindert eine doppelte Zeile bei einer Überschneidung mit dem Verlauf. */
function receiveMessage(room, message) {
    if (room.messages.has(message.id)) {
        return;
    }
    room.messages.set(message.id, message);
    const distanceFromBottom = messageList.scrollHeight - messageList.scrollTop - messageList.clientHeight;
    const row = createMessageRow(message);
    messageList.append(row);
    if (distanceFromBottom < 24) {
        messageList.scrollTop = messageList.scrollHeight;
    }
    if (historyStatus.textContent === "Noch keine Nachrichten.") {
        historyStatus.textContent = "";
    }
}

/** Namen und Beiträge sind Text. Der Browser soll sie niemals als HTML auswerten. */
function createMessageRow(message) {
    const row = document.createElement("li");
    row.className = "message";
    const ownMessage = message.senderId === senderId;
    row.classList.toggle("message--own", ownMessage);

    const metadata = document.createElement("div");
    metadata.className = "message-meta";
    const author = document.createElement("strong");
    author.textContent = ownMessage ? `${message.senderName} (du)` : message.senderName;
    const time = document.createElement("time");
    time.dateTime = message.sentAt;
    const sentAt = new Date(message.sentAt);
    time.textContent = timeFormatter.format(sentAt);
    metadata.append(author, time);

    const content = document.createElement("p");
    content.className = "message-content";
    content.textContent = message.content;
    row.append(metadata, content);
    return row;
}

joinForm.addEventListener("submit", enterRoom);
displayName.addEventListener("input", clearNameError);
leaveRoomButton.addEventListener("click", leaveRoom);
retryHistoryButton.addEventListener("click", retryHistory);
