# Klassenplaner Pro

[![Prüfung](https://github.com/uuuxy/Klassenplaner-Pro/actions/workflows/ci.yml/badge.svg)](https://github.com/uuuxy/Klassenplaner-Pro/actions/workflows/ci.yml)

Ein Werkzeug für Schulen, das neue Klassen einteilt. Du lädst die Schülerliste aus Excel oder als
CSV, das Programm verteilt die Kinder und achtet dabei auf

- Freundschaftswünsche und Trennungen,
- eine ausgewogene Mischung nach Klassengröße und Geschlecht,
- Förderschwerpunkte,
- besondere Gruppen wie Bläser- und Singklasse, gemeinsame Grundschule, Bekenntnisunterricht oder
  Spanisch.

Das Ergebnis lässt sich von Hand ändern, auswerten, drucken, als Tabelle ausgeben und als
Projektdatei sichern. Steht es fest, schließt du den Plan ab, und nichts ändert sich mehr aus Versehen.

Gespeichert wird von selbst, jede Änderung in dem Augenblick, in dem sie geschieht. Wie alles
bedient wird, steht in der [Bedienungsanleitung](docs/bedienungsanleitung_icons.md), auch
[als PDF mit Bildern](docs/bedienungsanleitung_icons.pdf).

## Herunterladen

**[Klassenplaner-Pro.html herunterladen](https://github.com/uuuxy/Klassenplaner-Pro/releases/latest/download/Klassenplaner-Pro.html)**
und im Browser öffnen, fertig. Es gibt nichts zu installieren.

Der Link führt immer zur neuesten Fassung. Du kannst ihn oder die Datei weitergeben, zum Beispiel per
Mail: In der Datei steckt nur das Programm, keine Schülerliste. Bevor du eine ältere Fassung ersetzt,
sichere deinen Plan dort im Menü als Datei. In der neuen holst du ihn mit „Plan aus Datei öffnen“ zurück.

## Für welche Schulen

Die Regeln stecken in zwei Profilen:

| Profil | Zweige | Besonderheiten |
| --- | --- | --- |
| Jahrgang 5 | Gymnasium und Förderklasse | Grundschul-Gruppen, Bläser- und Singklasse |
| Jahrgang 7 | Realschule und Hauptschule | Bekenntnisunterricht (BKU), Ausgleich der Spanisch-Wahl |

Andere Schulformen lassen sich bisher nur im Quelltext ergänzen.

## Datenschutz

Das fertige Programm ist eine einzige HTML-Datei (die Serverfassung ist ein
[eigener Fall](#gemeinsam-bearbeiten)). Sie läuft im Browser, auch ohne Internet, und
schickt nichts ins Netz. Eine automatische Prüfung achtet bei jeder Änderung darauf.

Die Schülerdaten liegen nur im Speicher deines Browsers und in den Dateien, die du selbst
speicherst. An einem gemeinsam genutzten Rechner löschst du sie nach der Arbeit im Menü mit
„Plan löschen“.

Was die Serverfassung speichert, wer es sieht und was die Schule vorher festlegt, steht auf einem
[Blatt für Schulleitung, Datenschutz und Personalrat](docs/datenschutz.md), auch
[als PDF](docs/datenschutz.pdf).

## Selbst bauen

Nötig ist das nur, wenn du am Quelltext etwas ändern willst. Dafür brauchst du
[Node.js](https://nodejs.org), geprüft wird mit Version 26.

```sh
npm ci
npm run build
```

Danach öffnest du `dist/Klassenplaner-Pro.html` im Browser.

Zum Ausprobieren ohne echte Daten erzeugt `npm run testdaten` einen erfundenen Jahrgang als CSV.

## Gemeinsam bearbeiten

Neben der Einzeldatei gibt es eine Serverfassung: Mehrere Lehrkräfte arbeiten gleichzeitig am selben
Plan und sehen jede Änderung sofort. Sie läuft auf einem Rechner der Schule, mit Anmeldung über deren
Verzeichnisdienst. Zum Ausprobieren mit erfundenen Personen und Kindern genügt
[Docker](https://docs.docker.com/get-started/get-docker/):

```sh
docker run --rm -p 127.0.0.1:8095:8095 -e HOST=0.0.0.0 ghcr.io/uuuxy/klassenplaner-pro -probe
```

Danach öffnest du <http://localhost:8095>, Anmeldename `admin`, Passwort `probe`. Alles Weitere steht in der
[Anleitung zum Server](server/README.md), auch was vor dem Einsatz mit echten Daten zu klären ist.

## Mitarbeiten

| Befehl | Wirkung |
| --- | --- |
| `npm run hooks` | richtet einmal je Rechner die Sperren gegen echte Schülerdaten ein |
| `npm run dev` | Entwicklungsserver |
| `npm run verify` | Typprüfung, Tests und Bau beider Fassungen (braucht Go) |
| `npm run durchlauf` | fährt das gebaute Programm im Browser durch (braucht Chrome) |
| `npm run durchlauf:gemeinsam` | dasselbe für die Serverfassung, mit mehreren Personen zugleich |

- [Sortierprinzipien](docs/Sortierprinzipien.md): die Regeln der Verteilung im Einzelnen
- [CLAUDE.md](CLAUDE.md): Aufbau des Quelltexts und was leicht schiefgeht

## Fehler melden

Am besten über die [Issues](https://github.com/uuuxy/Klassenplaner-Pro/issues). **Hänge dort nie
eine echte Schülerliste an**, denn Issues kann jeder lesen. Baue den Fall mit erfundenen Namen nach
oder nimm eine Liste aus `npm run testdaten`.

## Lizenz

Copyright © 2026 uuuxy\
Licensed under the EUPL

Es gilt die [EUPL-1.2](LICENSE): Du darfst das Programm benutzen, ändern und weitergeben. Dabei
bleiben der Urhebervermerk und die Lizenztexte stehen, und eine geänderte Fassung ist als solche
gekennzeichnet.

Eingebaut sind die Schrift Google Sans (OFL-1.1), Material Symbols und
xlsx-js-style (Apache-2.0) sowie Svelte, Tailwind CSS, zod und mobile-drag-drop (MIT).
Die Serverfassung enthält außerdem Go und die Pakete aus [server/go.mod](server/go.mod).
Alle Lizenztexte stehen am Ende der fertigen Datei, bei der Serverfassung am Ende der Seite, die der
Server ausliefert.
