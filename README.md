# M321 — Chat-App

Lernprojekt zum Modul **M321 Verteilte Systeme programmieren**, Klasse IT3c.
Die Chat-App speichert Beiträge dauerhaft und liefert sie live in den jeweils
gewählten Raum. Im Browser stehen zwei feste Räume mit Verlauf zur Verfügung.

## Stand

| Baustein | Technologie | Aufgabe | Stand |
|---|---|---|---|
| web-ui | HTML, CSS, JavaScript | Einstieg, Verlauf, Senden und Live-Chat | Bestandteil von Bewertung 3 |
| gateway | Nginx | Startseite und Weiterleitung von `/api/` | Einziger Host-Port ist 8080 |
| chat-service | Java 21, Spring Boot 3 | POST, Raumverlauf, SSE und Wiederaufnahme | Liefert die Browser-API |
| rabbitmq | RabbitMQ 3.13 | Dauerhafte Persistenz-Queue und eigene Live-Kopie je Chat-Instanz | in Compose eingebunden |
| batch-writer | Java 21, Spring Boot 3 | Einziger SQL-Schreiber, ACK nach COMMIT | Bestandteil von Bewertung 1 |
| postgres | PostgreSQL 16 | Dauerhafter Verlauf; Chat-Service liest, Writer schreibt | Schema und Datenvolume vorhanden |

Der Anzeigename wird beim Einstieg eingegeben. Die Oberfläche verwendet
feste Räume und eine eigene Absender-ID pro Seite.

## Start im Browser

Für die Web-App genügen **Docker mit Compose v2** und ein aktueller **Chrome**.
Aus einem frischen Klon den Stack starten.

```bash
git clone https://github.com/Igor4g/it3c-m321.git
cd it3c-m321
cp .env.example .env
docker compose up -d --build
docker compose ps
```

In PowerShell lautet der Kopierbefehl `Copy-Item .env.example .env`.
Die Beispielwerte reichen für den lokalen Schulstack. Zugangsdaten gehören
in die ignorierte `.env`. Der Gateway ist unter [localhost:8080](http://localhost:8080)
erreichbar. Die übrigen Dienste sind über das Docker-Netz `chat-net` verbunden.

## Bedienung und Abnahme im Browser

1. **S1** · Nach dem Start `http://localhost:8080` öffnen. In `docker compose ps`
   erscheint nur beim Gateway eine Port-Zuordnung, `127.0.0.1:8080->8080/tcp`.
2. **S2** · Im ersten Fenster «Anna» eingeben und Raum A betreten. Zur Vorbereitung
   eine Nachricht senden und warten, bis sie in der Anzeige erscheint. Raum A in
   einem zweiten Fenster als «Lea» öffnen. Der Verlauf zeigt die älteste Nachricht
   zuoberst, jeweils mit Absender und Uhrzeit.
3. **S3** · In beiden Fenstern je drei markierte Nachrichten senden. Jede
   erscheint im Gegenfenster innerhalb von zwei Sekunden und in jedem Fenster
   genau einmal. Eigene Beiträge stehen rechts und tragen den Zusatz «du».
4. **S4** · Ein drittes Fenster in Raum B öffnen. Einen Beitrag in A senden.
   In B bleibt er unsichtbar. Mit «Raum wechseln» aus dem dritten Fenster nach A
   gehen. Der gespeicherte Verlauf und der nächste Live-Beitrag erscheinen.
5. **S5** · Mit beiden Fenstern in A `docker compose restart chat-service`
   ausführen. Der Verbindungsverlust ist sichtbar. Sobald das zweite Fenster
   wieder verbunden ist, zwei markierte Beiträge schicken. Das erste Fenster
   zeigt nach der automatischen Wiederverbindung beide jeweils einmal.
6. **S6** · Den HTML-Testtext aus der [Spezifikation](docs/spec-chat-oberflaeche.md)
   senden und als Text im zweiten Fenster prüfen. Es öffnet sich kein Dialog.
   Einen Text aus 2000 Zeichen ohne Leerzeichen senden und den Zeilenumbruch
   im schmalen Fenster prüfen. Bei einer leeren Eingabe ist «Senden» gesperrt.
7. **S7** · `docker compose stop chat-service` ausführen. Beim Senden erscheint
   eine Fehlermeldung und der Text bleibt im Eingabefeld.
   Mit `docker compose start chat-service` wieder starten und den vorhandenen
   Entwurf erneut senden.
8. **S8** · `web-ui/`, dieses README und die Liste der versionierten Dateien
   prüfen. Kommentare und Dokumentation sind deutsch, Codebezeichner englisch.
   Lokale Zugangsdaten und installierte Node-Pakete bleiben ausserhalb von Git.

## Automatische Tests

Nach dem Start prüft ein Befehl alle Browserfälle. Der Testdienst nutzt das
interne Docker-Netz und sendet eigene Testbeiträge in die Schulräume. Für die
manuelle Abnahme empfiehlt sich ein frischer Stack. Auf dem Host genügt Docker.

```bash
docker compose run --rm --build ui-tests
```

Die Chromium-Tests prüfen unter anderem die Textdarstellung (S6),
Wiederverbindung ohne Duplikate (S5), Live-Zustellung, Raumwechsel und
Sendefehler. Der [Umsetzungsplan](docs/plan-chat-oberflaeche.md) dokumentiert
zusätzlich die Prüfungen mit echten Dienstunterbrüchen.

Für die Backend-Tests sind zusätzlich Java 21 und Maven 3.9 nötig.
`mvn clean test` prüft beide Java-Module mit Docker-Testcontainern. Die Tests
umfassen Writer, Live-Verteilung, Verlauf, Wiederaufnahme und Java-Code-Stil.

Die zusätzliche Compose-Abnahme läuft unter Windows aus einem frischen Stack mit
anfangs einer Chat-Instanz. Nach dem Maven-Gesamtlauf:

```powershell
powershell -NoProfile -File chat-service/src/test/acceptance/verify-live.ps1 -Scenario All
```

`All` führt S2–S8 ohne Datenreset dazwischen aus. Das Skript stoppt und pausiert
Dienste; es ist für einen eigenen Prüfstack gedacht. Es löscht keine Datenvolumes.
[Anleitung und Messverfahren](chat-service/src/test/acceptance/README.md) beschreiben
Voraussetzungen, einzelne Szenarien und die ignorierten Ergebnisdateien.

## Nachrichtenweg

Der Browser lädt die Dateien unter `localhost:8080` vom Nginx-Gateway. Dieser
leitet `/api/messages` und `/api/stream` an den internen Chat-Service weiter.
Da Seite und API denselben Ursprung verwenden, braucht der Browser keine
CORS-Freigabe. Für SSE leitet Nginx Ereignisse ohne Antwortpufferung weiter.
Der Browser öffnet den Stream vor dem Abruf der Raumhistorie. Nach einer
Wiederverbindung gleicht er die Historie anhand der Nachrichten-IDs erneut ab.

`GET /messages?roomId=<UUID>` liefert den vollständigen Raumverlauf aus
PostgreSQL, ergänzt um frische Nachrichten aus dem RAM-Puffer.
Mit der Zahl der Nachrichten wachsen Antwort und Speicherbedarf im Browser.
Die Oberfläche lädt den Raumverlauf für die Schulumgebung in einer Antwort.

`POST /messages` nimmt JSON mit `roomId` (UUID), `senderId`, `senderName` und
`content` entgegen. Der Server ergänzt `id` und `sentAt`. HTTP 202 mit diesen beiden
Werten bedeutet Annahme, noch keine bestätigte Speicherung oder Client-Anzeige.

Der Publisher sendet zuerst an `chat.persist`, danach an den Fanout-Exchange
`chat.delivery`. Die beiden Veröffentlichungen sind keine atomare Transaktion.
Der Writer speichert unabhängig von der Live-Zustellung. Standardwerte:
100 Nachrichten pro Batch, 200 ms Sammelzeit, 1000 ms Pause nach einem technischen
DB-Fehler. Technische Wiederholungen sind nicht zahlenmässig begrenzt.

Jede Chat-Instanz besitzt eine eigene temporäre Queue am Fanout: maximal 999
wartende plus eine unbestätigte Nachricht, ein Consumer und `prefetch=1`.
Bei Überlauf verwirft RabbitMQ alte Live-Kopien (`drop-head`). `chat.persist`
und `chat.dlq` sind davon nicht betroffen. Nach Verbindungsende wird die temporäre
Queue entfernt. Der Consumer bestätigt nach lokaler Übernahme, nicht nach Anzeige
beim Client.

`GET /stream?roomId=<UUID>` öffnet `text/event-stream`. Ein Ereignis enthält die
Nachrichten-UUID als SSE-`id` und vollständiges JSON mit `id`, `roomId`,
`senderId`, `senderName`, `content`, `sentAt` als `data`. Nur Clients desselben
Raums erhalten es. Anfangskommentar und Heartbeats alle 15 Sekunden enthalten
keine Chat-ID oder Chat-Daten.

Ohne `Last-Event-ID` beginnt die Verbindung live ohne automatische alte Historie.
Mit Header liefert der Dienst Nachrichten nach dieser ID nach und wechselt
anschliessend über denselben Ausgabeweg zu Live. PostgreSQL und jüngste RAM-Daten
werden anhand der ID zusammengeführt; der Cursor selbst wird nicht erneut gesendet.
Der jüngste Puffer schliesst die Verzögerung des Writers. Während des DB-Ladens
werden neue Ereignisse bereits für die Verbindung gesammelt.

Die vorbereitete Historie wird nach `sentAt`, bei Gleichstand nach kanonischer UUID
sortiert. Während des Ladens neu eingetroffene Ereignisse folgen danach in
Empfangsreihenfolge; sie werden nicht vor die Historie sortiert.
Live bleibt pro Verbindung FIFO; innerhalb einer Instanz werden Annahme und
Publikation geordnet. Eine globale Reihenfolge konkurrierender Instanzen oder
unbegrenztes Exactly-once wird nicht versprochen.

Technische Präzisierung der Nachprüfung: `id` und `roomId` sind UUIDs;
`senderId`, `senderName` und `content` sind Zeichenfolgen. `sentAt` ist ein
ISO-8601-UTC-Zeitpunkt, vom Server mit Mikrosekundenpräzision vergeben.
Für den Stream werden kanonische UUIDs mit 36 Zeichen geprüft; Gross- und
Kleinschreibung ist zulässig. `Last-Event-ID` enthält genau die Cursor-UUID.

## Grenzen und Fehler

`LIVE_HISTORY_SIZE`, `LIVE_CLIENT_BUFFER_SIZE` und `LIVE_REPLAY_LIMIT` sind jeweils
standardmässig 10'000 Nachrichten. Sie begrenzen unterschiedliche Anwendungspuffer;
die RabbitMQ-Grenze bleibt unabhängig davon 999 plus eins.
Je wiederaufgenommener Verbindung bleiben zusätzlich höchstens `LIVE_HISTORY_SIZE`
bekannte alte IDs einschliesslich Cursor erhalten. Diese Ausschlüsse bleiben beim
Verschieben des rollenden Live-Duplikatfensters bestehen. Es sind begrenzte
ID-Metadaten, keine weiteren 10'000 Nachrichtenkopien. Unbekannte, beliebig alte
Broker-Duplikate ausserhalb dieses Fensters werden nicht allgemein erkannt.
Eine im RAM tatsächlich nach dem Cursor empfangene Nachricht bleibt jedoch ein
Nachfolger, auch wenn SQL sie nach Zeit/UUID davor einordnet. Diese bekannte
Empfangsposition hat Vorrang beim Aufbau der Ausschlussmenge.
Eine langsame Verbindung hat ihren eigenen Ausgabe-Worker und Puffer. Bei Überlauf
wird diese Verbindung beendet, ohne andere Clients aufzuhalten.

- HTTP 400: fehlender/ungültiger Raum oder ungültige `Last-Event-ID`.
- HTTP 404: Cursor nach erfolgreicher DB-Abfrage unbekannt oder in anderem Raum.
- HTTP 409: Nachlieferung oder Vorbereitung überschreitet die konfigurierte Grenze.
- HTTP 503: DB bei Wiederaufnahme nicht erreichbar oder Live-Consumer nicht bereit.

Reine Live-Verbindungen und POSTs benötigen keine DB. Wiederaufnahme mit Header
braucht eine erfolgreiche DB-Abfrage, auch wenn RAM-Daten vorhanden sind.
Nach Beginn des SSE-Streams kann kein neuer HTTP-Fehlerstatus folgen:
bei Ausgabe- oder Pufferfehler wird die betroffene Verbindung geschlossen.
Fehlende Nachrichten ausserhalb aller verfügbaren Quellen sind nicht allgemein
rekonstruierbar. Genauer Vertrag und Begründungen stehen in der Spezifikation.

## Manuelle Nutzung aus PowerShell

```powershell
$body = '{"roomId":"22222222-2222-4222-8222-222222222222","senderId":"anna","senderName":"Anna Muster","content":"Hallo"}'
$body | docker run --rm -i --network chat-net curlimages/curl:8.10.1 --silent --show-error --fail-with-body -H 'Content-Type: application/json' --data-binary '@-' http://chat-service:8080/messages
docker run --rm --network chat-net curlimages/curl:8.10.1 --no-buffer --fail 'http://chat-service:8080/stream?roomId=22222222-2222-4222-8222-222222222222'
```

Stream zuerst in einem zweiten Terminal öffnen, dann senden.
Zum Wiederaufnehmen zusätzlich `-H 'Last-Event-ID: <zuletzt empfangene UUID>'`
an curl übergeben. Bei mehreren Instanzen spricht eine Prüfung jede Instanz
gezielt über ihre aktuelle Container-Adresse an.

## Aufbau

Im `chat-service/src/main/java/ch/benedict/m321/chatservice/`:

- `controller`: POST-, Verlaufs- und SSE-Vertrag, Parameterprüfung.
- `messaging/LiveMessageConsumer`: eine Live-Kopie aus RabbitMQ entgegennehmen.
- `service/MessageService`, `MessageTimestamp`, `MessagePublisher`: Identität,
  monotone Mikrosekunden-Zeit je Instanz und geordnete Veröffentlichung.
- `service/StreamService`, `StreamSession`: Räume, Verbindungen, begrenzte Ausgabe.
- `service/RoomHistoryService`, `ReplayService`, `RecentMessageBuffer`: Historie und Live-Übergabe.
- `repository/MessageHistoryRepository`: ausschliesslich parametrisierte SQL-Leseabfragen.
- `config`: Queue-, Listener-, Publisher- und Pufferkonfiguration.

Der Writer-Weg ist `MessageConsumer` → `MessageReader` → `BatchWriteService` →
`MessageRepository` → PostgreSQL, danach ACK. Controller und Dienste reichen hier
aus; zusätzliche Router oder leere Interfaces würden keine weitere Aufgabe erfüllen.

## Betrieb und Dokumente

`docker compose down` erhält die Datenvolumes; `docker compose up -d` startet erneut.
Kein `down -v` für normale Neustarts oder Abnahmeszenarien verwenden.
Das Writer-Schema wird beim ersten PostgreSQL-Start mit leerem Datenvolume
initialisiert. Eine geänderte `.env` initialisiert vorhandene Daten nicht neu.
Der Chat-Service führt keine Schema-Initialisierung oder SQL-Schreibzugriffe aus.

- [Spezifikation](docs/spec-chat-oberflaeche.md) und [Umsetzungsplan](docs/plan-chat-oberflaeche.md) für Bewertung 3.
- [Spezifikation Bewertung 2](docs/spec-live-zustellung.md): eigene Darstellung des Lernenden und S1–S8.
- [Umsetzungsplan Bewertung 2](docs/plan-live-zustellung.md): vor Code gepushter Plan, KI-Aufträge und Prüfnotizen.
- [Abnahme Bewertung 2](docs/abnahme-live-zustellung.md): geprüfter Commit, Befehle, Messwerte und Grenzen.
- [Nachprüfung Bewertung 2](docs/nachpruefung-live-zustellung.md): Korrekturen nach unabhängiger Prüfung und neue Ergebnisse.
- [Spezifikation Bewertung 1](docs/spec-batch-writer.md), [Plan](docs/plan-batch-writer.md), [Abnahme](docs/abnahme-batch-writer.md): abgeschlossene Persistenzaufgabe.
- [CLAUDE.md](CLAUDE.md): Regeln für lesbaren Code, deutsche Kommentare und Dokumentation.
- [PLANUNG.md](PLANUNG.md), [grafischer Entwurf](docs/design/2026-08-28-chat-app-planung.html),
  [Vorlagenplan](docs/plan-chat-service.md), [Flipchart](docs/flipchart-chat-app.png): historische Gesamtplanung;
  die Bewertungsspezifikationen bestimmen den tatsächlichen Umfang.

## Abgabe Bewertung 3

Der geprüfte Stand gehört auf `main` im bisherigen Fork. Abgabetermin ist
**18.12.2026, 23:59 Uhr Schweizer Zeit**. Den Tag `bewertung-3` auf diesem
Stand erstellen und veröffentlichen. Das Code-Review mit grill-me bezieht sich
auf den getaggten Commit.

```bash
git push origin main
git tag bewertung-3
git push origin bewertung-3
```
