# Spezifikation der Chat-Oberfläche

## Technologie

Ich habe mich für HTML, CSS und JavaScript entschieden, weil die Funktionen des Browsers für unseren Chat ausreichen und ich erklären kann, wie unser Code funktioniert.
Der Browser erhält neue Nachrichten über `EventSource`, sodass sie erscheinen, ohne dass die Seite neu geladen wird.
Nginx stellt die Seite unter `http://localhost:8080` bereit und leitet API-Anfragen an den internen `chat-service` weiter, sodass der Browser für die Seite und die API denselben Ursprung verwendet und keine CORS-Freigabe braucht.

## Vertrag

Der Browser lädt die Seite mit `GET /` als HTML und die zugehörigen CSS- und JavaScript-Dateien mit `GET` vom selben Gateway. Alle drei API-Aufrufe verwenden das Präfix `/api`.

### Verlauf laden

Der bestehende SSE-Stream liefert beim ersten Eintritt nur neue Nachrichten. Deshalb braucht die Oberfläche einen eigenen Lesezugriff für den bisherigen Verlauf. Der Chat-Service liest die gespeicherten Nachrichten aus PostgreSQL und ergänzt sie um aktuelle Nachrichten aus seinem Puffer. Damit sind auch kürzlich eingetroffene Nachrichten sichtbar, die der Batch-Writer noch nicht gespeichert hat. Nachrichten mit derselben ID erscheinen nur einmal.

Wenn ein Benutzer einen Chatraum auswählt, fragt der Browser dessen Verlauf mit `GET /api/messages?roomId=<UUID>` ab.
Der Server antwortet mit `200 OK` und der vollständigen Raumhistorie als JSON-Liste. Die Nachrichten sind nach `sentAt` geordnet, bei gleichem Zeitstempel nach ID.
Jede Nachricht enthält `id`, `roomId`, `senderId`, `senderName`, `content` und `sentAt`.
Falls im Chatraum noch niemand geschrieben hat, ist die Liste leer.
Bei einer fehlenden oder ungültig formatierten Raum-ID antwortet der Server mit `400 Bad Request`.
Ist die Datenbank vorübergehend nicht erreichbar, antwortet er mit `503 Service Unavailable`.

### Nachricht senden

Wenn der Benutzer auf «Senden» klickt, sendet der Browser eine Anfrage an `POST /api/messages` mit `Content-Type: application/json` und den vier Feldern `roomId`, `senderId`, `senderName` und `content`. Jedes Fenster erzeugt beim Einstieg seine eigene Absender-ID und behält sie beim Raumwechsel.
Der Server antwortet mit `202 Accepted` und gibt die Nachrichten-ID und den vom Server gesetzten Zeitstempel als `id` und `sentAt` zurück.
Damit bestätigt er die Annahme der Nachricht. Die Nachricht selbst erscheint über den Live-Stream im Chat.
Bei ungültigen Pflichtfeldern antwortet der Chat-Service mit `400 Bad Request`. Kann er die Nachricht wegen eines Brokerfehlers nicht annehmen, antwortet er mit `503 Service Unavailable`. Auch wenn der Gateway den Chat-Service vorübergehend nicht erreicht, zeigt die Seite eine verständliche Fehlermeldung und behält den Entwurf im Eingabefeld.

### Live-Nachrichten empfangen

Wenn ein Benutzer einen Chatraum betritt, öffnet der Browser mit `EventSource` eine Verbindung über `GET /api/stream?roomId=<UUID>`.
Der Server antwortet mit `200 OK` und hält die Verbindung offen. Er sendet neue Nachrichten dieses Raums als SSE-Ereignisse im Antwortformat `text/event-stream`. Der Gateway gibt diese Ereignisse ohne Antwortpufferung weiter.
Jedes Nachrichtenereignis enthält die Nachrichten-ID im Feld `id` und die Nachricht als JSON im Feld `data`.
Bei einer Unterbrechung zeigt die Seite den Verbindungsverlust an und verbindet sich automatisch erneut.
Bei der automatischen Wiederaufnahme sendet `EventSource` die zuletzt empfangene Ereignis-ID als Header `Last-Event-ID`, sofern bereits ein Ereignis mit ID empfangen wurde.
Eine ungültig formatierte Raum- oder Ereignis-ID ergibt `400 Bad Request`. Ist die letzte Ereignis-ID im gewählten Raum unbekannt, antwortet der Server mit `404 Not Found`. Überschreitet die Nachlieferung das Serverlimit, antwortet er mit `409 Conflict`. Kann der Server die Nachlieferung wegen eines Datenbankausfalls nicht vorbereiten, antwortet er mit `503 Service Unavailable`.
Bei einer endgültig geschlossenen Verbindung startet die Seite nach einer kurzen Wartezeit einen neuen Stream. Nach dem Öffnen lädt sie den Raumverlauf und führt ihn anhand der IDs mit den bereits angezeigten und neu eingetroffenen Nachrichten zusammen.

## Bildschirme und Verhalten

### Einstieg

```text
+-----------------------------+
| Name     [_______________]  |
| Raum     ( ) A     ( ) B    |
| [Raum betreten]             |
+-----------------------------+
```

Auf dem ersten Bildschirm gibt der Benutzer seinen Namen ein, wählt Raum A oder B und klickt auf «Raum betreten». Ein Name aus Leerzeichen reicht nicht aus.

### Chat

```text
+------------------------------------+
| Raum A  [Raum wechseln]  Verbunden |
|                                    |
| Lea  14:05                         |
| Hallo!                             |
|                                    |
|                        Ich  14:06  |
|                        Hallo Lea!  |
|                                    |
| [Nachricht schreiben]    [Senden]  |
| Platz für eine Fehlermeldung       |
+------------------------------------+
```

Im Chat sieht der Benutzer den Raumnamen, den Verbindungsstatus und die Nachrichten mit Absender und Uhrzeit.
Eigene Nachrichten sind auf einen Blick von fremden zu unterscheiden.
Unten befinden sich ein Eingabefeld und die Schaltfläche «Senden».
Der Benutzer kann den Raum wechseln, ohne die Seite neu zu laden.

Beim Betreten eines Raums zeigt die Seite an, dass der Verlauf geladen wird. Bei leerem Verlauf zeigt sie «Noch keine Nachrichten». Bei einem Ladefehler zeigt sie eine Meldung und ermöglicht einen erneuten Abruf. Nach einem Raumwechsel gehört die Anzeige nur zum neu gewählten Raum. Dazu schliesst der Browser den bisherigen Live-Stream und verwirft verspätete Antworten der alten Raumauswahl.

Bei einer Unterbrechung zeigt der Chat den Verbindungsverlust an und behält die bisherige Anzeige. Beim Wiederverbinden gleicht die Seite die Nachrichten anhand ihrer IDs ab, damit Überschneidungen aus Verlauf und Live-Stream keine doppelten Einträge erzeugen. Bei einem Sendefehler bleibt der Entwurf erhalten. Namen und Nachrichten werden als Text eingefügt, damit fremde Eingaben im Browser keinen HTML-Code ausführen.

## Extras

Für diese Abgabe sind keine Extras vorgesehen.

## Abnahmekriterien

1. **S1 – Start.** Den Fork frisch klonen, `.env` aus `.env.example` erstellen und `docker compose up -d --build` ausführen. Im aktuellen Chrome erscheint die Oberfläche unter `http://localhost:8080`. Die Portliste zeigt nur die Veröffentlichung von Port 8080 für den Gateway. Für den Start des Stacks genügt Docker.
2. **S2 – Verlauf.** In einen Raum mit vorhandenen Nachrichten eintreten. Die älteste Nachricht steht oben, jede Nachricht zeigt Absender und Uhrzeit. Beim Eintritt in einen leeren Raum erscheint der Leerzustand. So kann der Benutzer das Gespräch auch nach einem späteren Einstieg nachvollziehen.
3. **S3 – Live-Chat.** Zwei Fenster mit verschiedenen Namen im selben Raum öffnen und je drei markierte Nachrichten senden. Jede erscheint im anderen Fenster innerhalb von zwei Sekunden. Beide Fenster zeigen sechs verschiedene Nachrichten genau einmal und unterscheiden eigene Beiträge sichtbar von fremden. Der gemeinsame Live-Empfang stellt auch die eigenen Beiträge dar.
4. **S4 – Raumwechsel.** In einem dritten Fenster Raum B öffnen und in A einen markierten Beitrag senden. B zeigt den Beitrag nicht. Im dritten Fenster ohne Neuladen nach A wechseln. Der Beitrag erscheint im Verlauf und die nächste Nachricht aus A kommt live an. Der Wechsel beendet die alte Raumverbindung.
5. **S5 – Wiederverbindung.** Zwei Fenster im selben Raum öffnen und `docker compose restart chat-service` ausführen. Der Ausfall wird angezeigt. Im zweiten Fenster zwei markierte Nachrichten senden, sobald es wieder möglich ist. Das erste Fenster verbindet sich selbst und zeigt beide sowie die bisherigen Nachrichten jeweils genau einmal. Der erneute Verlaufsabruf ergänzt Nachrichten, die während des Ausfalls verpasst wurden.
6. **S6 – Eingaben.** Den Text `<img src=x onerror=alert(1)>` senden. Im Gegenfenster steht der genaue Text und es erscheint kein Alarm. Eine Nachricht aus 2000 Zeichen ohne Leerzeichen bricht innerhalb des Chats um. Ein leerer Text oder ein Text aus Leerzeichen löst keine Sendeanfrage aus. Das schützt die Anzeige und hält das Layout bedienbar.
7. **S7 – Sendefehler.** `docker compose stop chat-service` ausführen und einen Beitrag absenden. Die Fehlermeldung erscheint und der Text bleibt unverändert. Den Dienst mit `docker compose start chat-service` starten und den Entwurf einmal manuell absenden. So kann der Benutzer den vorhandenen Text erneut verwenden.
8. **S8 – Quelltext und Anleitung.** Den UI-Quelltext und das README prüfen. Über jeder Komponente und Funktion steht ein deutscher Zweckkommentar. Die Namen sind verständlich, und das README erklärt Start und Testlauf. Die Git-Dateiliste enthält weder `.env` noch `node_modules/`. So sind Quelltext und Start aus einem frischen Klon nachvollziehbar.
