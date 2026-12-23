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
Projektdatei sichern.

## Für welche Schulen

Die Regeln stecken in zwei Profilen:

| Profil | Zweige | Besonderheiten |
| --- | --- | --- |
| Jahrgang 5 | Gymnasium und Förderklasse | Grundschul-Gruppen, Bläser- und Singklasse |
| Jahrgang 7 | Realschule und Hauptschule | Bekenntnisunterricht (BKU), Ausgleich der Spanisch-Wahl |

Andere Schulformen lassen sich bisher nur im Quelltext ergänzen.

## Datenschutz

Das fertige Programm ist eine einzige HTML-Datei. Sie läuft im Browser, auch ohne Internet, und
schickt nichts ins Netz. Eine automatische Prüfung achtet bei jeder Änderung darauf.

Die Schülerdaten liegen nur im Speicher deines Browsers und in den Dateien, die du selbst
speicherst. An einem gemeinsam genutzten Rechner löschst du sie nach der Arbeit im Menü mit
„Daten zurücksetzen“.

## Programm erstellen

Dafür brauchst du [Node.js](https://nodejs.org), geprüft wird mit Version 26.

```sh
npm ci
npm run build
```

Danach öffnest du `dist/Klassenplaner-Pro.html` im Browser. Diese eine Datei kannst du so weitergeben, zum
Beispiel per Mail.

Zum Ausprobieren ohne echte Daten erzeugt `npm run testdaten` einen erfundenen Jahrgang als CSV.

## Mitarbeiten

| Befehl | Wirkung |
| --- | --- |
| `npm run hooks` | richtet einmal je Rechner die Sperren gegen echte Schülerdaten ein |
| `npm run dev` | Entwicklungsserver |
| `npm run verify` | Typprüfung, Tests und Bau |
| `npm run durchlauf` | fährt das gebaute Programm im Browser durch (braucht Chrome) |

- [Sortierprinzipien](docs/Sortierprinzipien.md): die Regeln der Verteilung im Einzelnen
- [Bedienungsanleitung](docs/bedienungsanleitung_icons.md): Symbole und Farben der Oberfläche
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

Eingebaut sind die Schriften Outfit und Roboto (OFL-1.1), Material Symbols und
xlsx-js-style (Apache-2.0) sowie Svelte, Tailwind CSS, zod und mobile-drag-drop (MIT).
Alle Lizenztexte stehen am Ende der fertigen Datei.
