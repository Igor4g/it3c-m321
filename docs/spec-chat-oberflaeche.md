# Spezifikation der Chat-Oberfläche

## Technologie

1. HTML, CSS und JavaScript: Diesen Code kann ich erklären.
2. EveentSource zeigt neue Nachrichten, ohne dass die Seite neu geladen wird.
3. Nginx liefert Seite und API unter derselben Adresse aus, deshalb braucht es kein CORS.

## Vertrag

`GET /` liefert HTML, `GET /styles.css` das CSS und `GET /chat.js` das JavaScript. Die drei API-Aufrufe laufen alle unter `/api`.

### Verlauf laden

Der bestehende SSE-Stream schickt beim Einstieg nur neue Nachrichten. Den bisherigen Verlauf braucht die Oberfläche darum als eigenen Lesezugriff. Der Chat-Service liest die gespeicherten Nachrichten aus PostgreSQL und hängt die aktuellen aus seinem Puffer an. So sind auch Nachrichten sichtbar, die der Batch-Writer noch nicht gespeichert hat. Doppelte IDs filtert der Service heraus.

Beim Auswählen eines Raums ruft der Browser `GET /api/messages?roomId=<UUID>` auf. Der Server antwortet mit `200 OK` und der ganzen Raumhistorie als JSON-Liste, sortiert nach `sentAt` und bei gleichem Zeitstempel nach ID. Eine Nachricht besteht aus `id`, `roomId`, `senderId`, `senderName`, `content` und `sentAt`. In einem leeren Raum ist die Liste leer. Fehlt die Raum-ID oder ist sie falsch formatiert, kommt `400 Bad Request`. Ist die Datenbank kurz nicht erreichbar, `503 Service Unavailable`.

### Nachricht senden

Ein Klick auf "Senden" schickt `POST /api/messages` mit `Content-Type: application/json` und den vier Feldern `roomId`, `senderId`, `senderName` und `content`. Die Absender-ID entsteht beim Einstieg in einem Fenster und bleibt auch beim Raumwechsel gleich. Der Server antwortet mit `202 Accepted` und gibt `id` und `sentAt` zurück. Das bestätigt nur die Annahme, sichtbar wird die Nachricht über den Live-Stream. Fehlen Pflichtfelder oder sind sie ungültig, folgt `400 Bad Request`. Nimmt der Broker die Nachricht nicht an, `503 Service Unavailable`. Erreicht der Gateway den Chat-Service nicht, zeigt die Seite eine verständliche Meldung und lässt den Entwurf im Eingabefeld stehen.

### Live-Nachrichten empfangen

Beim Betreten eines Raums öffnet der Browser mit `EventSource` eine Verbindung zu `GET /api/stream?roomId=<UUID>`. Der Server antwortet mit `200 OK` und hält die Verbindung offen. Neue Nachrichten des Raums gehen als SSE-Ereignisse im Format `text/event-stream` raus, der Gateway reicht sie ohne Pufferung weiter. Jedes Ereignis trägt die Nachrichten-ID im Feld `id` und die Nachricht als JSON im Feld `data`. Bricht die Verbindung ab, meldet die Seite den Verlust und verbindet sich selbst neu. Bei der Wiederaufnahme schickt `EventSource` die zuletzt empfangene Ereignis-ID im Header `Last-Event-ID`, sofern schon ein Ereignis mit ID ankam. Eine falsch formatierte Raum- oder Ereignis-ID ergibt `400 Bad Request`. Kennt der Server die letzte Ereignis-ID im Raum nicht, antwortet er mit `404 Not Found`; überschreitet die Nachlieferung sein Limit, mit `409 Conflict`; kann er sie wegen eines Datenbankausfalls nicht vorbereiten, mit `503 Service Unavailable`. Ist die Verbindung endgültig zu, startet die Seite nach kurzer Wartezeit einen neuen Stream, lädt den Raumverlauf und führt ihn über die IDs mit den schon angezeigten und den neu eingetroffenen Nachrichten zusammen.

Beim Verbinden mit dem SSE-Stream kann der Server auch `503 Service Unavailable` zurückgeben, wenn der Handler für die Live-Nachrichten noch nicht bereit ist

## Bildschirme und Verhalten

### Einstieg

```text
+-----------------------------+
| Name [_______________]      |
| Raum ( ) A ( ) B            |
| [Raum betreten]             |
+-----------------------------+
```

Der erste Bildschirm fragt Namen und Raum ab. A oder B wird gewählt, dann "Raum betreten". Ein Name nur aus Leerzeichen wird abgelehnt.

### Chat

```text
+------------------------------------+
| Raum A [Raum wechseln] Verbunden   |
|                                    |
| Lea 14:05                          |
| Hallo!                             |
|                                    |
|                          Ich 14:06 |
|                         Hallo Lea! |
|                                    |
| [Nachricht schreiben] [Senden]     |
| Platz für eine Fehlermeldung       |
+------------------------------------+
```

Im Chat stehen Raumname, Verbindungsstatus und die Nachrichten mit Absender und Uhrzeit. Eigene Beiträge heben sich von fremden ab. Unten liegen Eingabefeld und "Senden". Der Raumwechsel geht ohne Neuladen.

Beim Betreten zeigt die Seite, dass der Verlauf lädt. Ist er leer, steht dort "Noch keine Nachrichten". Schlägt das Laden fehl, erscheint eine Meldung mit der Möglichkeit, es nochmals zu versuchen. Nach einem Raumwechsel gehört die Anzeige nur noch zum neuen Raum: Der Browser schliesst den alten Live-Stream und ignoriert verspätete Antworten der früheren Auswahl. Bricht die Verbindung ab, bleibt die bisherige Anzeige stehen und der Verlust wird gemeldet. Beim Wiederverbinden gleicht die Seite über die IDs ab, damit Verlauf und Live-Stream keine doppelten Einträge erzeugen. Scheitert das Senden, bleibt der Entwurf erhalten. Namen und Nachrichten werden als Text eingesetzt, damit fremde Eingaben keinen HTML-Code ausführen.

## Extras

Für diese Abgabe sind keine Extras vorgesehen.

## Abnahmekriterien

1. **S1 – Start.** Den Fork frisch klonen, `.env` aus `.env.example` anlegen und `docker compose up -d --build` ausführen. Danach erscheint die Oberfläche im aktuellen Chrome unter `http://localhost:8080`. In der Portliste steht nur 8080, veröffentlicht für den Gateway. Zum Starten reicht Docker.
2. **S2 – Verlauf.** Einen Raum mit vorhandenen Nachrichten betreten. Die älteste Nachricht steht oben, jede zeigt Absender und Uhrzeit. Ein leerer Raum zeigt den Leerzustand.
3. **S3 – Live-Chat.** Zwei Fenster mit verschiedenen Namen im selben Raum öffnen und je drei markierte Nachrichten senden. Jede kommt im anderen Fenster innert zwei Sekunden an. Beide Fenster zeigen sechs verschiedene Nachrichten je genau einmal, eigene Beiträge sind von fremden unterscheidbar. Auch die eigenen Beiträge laufen über den Live-Stream.
4. **S4 – Raumwechsel.** In einem dritten Fenster Raum B öffnen und in A einen markierten Beitrag senden. B zeigt ihn nicht. Dann im dritten Fenster ohne Neuladen nach A wechseln: Der Beitrag steht im Verlauf, und die nächste Nachricht aus A kommt live an. Der Wechsel beendet die alte Raumverbindung.
5. **S5 – Wiederverbindung.** Zwei Fenster im selben Raum öffnen, dann `docker compose restart chat-service` ausführen. Der Ausfall wird angezeigt. Sobald Senden wieder geht, im zweiten Fenster zwei markierte Nachrichten schicken. Das erste Fenster verbindet sich selbst neu und zeigt beide sowie die bisherigen Nachrichten je genau einmal. Der erneute Verlaufsabruf holt nach, was während des Ausfalls verpasst wurde.
6. **S6 – Eingaben.** Den Text `<img src=x onerror=alert(1)>` senden. Im Gegenfenster steht genau dieser Text, kein Alarm erscheint. Eine Nachricht aus 2000 Zeichen ohne Leerzeichen bricht im Chat um. Leerer Text oder nur Leerzeichen löst keine Sendeanfrage aus.
7. **S7 – Sendefehler.** `docker compose stop chat-service` ausführen und einen Beitrag absenden. Die Fehlermeldung erscheint, der Text bleibt unverändert. Mit `docker compose start chat-service` den Dienst wieder starten und den Entwurf einmal manuell absenden.
8. **S8 – Quelltext und Anleitung.** UI-Quelltext und README prüfen. Über jeder Komponente und jeder Funktion steht ein deutscher Zweckkommentar, die Namen sind verständlich, und das README erklärt Start und Testlauf. In der Git-Dateiliste fehlen `.env` und `node_modules/`.
