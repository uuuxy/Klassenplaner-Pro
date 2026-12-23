# Pull-Request-Triage (abgeschlossen 13.08.2026)

Ausgangslage: 61 offene Pull Requests, überwiegend automatisch erzeugt, dazu
63 Remote-Branches. Endstand: **0 offene PRs**, **nur noch `main`**.

Jeder PR wurde einzeln durchgesehen und mit Begründung am PR selbst geschlossen.
Nichts wurde stillschweigend verworfen.

| | vorher | nachher |
|---|---|---|
| Offene Pull Requests | 61 | 0 |
| Remote-Branches | 63 | 1 |
| Tests | 118 | 174 |
| npm-audit-Befunde | 3 hoch | 0 |

---

## Was inhaltlich übernommen wurde

Die brauchbaren Beiträge sind eingeflossen — durchweg direkt auf dem aktuellen
Stand umgesetzt statt die teils Wochen alten Branches zu mergen, und jeweils
vorher gegen den echten Code verifiziert.

**Korrektheit und Typen** (`10951e1`)
- `Profile`-Interface statt `any` (#135). Pflicht sind nur `id` und `tags` — die
  einzigen Felder, die ausgewertet werden.
- `SchoolFormSettings` statt acht `any`-Parametern im Distributor (#126).
- `buildStudent` ohne `any`: echte Koerzierung statt Casts (#123 anders gelöst).
- `@ts-ignore` entfernt (#120), `let` zu `const` (#122).

**Testabdeckung** (`fbd02fb`, `8238546`)
- `toastState` (#102), `projectValidation` (#107), `calculateClassStats` (#105)
- catch-Zweig in `undo()` (#103), `localStorage.getItem` wirft (#132)
- `decodeCSVBuffer` bei durchgehendem Dekodierfehler (#127)
- Excel-Download inklusive Reihenfolge appendChild → click → revokeObjectURL (#108)
- M2-Fix: manuelle Klassenkapazitäten (#85)

**Verhalten** (`8238546`)
- `dragover` prüft den eigenen MIME-Typ, vervollständigt den K4-Fix (#77)
- StatsPanel nutzt den vorhandenen derived Index statt einer lokalen Map (#89)

---

## Was abgelehnt wurde und warum

Zwei Fälle waren mehr als Aufräumen:

- **#76** hätte den Build gebrochen. Der PR entfernte den Import von
  `sanitizeCSVField` als „ungenutzt" — die Funktion wird in `Dashboard.svelte`
  an sechs Stellen für den CSV-Export verwendet.
- **#97** hätte Trennungs-Konflikte still unerkannt gelassen. Die eingeführten
  `*Lower`-Felder wurden nicht an allen Erzeugungspfaden gesetzt; fehlt eines,
  liefert `hasConflict()` kommentarlos `false`.

Zwei weitere Ablehnungen mit Begründung:

- **#123** wollte `any` durch `Record<string, unknown>` mit `as string`-Casts an
  jedem Feld ersetzen. Das verschleiert Typfehler, statt sie zu finden: steht in
  `nachname` eine Zahl, behauptet der Cast das Gegenteil. Stattdessen echte
  Koerzierung über kleine Helfer.
- **#124** wollte jedes geparste Objekt zusätzlich in `Object.create(null)`
  wickeln. Der Importpfad ist bereits dicht — belegt durch
  `projectImportSecurity.test.ts` mit sieben Fällen. Der Wrapper hätte keinen
  Schutz mehr gebracht, aber `hasOwnProperty` und `instanceof` gebrochen.

**Veraltete Basis** (#111, #110, #83, #91, #73, #98, #104): Stand vor dem
FSP-Split nach Zweig, W3 und den weichen J5-Profilstrafen. #104 hätte zusätzlich
`ort`, `wohnort` und `stadt` wieder als Grundschul-Spalte eingelesen — diese
Adressfelder wurden aus Datenschutzgründen bewusst entfernt.

**Ohne Inhalt**: #114 (nur `distributor.ts.bak` mit 916 Zeilen Kopie plus vier
Ad-hoc-Skripte, `distributor.ts` unverändert), #95 (nur eine `fix.txt` mit einer
Bot-Notiz), #93/#87/#118 (leerer Diff), #79/#101/#82 (längst in `main`).

**Dependabot** (#115, #116, #117): überholt durch `b3e1b3b`. #116 und #117 hatte
Dependabot bereits selbst geschlossen.

**Duplikate**: #80→#102, #78/#125→#107, #99/#121→#105, #90→#103, #112→#89,
#133→#126, #128→#135, #113/#94/#88→#109, #119→#102, #136/#137→bereits umgesetzt.

---

## Drei Muster, die wiederkamen

**Streu-Artefakte.** Die PRs brachten regelmässig `bench.ts`, `test_perf.*`,
`plan.md` sowie `.bak`- und `.orig`-Kopien ganzer Quelldateien mit. Sechs solcher
Dateien lagen bereits eingecheckt im Repo und wurden in `39c6692` entfernt; die
`.gitignore` fängt die Kategorie jetzt ab.

**Titel trägt nicht.** Mehrere PRs beschrieben eine Optimierung, änderten die
betroffene Funktion aber gar nicht (#114) oder wendeten etwas an, das längst in
`main` war (#79, #101, #82). Vor jedem Merge lohnt der Blick in den Diff.

**Dieselbe Idee mehrfach.** Fünf PRs für die StudentCard-Lookups, je drei für
`projectValidation`- und `stats`-Tests. Vor dem Merge lohnt die Suche nach
Geschwistern — sonst legt man dieselbe Datei dreimal an.
