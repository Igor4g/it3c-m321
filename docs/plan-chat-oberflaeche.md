# Umsetzungsplan zur Chat-Oberfläche

**Zur Umsetzung freigegeben · 17.12.2026 · Ausgangspunkt `0a17b1b`**

Grundlage ist der Auftrag «Chat-Oberfläche» vom 11.12.2026, Abschnitte 01 bis 05.
Der Plan entstand mit KI-Unterstützung. Die zitierten Aufträge gelten für
die Umsetzung. Die Prüfnotizen werden nach dem jeweiligen Test ergänzt.

## Vor dem ersten Schritt

1. Der Lernende schreibt `docs/spec-chat-oberflaeche.md` mit eigenen Skizzen.
   Die KI liest gegen. Technik, Umfang des Verlaufs, Verhalten und Extras mit
   dem Plan abgleichen und die Aufträge im endgültigen Wortlaut festlegen.
2. Spezifikation und Plan freigeben, auf `main` im bisherigen Fork committen
   und nach Zustimmung pushen. Den Plan-Commit auf GitHub überprüfen und seine
   Kennung in der ersten Prüfnotiz festhalten. Erst dann mit Schritt 1 beginnen.
3. Für jeden Schritt den zitierten Auftrag verwenden. Der Lernende liest die
   Änderungen und prüft sichtbares Verhalten im Browser. Vor dem Commit
   beantwortet er zwei bis drei Fragen zum Schritt. Unter «Geprüft und korrigiert»
   stehen die tatsächlichen Ergebnisse, Antwortstichworte und Korrekturen.
4. Pro Schritt ein deutscher Commit einschliesslich Prüfnotiz. KI-Beiträge wie
   bisher mit `Co-Authored-By: Codex <codex@localhost>` kennzeichnen.
   Bei einer Umplanung den bisherigen Text erhalten und vor der Umsetzung
   einen eigenen Eintrag mit Änderungsgrund, neuem Auftrag und Test committen.

## 1. Gateway und Startseite · S1

**Ziel und Reihenfolge.** Alle weiteren Browserprüfungen brauchen denselben
Zugang wie die spätere Abnahme. Eine statische Startseite genügt für diesen Schritt.

**Auftrag an die KI**

> Liefere die Startseite aus web-ui/ mit Nginx in gateway/ aus. Ergänze Docker
> Compose um gateway als einzigen Dienst mit veröffentlichtem Port 8080 auf
> localhost. Leite /api/messages und /api/stream mit ihren Parametern an
> chat-service:8080 ohne das Präfix /api weiter. Erhalte Last-Event-ID,
> deaktiviere die Antwortpufferung für SSE und setze den Lese-Timeout über das
> Heartbeat-Intervall von 15 Sekunden. Die Startseite muss auch bei gestopptem
> chat-service erreichbar bleiben. Der Gateway soll nach einem Neustart oder
> einer Neuerstellung des Chat-Service wieder Anfragen weiterleiten.
> Aktualisiere die Startprüfung für den Gateway.

**Test.** Mit `.env.example` als Vorlage und `docker compose up -d --build`
starten. In Compose und an den laufenden Containern genau fünf reguläre Dienste
und nur den Gateway-Port 8080 prüfen. Die bisherige Prüfung in
`chat-service/src/test/acceptance/verify-live.ps1` erwartet vier Dienste ohne
Host-Port. Die neue Prüfung muss jeden zusätzlichen Port weiterhin ablehnen.
In Chrome die Seite öffnen, einen Stream über das Gateway offen halten und nach
mindestens einem Heartbeat per POST senden. Dieselbe ID muss in der 202-Antwort
und innerhalb von zwei Sekunden im Stream stehen. Nach einem Neustart und
nach einer Neuerstellung des Chat-Service nochmals prüfen.

**Geprüft und korrigiert**

- Plan vor der Umsetzung veröffentlicht. `origin/main` zeigte auf `a05b854`.
- Im isolierten Compose-Projekt liefen fünf Dienste. Die Startprüfung ergab
  genau eine Portfreigabe, `127.0.0.1:8080` am Gateway. Chrome zeigte die Startseite.
- POST ergab 202 und der Stream lieferte dieselbe ID nach einem Heartbeat in
  282 ms. Die Nachlieferung mit `Last-Event-ID` war erfolgreich.
- Der erste API-Test zeigte einen HTTP-400-Fehler durch den Unterstrich im
  internen Nginx-Namen. Nach der Korrektur blieb die Startseite bei gestopptem
  Chat-Service erreichbar. Die Live-Prüfung bestand nach dem Start (165 ms)
  und nach der Neuerstellung des Chat-Service (159 ms).
- Aus dem bisherigen Spezifikationsentwurf des Lernenden: Der Browser nutzt
  `localhost:8080`; Nginx leitet API-Anfragen an den internen `chat-service` weiter.
- Der Lernende erklärte, dass `proxy_buffering off` die Antwortpufferung
  abschaltet und Nginx neue SSE-Ereignisse sofort an den Browser weiterleitet.
  Präzisiert wurde der Begriff Pufferung. Eine eigene Browserprüfung des
  Lernenden wurde noch nicht bestätigt.

## 2. Verlauf eines Raums · S2, S4

**Ziel und Reihenfolge.** Beim ersten Besuch kennt der Browser keine letzte ID.
Der bisherige Stream liefert dann nur neue Nachrichten. Vor der Arbeit an der
Ansicht prüfen wir den benötigten Lesepfad unabhängig vom Browser.

**Auftrag an die KI**

> Ergänze im chat-service GET /messages mit roomId für den vollständigen
> Raumverlauf der Schulumgebung. Verwende MessageHistoryRepository und einen
> Snapshot des RecentMessageBuffer vor der SQL-Abfrage. Filtere beide Quellen
> nach Raum, führe gleiche Nachrichten-IDs zusammen und sortiere nach sentAt und
> bei Gleichstand nach ID. Verwende das bestehende ChatMessage-Format.
> Ergänze Integrationstests und erhalte die bestehenden POST- und SSE-Verträge.

**Test.** Über `GET /api/messages?roomId=…` einen leeren Raum (200 und leere
Liste), zwei Räume, gleiche Zeitstempel, gleiche Texte mit verschiedenen IDs,
eine reine RAM-Nachricht und eine Überschneidung von RAM und SQL prüfen.
Fehlende oder ungültige Raum-ID ergibt 400, ausgefallene Datenbank 503.
Bestehende Replay-Tests ausführen. Den Speicheraufwand des vollständigen
Verlaufs für grosse Räume in der Dokumentation einordnen.

**Geprüft und korrigiert**

- Drei HTTP-Integrationstests für den Raumverlauf bestanden. Geprüft wurden
  der leere Raum, die Raumtrennung, die stabile Reihenfolge, die Zusammenführung
  von SQL und RAM, die Parameterprüfung und der DB-Ausfall.
- Über den Gateway erschienen zwei Nachrichten in der erwarteten Reihenfolge.
  Eine ungültige Raum-ID ergab 400. Bei gestoppter Testdatenbank ergab der
  Verlaufsabruf 503. Die Datenbank wurde anschliessend wieder gestartet.
- Die zwölf bisherigen Replay-Tests bestanden. Der Stiltest beanstandete einen
  verschachtelten Aufruf in der neuen Methode. Nach der Korrektur bestanden
  die beiden Stiltests und die drei Verlaufstests zusammen.
- Der Lernende erklärte, dass Datenbank und RAM zusammengeführt und gleiche
  IDs aussortiert werden. Die Kopie des RAM-Puffers bewahrt Nachrichten für
  den aktuellen Verlaufsabruf, falls sie während der SQL-Abfrage aus dem Puffer
  verschwinden und für diese Abfrage noch nicht in der Datenbank sichtbar sind.

## 3. Einstieg und sichere Anzeige · S2, S6

**Ziel und Reihenfolge.** Die erste Ansicht lässt sich mit bekannten Daten
prüfen, bevor asynchrone Live-Ereignisse hinzukommen.

**Auftrag an die KI**

> Baue mit HTML, CSS und JavaScript die Namenseingabe, zwei feste Räume und
> die Verlaufsansicht nach den Skizzen. Erzeuge pro Fenster eine Absender-ID,
> die beim Raumwechsel erhalten bleibt. Zeige Absender und Uhrzeit sowie
> eigene und fremde Beiträge klar unterscheidbar an. Setze Namen und
> Nachrichten als Text ein. Berücksichtige leere Räume, Ladefehler und
> schmale Fenster. Richte Playwright als separaten Docker-Testdienst ein
> und teste die Darstellung fremder Inhalte.

**Test.** Zwei schmale Fenster mit gleichem Namen und verschiedenen IDs öffnen.
Reihenfolge, Zuordnung und Zeiten kontrollieren. Einen fremden Beitrag mit
`<img src=x onerror=alert(1)>` über den echten Nachrichtenweg anzeigen.
Der Browser-Test prüft den genauen Text, das Fehlen eines Bildknotens im Beitrag
und das Ausbleiben eines Dialogs. Auch einen Namen mit HTML-Zeichen und einen
Text aus 2000 Zeichen ohne Leerzeichen prüfen. Kein horizontales Überlaufen.

**Geprüft und korrigiert**

- Drei Chromium-Tests in einem Compose-Lauf bestanden. Der Browser zeigte
  fremden Text mit HTML-Zeichen und den Absendernamen unverändert als Text.
  Ein Beitrag mit 2000 Zeichen brach in einem 380 Pixel breiten Fenster um.
  Reihenfolge und Zeitangabe wurden im Browser geprüft.
- Zwei Fenster mit gleichem Namen ordneten denselben Beitrag je nach
  Absender-ID als eigenen oder fremden Beitrag ein. Ein dritter Test prüfte
  den Ladefehler, den erneuten Abruf und die Anzeige eines leeren Raums.
- Ohne Testprofil listet Compose weiterhin fünf Dienste. Der Playwright-Dienst
  wird nur für den Testlauf gestartet und veröffentlicht keinen Port.
- Der Lernende erklärte, dass `textContent` Namen und Nachrichten als Text
  anzeigt. Er erklärte auch, dass die Absender-ID des Fensters eigene Beiträge
  selbst bei gleichen Namen erkennbar macht. Eine eigene Browserprüfung wurde
  noch nicht bestätigt.

## 4. Live-Empfang und Raumwechsel · S3, S4

**Ziel und Reihenfolge.** Ein gemeinsamer Empfangsweg für eigene und fremde
Nachrichten verhindert, dass der spätere Sendevorgang eine zweite Anzeige erzeugt.

**Auftrag an die KI**

> Öffne beim Betreten eines Raums einen EventSource-Stream. Starte den
> Verlaufsabruf beim open-Ereignis der Verbindung. Führe Verlauf und
> zwischenzeitlich empfangene Nachrichten über ihre IDs zusammen.
> Schliesse beim Raumwechsel den alten Stream, brich alte Abrufe ab und
> ignoriere verspätete Ergebnisse früherer Verbindungen. Ergänze Browsertests.

**Test.** Eine Verlaufsantwort gezielt verzögern, währenddessen zwei Beiträge
einspeisen und eine ID in beiden Quellen liefern. Beide Beiträge erscheinen genau
einmal. A–B–A schnell wechseln und die erste A-Antwort zuletzt freigeben.
Nur die aktuelle Verbindung darf die Ansicht ändern. In B keine Beiträge aus A
anzeigen. Nach dem Wechsel nach A Verlauf und nächste Live-Nachricht prüfen.

**Geprüft und korrigiert**

- Fünf Chromium-Tests in einem Compose-Lauf bestanden. Während der
  verzögerten Verlaufsantwort trafen beide Nachrichten live ein und
  erschienen nach dem Abgleich jeweils nur einmal.
- Im Wechsel A–B–A blieb eine Nachricht aus A in B unsichtbar. Nach der
  Rückkehr zeigte A den Verlauf und das nächste Ereignis. Eine verspätete
  Antwort der ersten Raumauswahl änderte die aktuelle Anzeige nicht.
- Der Lernende erklärte, dass der Live-Stream schon während des Verlaufsabrufs
  Nachrichten empfängt und die ID doppelte Einträge verhindert. Beim Raumwechsel
  werden alter Stream und alter Abruf beendet. Die eigene Browserprüfung wurde
  noch nicht bestätigt.

## 5. Senden und Entwurf · S3, S6, S7

**Ziel und Reihenfolge.** Jetzt können zwei Fenster den ganzen Weg vom Absenden
bis zur Anzeige prüfen. Die Rückmeldung zum POST hat eine eigene Aufgabe.

**Auftrag an die KI**

> Sende über POST /api/messages. Verhindere leere Beiträge und mehrfache
> Auslösung während derselben Anfrage. Verwende HTTP 202 als Bestätigung
> der Annahme. Zeige den Beitrag über den Empfangsweg aus Schritt 4 an.
> Erhalte bei Fehlern den Entwurf, zeige eine deutsche Meldung und ermögliche
> manuelles erneutes Senden. Schütze neue Eingaben und den Entwurf eines
> anderen Raums vor verspäteten Antworten. Ergänze Browsertests.

**Test.** Zwei Namen im selben Raum senden je drei markierte Nachrichten.
Beide Fenster zeigen alle sechs IDs genau einmal, beim Gegenüber spätestens
nach zwei Sekunden. Leere Eingaben und reine Leerzeichen lösen keinen POST aus.
Bei `docker compose stop chat-service` muss ein Sendeversuch möglich sein.
Fehlermeldung und unveränderten Text prüfen. Nach `docker compose start chat-service`
denselben Entwurf einmal senden. Auch eine langsame POST-Antwort prüfen.

**Geprüft und korrigiert**

- Acht Chromium-Tests in einem Compose-Lauf bestanden. Zwei Browserfenster
  sendeten je drei Nachrichten. Jeder Beitrag war auf der Gegenseite innerhalb
  von zwei Sekunden sichtbar und erschien je Fenster einmal.
- Leere Eingaben blieben gesperrt. Bei simuliertem HTTP 502 blieb der Entwurf
  erhalten und konnte erneut gesendet werden. Eine verspätete POST-Antwort
  liess einen inzwischen neu eingegebenen Entwurf stehen.
- Die Prüfung eines leeren Raums wurde von parallel eintreffenden Beiträgen
  getrennt. Danach bestand der gesamte Browser-Testlauf.
- S7 zusätzlich im Browser am isolierten Stack geprüft. Bei gestopptem
  Chat-Service erschien die Fehlermeldung, der Entwurf blieb unverändert und
  wurde nach dem Start mit HTTP 202 angenommen. Der Gateway wartet höchstens
  drei Sekunden auf den Verbindungsaufbau zum Chat-Service.
- Der Lernende erklärte, dass HTTP 202 die Annahme bestätigt und die Nachricht
  über SSE einmal angezeigt wird. Bei einem Fehler bleibt der Entwurf erhalten.
  Der Benutzer kann erneut auf «Senden» klicken.

## 6. Wiederverbindung · S5

**Ziel und Reihenfolge.** Erst mit zwei schreibenden Fenstern lässt sich der
Ausfall unter denselben Bedingungen wie bei der Abnahme prüfen.

**Auftrag an die KI**

> Zeige Verbindungsverlust und Rückkehr sichtbar an. Lass EventSource bei
> CONNECTING selbst wiederverbinden. Ersetze eine endgültig geschlossene
> Verbindung mit Wartezeit und höchstens einem aktiven Wiederholungsversuch.
> Gleiche nach jedem open den Verlauf mit den sichtbaren und den eintreffenden
> Nachrichten ab. Erhalte den bisherigen Verlauf bei Ladefehlern und ermögliche
> einen erneuten Abgleich. Beende alte Versuche beim Raumwechsel. Teste die
> Wiederverbindung ohne Duplikate im Browser.

**Test.** Automatisiert den Stream nach einer bekannten ID unterbrechen.
Eine verpasste Nachricht in Verlauf und erneutem Stream liefern. Im Browser
die bisherige, die verpasste und die nächste Live-Nachricht jeweils genau
einmal prüfen. Ohne vorherige Event-ID wiederholen. Auch eine fehlerhafte
Proxy-Antwort und Raumwechsel während der Wartezeit prüfen. Zusätzlich
`docker compose restart chat-service` ausführen und im zweiten Fenster so früh
wie möglich zwei Nachrichten senden. Statuswechsel, Vollständigkeit und
automatische Rückkehr ohne Neuladen in beiden Fenstern kontrollieren.

**Geprüft und korrigiert**

- Elf Chromium-Tests in einem Compose-Lauf bestanden. Nach einer
  Unterbrechung ergänzten sich Verlauf und Live-Ereignisse ohne Duplikate.
  Auch die Wiederverbindung nach HTTP 502 ohne bisherige Ereignis-ID sowie
  der Raumwechsel während der Wartezeit bestanden.
- Beim echten Compose-Neustart des isolierten Chat-Service zeigten zwei
  Fenster den Verbindungsverlust. Nach der Rückkehr wurden zwei Nachrichten
  aus dem zweiten Fenster gesendet. Im ersten Fenster erschienen beide und
  die vorherige Nachricht jeweils genau einmal.
- Der Lernende erklärte, dass der native Wiederverbindungsversuch abgewartet
  wird. Ist `EventSource` endgültig geschlossen, öffnet die Seite nach einer
  Sekunde einen neuen Stream. Nach dem Öffnen lädt sie den Verlauf erneut und
  zeigt gleiche Nachrichten-IDs nur einmal an.

## 7. Testlauf und README · S1–S8

**Ziel und Reihenfolge.** Alle Funktionen sind jetzt über den regulären
Einstieg prüfbar. Die Anleitung wird die Grundlage für den frischen Klon.

**Auftrag an die KI**

> Ergänze die fehlenden Browserprüfungen und fasse alle UI-Tests in einem
> Docker-Befehl zusammen. Aktualisiere im README die Tabelle Stand, Start,
> Bedienung, Testbefehl und manuelle Prüfung mit drei Fenstern. Prüfe
> .env.example, Git-Ausschlüsse und die Lesbarkeit nach CLAUDE.md.

**Test.** Nach dem normalen Start soll `docker compose run --rm --build ui-tests`
alle Browser-Tests einschliesslich S5 und S6 zusammen ausführen. Der Testdienst
läuft nur auf Anforderung und erreicht den Gateway intern. Zusätzlich
`mvn clean test` und die betroffenen Live-Prüfungen in einer isolierten
Umgebung ausführen. Deutsche Zweckkommentare über jeder Komponente und
Funktion, sprechende englische Namen und einfache Aufrufe kontrollieren.
Mit `git ls-files` prüfen, dass weder Zugangsdaten noch lokale Testdaten,
`node_modules`, `.grill/` oder `tempContext/` versioniert sind. Die Texte der
Abgabe auf Deutsch und die Codebezeichner und Logmeldungen auf Englisch prüfen.

**Geprüft und korrigiert**

- Der im README genannte Compose-Befehl führte alle elf Browser-Tests
  einschliesslich S5 und S6 erfolgreich in einem Lauf aus.
- Die Startanleitung, manuelle Prüfung S1–S8 und Tabelle «Stand» wurden
  aktualisiert. Die Ausschlüsse für lokale Unterlagen, Protokolle, `.env`
  und `node_modules` geprüft.
- Die bisherige Compose-Abnahme der Live-Zustellung bestand S2–S8 im
  getrennten Prüfnetz. Bei gestoppter DB kamen 100 Nachrichten live in
  1,619 Sekunden an. Nach dem Start waren genau diese 100 IDs gespeichert.
  Der Pausentest stellte 5000 Nachrichten zu und mass höchstens 1000
  wartende und unbestätigte Nachrichten an der pausierten Instanz.
- Der Lernende erklärte, dass die Browser-Tests in einem eigenen Container
  laufen und den Gateway über das interne Netz erreichen. Vor dem Testlauf
  werden Verlaufsabruf und Live-Stream auf Bereitschaft geprüft.

## 8. Abnahme aus einem frischen Klon · S1–S8

**Ziel und Reihenfolge.** Ein leerer Arbeitsordner deckt Abhängigkeiten von
lokalen Dateien auf und prüft die Anleitung aus Sicht des Dozenten.

**Auftrag an die KI**

> Prüfe den freigegebenen Stand aus einem frischen Klon anhand des README.
> Gehe mit mir S1 bis S8 im aktuellen Chrome durch. Halte Messwerte,
> Abweichungen und meine tatsächliche Kontrolle in der Prüfnotiz fest.

**Test.** Nur Docker für den Start voraussetzen. S1 mit genau einem Port,
S2 mit vorhandenem Verlauf, S3 mit sechs Beiträgen und gemessener Laufzeit,
S4 mit drittem Fenster, S5 mit Neustart, S6 mit allen drei Eingaben, S7 mit
Stopp und Start sowie S8 anhand des Quelltexts und README einzeln beurteilen.
Bei Abweichungen einen begründeten Korrekturschritt ergänzen und wiederholen.
Abschliessend den Unterschied zum geprüften Commit kontrollieren.
Die Sprach- und Dateiprüfung am Stand des vorgesehenen Tags wiederholen.

**Geprüft und korrigiert**

Geprüfter Anwendungsstand ist `c9d6104`. Die Abnahmenotiz wird als eigener
Dokumentationscommit ergänzt.

- **S1:** Frischer Klon mit `.env` aus `.env.example`. Compose baute und startete
  fünf Dienste. Nur der Gateway veröffentlichte `127.0.0.1:8080`. Im
  vorhandenen Netz `chat-net` liefen nur Container des Prüfprojekts.
- **S2–S4:** Chrome 159 zeigte Raumverlauf, Absender und Uhrzeit. Zwei Fenster
  sendeten je drei eindeutige Beiträge. Die Gegenseite zeigte jeden Beitrag
  einmal und innerhalb von höchstens 84 ms. Ein drittes Fenster empfing in B
  keine A-Nachrichten. Nach dem Wechsel zeigte es alle sechs Beiträge im
  Verlauf und empfing die nächste Nachricht live.
- **S5:** Nach `docker compose restart chat-service` war der Ausfall in zwei
  Fenstern sichtbar. Beide verbanden sich wieder. Zwei danach gesendete
  Beiträge erschienen mit der früheren Nachricht jeweils einmal.
- **S6:** Die Browserprüfung zeigte HTML-artigen Fremdtext als Text. Ein Beitrag
  mit 2000 Zeichen brach im 380 Pixel breiten Fenster um. Leere Eingaben blieben
  gesperrt.
- **S7:** Bei gestopptem Chat-Service meldete der Browser den Sendefehler
  und behielt den Entwurf. Nach dem Start nahm der Server denselben Text an.
- **S8:** Versionierte Texte und Dateinamen wurden auf kyrillische Zeichen
  geprüft. Die Prüfung fand keine Treffer. `.env`, `node_modules`, lokale
  Prüfprotokolle und private Unterlagen fehlen in der Git-Dateiliste.
- Der README-Befehl bestand im frischen Klon mit allen elf Chromium-Tests.
  Dieselben elf Tests bestanden im installierten Chrome. `mvn -B clean test`
  bestand mit 44 Tests im Chat-Service und 101 im Batch-Writer, ohne
  Fehler oder übersprungene Tests.

Eine eigene Schlusskontrolle des Lernenden im Browser ist nicht bestätigt.

## 9. Nachprüfung vor der Abgabe · S5, S7, S8

**Änderungsgrund.** Die unabhängige Prüfung fand drei Randfälle beim
Wiederverbinden und Senden. Die Anforderungen bleiben gleich.

**Auftrag an die KI**

> Korrigiere die im unabhängigen Review gefundenen Randfälle. Wiederhole einen
> vorübergehend mit 503 fehlgeschlagenen Verlaufsabruf automatisch. Erhalte
> die Leseposition abseits des Listenendes und schütze auch einen neu
> eingegebenen identischen Entwurf vor einer verspäteten Sendeantwort.
> Ergänze die fehlende Zwecknotiz beim Wiederverbindungsversuch.

**Test.** Einen vorübergehenden HTTP 503 mit anschliessendem erfolgreichem
Verlaufsabruf, die Leseposition nach dem Abgleich und einen während des Sendens
neu eingegebenen identischen Text in Chrome prüfen. Den Browser-Testlauf
wiederholen und die Abgabedateien kontrollieren.

**Geprüft und korrigiert**

- Alle 13 Browser-Tests bestanden im Docker-Testdienst. Der Verlauf erschien
  nach einem vorübergehenden HTTP 503 von selbst. Beim Abgleich blieb die
  Leseposition erhalten. Eine verspätete Antwort löschte den neu eingegebenen
  identischen Entwurf nicht.
- Die Prüfung mit realem Neustart und die Prüfung mit Stopp und Start des
  Chat-Service bestanden nach der Korrektur nochmals im Prüfprojekt.
- Der Lernende erklärte, dass der Browser bei HTTP 503 den Verlaufsabruf
  wiederholt und so fehlende Nachrichten abrufen kann. Er erklärte auch, dass
  der neue Entwurf selbst bei identischem Text erhalten bleibt.

## Abgabe

Nach Freigabe `main` und den Tag `bewertung-3` im bisherigen Fork veröffentlichen.
Auf GitHub den identischen geprüften Commit an beiden Stellen vor Freitag,
18.12.2026, 23:59 Uhr Schweizer Zeit verifizieren. Die bisherigen Tags erhalten.
Das Code-Review mit grill-me bezieht sich auf den Stand von `bewertung-3`.
