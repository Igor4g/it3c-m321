const joinForm = document.querySelector("#join-form");
const joinView = document.querySelector("#join-view");
const displayName = document.querySelector("#display-name");
const roomSelection = document.querySelector("#join-room");
const roomView = document.querySelector("#room-view");
const roomTitle = document.querySelector("#room-title");
const connectionStatus = document.querySelector("#connection-status");
const leaveRoomButton = document.querySelector("#leave-room");
const historyStatus = document.querySelector("#history-status");
const retryHistoryButton = document.querySelector("#retry-history");
const messageList = document.querySelector("#message-list");
const sendForm = document.querySelector("#send-form");
const draftInput = document.querySelector("#draft");
const sendButton = document.querySelector("#send-button");
const sendError = document.querySelector("#send-error");
const timeFormatter = new Intl.DateTimeFormat("de-CH", {
    hour: "2-digit",
    minute: "2-digit"
});

const randomParts = new Uint32Array(4);
crypto.getRandomValues(randomParts);
const senderId = randomParts.join("-");
const drafts = new Map();
const pendingSends = new Set();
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
        historyRetryTimer: null,
        stream: null,
        retryTimer: null
    };
    roomTitle.textContent = currentRoom.name;
    joinView.hidden = true;
    roomView.hidden = false;
    const draft = drafts.get(currentRoom.id);
    draftInput.value = draft?.text ?? "";
    sendError.textContent = "";
    updateSendButton();
    leaveRoomButton.focus();
    setConnectionStatus("Verbindung wird aufgebaut …", false);
    openStream(currentRoom);
}

/** Speichert jeden Entwurf beim Tippen unter der Kennung des aktiven Raums. */
function saveDraft() {
    drafts.set(currentRoom.id, { text: draftInput.value });
    sendError.textContent = "";
    updateSendButton();
}

/** Auch bei einer verlorenen Live-Verbindung bleibt ein Sendeversuch möglich. */
function updateSendButton() {
    const empty = draftInput.value.trim() === "";
    const pending = pendingSends.has(currentRoom.id);
    sendButton.disabled = empty || pending;
}

/** Der POST bestätigt die Annahme. Die Nachricht erscheint über den Live-Stream. */
async function sendMessage(event) {
    event.preventDefault();
    const roomId = currentRoom.id;
    const content = draftInput.value;
    if (content.trim() === "" || pendingSends.has(roomId)) {
        return;
    }
    const sentDraft = drafts.get(roomId);
    pendingSends.add(roomId);
    sendError.textContent = "";
    updateSendButton();

    try {
        const data = { roomId, senderId, senderName: displayName.value, content };
        const body = JSON.stringify(data);
        const response = await fetch("/api/messages", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body
        });
        if (response.status !== 202) {
            throw new Error("Message was not accepted");
        }
        if (drafts.get(roomId) === sentDraft) {
            drafts.delete(roomId);
            if (currentRoom?.id === roomId) {
                draftInput.value = "";
            }
        }
    } catch {
        if (currentRoom?.id === roomId) {
            sendError.textContent = "Nachricht konnte nicht gesendet werden. Bitte versuche es erneut.";
        }
    } finally {
        pendingSends.delete(roomId);
        if (currentRoom?.id === roomId) {
            updateSendButton();
        }
    }
}

/** Erlaubt nach einer Korrektur des Namens erneut das Absenden. */
function clearNameError() {
    displayName.setCustomValidity("");
}

/** Beendet das Laden, damit die alte Antwort keine andere Auswahl überschreibt. */
function leaveRoom() {
    const room = currentRoom;
    currentRoom = null;
    clearTimeout(room.retryTimer);
    clearTimeout(room.historyRetryTimer);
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

/** Zeigt an, ob die aktuell gewählte Raumverbindung offen ist. */
function setConnectionStatus(text, connected) {
    connectionStatus.textContent = text;
    connectionStatus.dataset.connected = String(connected);
}

/** Der Live-Empfang beginnt vor dem Verlauf, damit beim Einstieg keine Lücke entsteht. */
function openStream(room) {
    const roomId = encodeURIComponent(room.id);
    const stream = new EventSource(`/api/stream?roomId=${roomId}`);
    room.stream = stream;

    // Auch nach dem Wechsel zurück in denselben Raum zählt nur die aktuelle Auswahl.
    stream.addEventListener("open", () => {
        if (currentRoom === room && room.stream === stream) {
            setConnectionStatus("Verbunden", true);
            loadHistory(room);
        }
    });

    // EventSource übernimmt die Wiederverbindung selbst, solange sie möglich ist.
    stream.addEventListener("error", () => {
        if (currentRoom === room && room.stream === stream) {
            reconnect(room, stream);
        }
    });

    // SSE-Ereignisse und der Verlauf verwenden dieselbe Nachrichten-ID.
    stream.addEventListener("message", event => {
        if (currentRoom !== room || room.stream !== stream) {
            return;
        }
        const message = JSON.parse(event.data);
        if (message.roomId === room.id) {
            receiveMessage(room, message);
        }
    });
}

/** Bei einer endgültig geschlossenen Verbindung übernimmt genau ein neuer Versuch. */
function reconnect(room, stream) {
    setConnectionStatus("Verbindung unterbrochen. Neuer Versuch …", false);
    if (stream.readyState !== EventSource.CLOSED || room.retryTimer !== null) {
        return;
    }
    // Ein alter Versuch darf nach einem Raumwechsel keinen Stream mehr öffnen.
    room.retryTimer = setTimeout(() => {
        room.retryTimer = null;
        if (currentRoom === room && room.stream === stream) {
            openStream(room);
        }
    }, 1000);
}

/** Der Verlaufsabruf darf auch nach einem schnellen Wechsel keine alte Ansicht ändern. */
async function loadHistory(room, retriesLeft = 3) {
    clearTimeout(room.historyRetryTimer);
    room.historyRetryTimer = null;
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
        if (currentRoom !== room || room.historyRequest !== request) {
            return;
        }
        if (response.status === 503 && retriesLeft > 0) {
            historyStatus.textContent = "Verlauf vorübergehend nicht verfügbar. Neuer Versuch …";
            // Bei einem kurzen DB-Ausfall kann der laufende Stream offen bleiben.
            room.historyRetryTimer = setTimeout(() => {
                if (currentRoom === room) {
                    loadHistory(room, retriesLeft - 1);
                }
            }, 1000);
            return;
        }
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
    const scrollPosition = messageList.scrollTop;
    const followLatest = isNearBottom();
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
    messageList.scrollTop = followLatest ? messageList.scrollHeight : scrollPosition;
    historyStatus.textContent = combined.size === 0 ? "Noch keine Nachrichten." : "";
}

/** Wer ältere Beiträge liest, behält die Leseposition. */
function isNearBottom() {
    const remaining = messageList.scrollHeight - messageList.scrollTop - messageList.clientHeight;
    return remaining < 24;
}

/** Die ID verhindert eine doppelte Zeile bei einer Überschneidung mit dem Verlauf. */
function receiveMessage(room, message) {
    if (room.messages.has(message.id)) {
        return;
    }
    room.messages.set(message.id, message);
    const followLatest = isNearBottom();
    const row = createMessageRow(message);
    messageList.append(row);
    if (followLatest) {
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
draftInput.addEventListener("input", saveDraft);
sendForm.addEventListener("submit", sendMessage);
