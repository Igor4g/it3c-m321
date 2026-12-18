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
let historyRequest = null;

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
    currentRoom = { id: selectedRoom.value, name: selectedRoom.textContent };
    roomTitle.textContent = currentRoom.name;
    joinView.hidden = true;
    roomView.hidden = false;
    leaveRoomButton.focus();
    loadHistory();
}

/** Erlaubt nach einer Korrektur des Namens erneut das Absenden. */
function clearNameError() {
    displayName.setCustomValidity("");
}

/** Beendet das Laden, damit die alte Antwort keine andere Auswahl überschreibt. */
function leaveRoom() {
    if (historyRequest) {
        historyRequest.abort();
        historyRequest = null;
    }
    currentRoom = null;
    messageList.replaceChildren();
    roomView.hidden = true;
    joinView.hidden = false;
    roomSelection.focus();
}

/** Der Verlauf ist die erste Datenquelle beim Eintritt in einen Raum. */
async function loadHistory() {
    const request = new AbortController();
    historyRequest = request;
    historyStatus.textContent = "Verlauf wird geladen …";
    retryHistoryButton.hidden = true;
    const roomId = encodeURIComponent(currentRoom.id);

    try {
        const response = await fetch(`/api/messages?roomId=${roomId}`, { signal: request.signal });
        if (!response.ok) {
            throw new Error("History request failed");
        }
        const messages = await response.json();
        if (historyRequest !== request) {
            return;
        }
        for (const message of messages) {
            const row = createMessageRow(message);
            messageList.append(row);
        }
        historyStatus.textContent = messages.length === 0 ? "Noch keine Nachrichten." : "";
    } catch {
        if (historyRequest === request) {
            historyStatus.textContent = "Der Verlauf konnte nicht geladen werden.";
            retryHistoryButton.hidden = false;
        }
    } finally {
        if (historyRequest === request) {
            historyRequest = null;
        }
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
retryHistoryButton.addEventListener("click", loadHistory);
