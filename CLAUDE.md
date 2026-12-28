# Klassenplaner

Werkzeug zur Einteilung von Schulklassen. Eine Lehrkraft lädt eine Schülerliste
(CSV oder Excel), das Programm verteilt die Kinder auf Klassen und berücksichtigt
dabei Freundschaftswünsche, Trennungen, Geschlechtermischung, Förderschwerpunkte
und je nach Jahrgang weitere Merkmale. Das Ergebnis lässt sich von Hand
nachbessern, auswerten, drucken und als Projektdatei sichern.

Zwei Profile mit unterschiedlichen Regeln:

- **Jahrgang 5** – Gymnasium (`05G…`) und Förderklasse (`05F…`). Kennt
  Grundschul-Bündelung und die Musikprofile Bläser- und Singklasse.
- **Jahrgang 7** – Realschule (`07R…`) und Hauptschule (`07H…`). Kennt
  Bekenntnisunterricht (BKU) und den Ausgleich der Spanisch-Wahl.

Im Quelltext heißt der obere Zweig durchgehend `R` und der untere `H`, auch im
J5-Profil. Für die Anzeige werden daraus „Gymnasium" und „Förderklasse".

## Befehle

| Befehl | Wirkung |
| --- | --- |
| `npm run dev` | Entwicklungsserver |
| `npm run verify` | Typprüfung, Tests und Bau beider Fassungen, braucht Go – **vor jedem Commit** |
| `npm test` | nur die Tests der Oberfläche |
| `npm run build` | erzeugt `dist/Klassenplaner-Pro.html` |
| `npm run durchlauf` | fährt die gebaute App im Browser durch und prüft Icons, Kontraste, Speichern, Druck und das Ziehen mit dem Finger |
| `npm run probe` | startet die Serverfassung zum Ausprobieren auf <http://localhost:8095>, Anmeldename `admin`, Passwort `probe` |
| `docker compose -f docker-compose.local.yml up -d --build` | dasselbe im Container, ohne Node und Go auf dem Rechner |
| `npm run test:server` | nur `go vet` und die Tests des Servers |
| `npm run build:server` | baut die Oberfläche der Serverfassung nach `server/oberflaeche/bau` |
| `npm run durchlauf:gemeinsam` | fährt sie mit mehreren Personen zugleich durch |
| `npm run anleitungen` | macht aus Bedienungsanleitung, Datenschutzblatt und Sortierprinzipien die PDF daneben, mit frischen Bildern |
| `npm run testdaten` | erzeugt einen erfundenen Jahrgang als CSV |
| `npm run hooks` | richtet die Git-Haken ein, einmal je Rechner |

## Öffentliches Repository

Alles hier kann jeder lesen, auch gelöschte Dateien, alte Commit-Nachrichten und Pull Requests.
Zurückholen lässt sich nichts.

- **Nie echte Daten, auch nicht als Beispiel.** Namen, Bemerkungen, Orte und Schulen aus einer
  echten Liste gehören weder in Tests noch in Kommentare oder Commit-Nachrichten. Zeigt sich ein
  Fehler an einer echten Liste, wird der Fall mit erfundenen Namen nachgebaut.
- **Git-Haken** (`npm run hooks`): `keine-daten.sh` lässt nur Dateien durch, die das Programm
  selbst führt; eine neue Dateiart muss dort bewusst eingetragen werden. `nie-oeffentlich.pl`
  hält Dateien und Nachrichten gegen eine Wortliste in `.git/info/nie-oeffentlich`, die nie
  hochgeladen wird. Vor dem Hochladen läuft außerdem `npm run verify`.
- **GitHub** prüft dasselbe noch einmal (`.github/workflows/`), dazu den Durchlauf im Browser,
  die Größe der fertigen Datei, `npm audit` und CodeQL.
- **Veröffentlicht wird von selbst.** Steht auf main eine neue Nummer in `package.json` und sind alle
  Prüfungen grün, legt der Job `veroeffentlichen` in `ci.yml` die Einzeldatei unter Releases ab und das
  Image auf ghcr.io. Wer am Programm etwas ändert, hebt deshalb die Nummer an, sonst bekommt es niemand.
- **Dependabot** schlägt montags neue Paketfassungen vor. Ist die Prüfung grün, kann der
  Vorschlag übernommen werden.

## Auslieferung als eine Datei

`vite-plugin-singlefile` packt alles in eine einzige Datei, `dist/Klassenplaner-Pro.html`,
die per Mail weitergegeben und lokal geöffnet wird. Sie braucht keinen Server und keine
Netzverbindung; gespeichert wird im `localStorage` des Browsers. Für das gleichzeitige Arbeiten gibt
es daneben die Serverfassung, siehe unten.

Daraus folgt: **Jedes Kilobyte zählt.** Die Datei lag einmal bei 10 MB, fast
ausschließlich wegen eingebetteter Schriften. Fünf Vorkehrungen halten sie bei 0,95 MB,
und wer an ihnen dreht, sollte die Größe nachmessen:

- `src/grundlagen.ts` lädt eine einzige Schrift, Google Sans, in zwei Stärken und nur mit den
  Subsets `latin` und `latin-ext`. `latin-ext` muss bleiben – Schülernamen tragen regelmäßig ć, š, ž
  oder ł.
- `scripts/subset-icons.mjs` schneidet die Material-Symbols-Schrift beim Bauen auf
  die tatsächlich benutzten Icons zu (5,1 MB → 13 KB). Läuft als `prebuild`
  und `predev` automatisch mit.
- Ein kleines Zusatzstück in `vite.config.ts` wirft die `woff`-Rückfallebene raus.
- Ein zweites nimmt dem Excel-Paket die Zeichentabellen für Chinesisch, Japanisch und Koreanisch, 416 KB.
  Es greift nur beim Bauen: Die Tests laufen mit dem ganzen Paket, das verkleinerte prüft
  `npm run durchlauf` mit alten Excel-Dateien.
- `projectValidation.ts` nutzt `zod/mini`. Das ganze `zod` bringt 100 KB mit, die
  schlanke Fassung 26.

An die fertige Datei hängt `vite.config.ts` den Urhebervermerk und alle Lizenztexte an, rund 55 KB.
Sie müssen jede Kopie begleiten und dürfen nicht wegfallen; fehlt einem Paket der Text, bricht der
Bau ab. Der Urheber will immer genannt sein: Sein Name steht unter `author` in `package.json` und
erscheint von dort auf den Startseiten, im Menü und im Vermerk, dazu fest in der README.

## Aufbau

```
src/
  App.svelte              Profilwahl, Import, Gesamtlayout
  lib/
    algorithm/            reine Rechenlogik, ohne Zustand
      distributor.ts      Ablauf: Durchlauf, Monte-Carlo-Rahmen
      nachoptimierung.ts  verbessert das beste Ergebnis (simulierte Abkühlung)
      bewertung.ts        wie gut passt ein Schüler in eine Klasse (Punktesystem)
      wunschstand.ts      erfüllt, offen, unmöglich, unbekannt – einzige Definition
      vorschlaege.ts      wohin mit einem Kind, und mit wem tauschen
      wunschgraph.ts      Wunschketten finden, Zuweisungsreihenfolge bestimmen
      klassenGeruest.ts   leeres Klassengerüst samt Kapazitäten
      klassen.ts          Kapazität in Plätzen, Profilklassen-Zuordnung
      namensIndex.ts      Namen -> Schüler, immer zweiggenau
      nameResolver.ts     Tippfehler in Wunschnamen auflösen
    parser/csvParser.ts   Spaltenerkennung und Einlesen
    persistence.ts        Speichern im Browser, Projektdatei laden und speichern
    dateien.ts            ausgewählte Dateien einlesen, mit verständlichen Meldungen, und fertige anbieten
    ausgabe.ts            Klassenlisten für Excel, Liste für LUSD und LANIS
    profile.ts            die beiden Jahrgänge und wie ihre Zweige heißen
    suche.ts              wann ein Name zur Suche passt
    fokus.ts              mit Pfeiltasten wandern, Fokus holen und zurückgeben
    state/                reaktiver Zustand (Svelte 5 Runes)
      domain.svelte.ts    Schüler, Klassen, Einstellungen, Undo
      ui.svelte.ts        Ansicht, Suche, Dialoge
      stats.svelte.ts     Kennzahlen
      warnungen.svelte.ts alle Hinweise in einem Durchlauf
      hinweise.ts         dieselben als fertige Sätze, das Falsche vor dem Auffälligen
      schuelerSync.ts     Verschmelzen einer neu eingelesenen Liste
      ziehen.ts           Ziehen und Ablegen, für alle Ansichten gleich
      anschluss.ts        die Stelle, an der sich die Serverfassung einklinkt
    components/           Oberfläche; Klassenuebersicht.svelte ist die Standardansicht. Gemeinsame
                          Bausteine: Kopfleiste, Dialog, Menue und Menuepunkt, Knopfgruppe, KlassenKopf,
                          Speicherstand, Einlesen
  gemeinsam/              nur Serverfassung
    zustand.ts            übersetzt zwischen Zustand und gemeinsamem Dokument
    abgleich.ts           eigene und fremde Änderungen, Rückgängig
    mitarbeit.svelte.ts   verbindet beides mit dem Programm: wer da ist, wer was hält, Rückfragen
    Gemeinsam.svelte      Rahmen um App.svelte: Anmeldung, Jahrgang, Verbindung
    Abmelden.svelte       wartet auf die letzte Änderung und fragt nach, wenn das nicht gelingt
  test/                   Umgebung der Tests
server/                   der Server (Go); README.md dort für Betrieb und Einstellungen
scripts/                  Werkzeuge (Icon-Zuschnitt, Testdaten, Durchlauf, Git-Haken)
docs/Sortierprinzipien.md ausführliche Beschreibung der Verteilungsregeln
docs/datenschutz.md       was gespeichert wird und wer es sieht, für Schulleitung und Datenschutz
```

## Wenn du an der Oberfläche arbeitest

Sie folgt Googles Material 3 und soll sich ohne Anleitung bedienen lassen. `src/app.css` ist die eine
Stelle für das Aussehen: Farben, Schriftgrößen und Rundungen als `--color-md-…`, `--text-…` und
`--radius-md-…`, darunter die Bausteine `.knopf`, `.symbolknopf`, `.gruppe`, `.menuepunkt`, `.flaeche`,
`.dialog`, `.feld`, `.schalter` und `.haken`. In den Komponenten steht deshalb keine Farbe aus Tailwind
und keine eigene Schaltfläche.

- **Ein ausgefüllter Knopf je Ansicht** (`.knopf.voll`), nämlich der nächste Schritt. Alles andere ist
  Text oder getönt. Bei einer Rückfrage steht der bestätigende rechts und heißt wie die Handlung,
  nie „OK“.
- **Farbe nur als Signal:** rot ist falsch, orange auffällig, grün gelungen. Merkmale eines Kindes
  bleiben grau. Nie Farbe allein, immer mit Zeichen oder Wort.
- **Menüs entstehen nur aus `Menue` und `Menuepunkt`**, Umschalter nur aus `Knopfgruppe`. Darin stecken
  Maße, Fokus und Tasten, wie Google sie vorgibt. Ein Eintrag, der gerade nichts bewirkt, wird mit `aus`
  abgeblendet und verschwindet nicht. „Löschen“ ist dort nicht rot, das ist erst der Knopf in der Rückfrage.
- **Symbole sind stumm.** Jedes trägt `aria-hidden="true"`, sonst läse ein Vorleseprogramm „print Drucken“.
  Steht eine Angabe nur im Symbol, bekommt es stattdessen `role="img"` und einen Namen. `npm run durchlauf`
  sieht auf jedem Bild nach.
- **Jede Änderung ist sofort gespeichert.** Es gibt keinen Knopf dafür, also auch keinen, den jemand
  vergisst. Ein Textfeld speichert mit `onchange`, nicht bei jedem Buchstaben: Sonst wäre jeder
  einer zum Zurücknehmen.
- **Beim Schließen** nimmt Safari kein `blur()` mehr an, und das iPad kennt kein `beforeunload`.
  `sichereEingabe` in `App.svelte` meldet die Änderung deshalb selbst. Ein Feld, das nur auf `onblur`
  hört, verliert dort den letzten Eintrag.
- **Ein abgeschlossener Plan ändert sich nicht.** Jede Methode in `domain.svelte.ts`, die den Plan ändert, beginnt
  deshalb mit `istZu()`, und `abgeschlossen.test.ts` probiert sie alle durch; eine neue gehört dort hinein. Die
  Oberfläche richtet sich nach `kannEinteilen`. `darfEinteilen` ist nur das Recht der Person und genügt allein
  für „Wieder öffnen“.
- **Drucken:** `PrintView.svelte` misst vor dem Druck, mit welcher Schriftgröße eine Klasse auf ein Blatt
  passt. Safari druckt alles um ein Fünfzehntel größer und setzt Kopf- und Fußzeile dazu, es hat dort
  ein eigenes Maß. Auf Papier stehen Kästen untereinander und nie im Raster, das trennen Firefox und
  Safari beim Wechsel des Blattes falsch.

## Wenn du an der Verteilung arbeitest

Die Regeln stehen ausführlich in `docs/Sortierprinzipien.md` – dort zuerst lesen,
die Datei ist auf dem Stand des Codes.

Die Bewertung arbeitet mit Strafpunkten, **niedrig gewinnt**. Die Größenordnungen
sind voneinander abhängig und nicht frei wählbar:

| Größenordnung | wofür |
| --- | --- |
| 1 Billion | Förderstufe J5: verletzte Trennung, an der ein IB-Kind beteiligt ist |
| 100 Milliarden | Förderstufe J5: IB-Kind außerhalb der 05F1 |
| ≥ 10 Milliarden | Kapazitätsüberlauf, je Platz – sonst die härteste Schranke |
| 900 / 600 Millionen | falsche bzw. gemischte Profilklasse (J5) |
| 500 Millionen | Reservierung der Musikklassen für ihr Profil |
| 100 Millionen | Trennung verletzt – faktisch ein Ausschluss |
| 10 Millionen | IB-Bündelung, strenges BKU-Limit |
| bis 28.000 | Wunsch-Boni und der Aufschlag für ein Kind ohne jedes Wunschkind |
| 10 – 50 | Größe, Geschlecht, Spanisch – die weiche Mischung |

Wer einen Wert ändert, muss die Ordnung im Blick behalten: Läge die Bündelung über
der Kapazitätsstrafe, liefen Sammelklassen über. Genau das ist schon passiert. Später
lag sie über der Trennung, und zwei IB-Kinder, die getrennt werden sollten, saßen
immer zusammen.

**In der Förderstufe des Jahrgangs 5 kommen alle IB-Kinder in die 05F1**, auch über ihre Plätze
hinaus. So hat es die Schule festgelegt; nur eine Trennung geht vor, und dann weicht bloß das eine
Kind. Dort steht die Bündelung also mit Absicht über der Kapazität. Überlaufen kann die Klasse
trotzdem nicht: Frei sind nur die Plätze der IB-Kinder, jedes andere Kind kostet dort wie überall.
Die Regel hat eine Quelle, `istSammelklasse` in `klassen.ts`.

Der Abstand zwischen zwei Stufen richtet sich nach der ganzen Klasse, nicht nach einem
Kind: Auf ein einziges können dreißig warten. Als eine Trennung noch 200.000 wog,
genügten bei „absolut“ vier Fixierte mit demselben einzigen Freund, und er saß neben dem
Kind, von dem er getrennt sein sollte.

Harte Strafen zählen je Kind oder je Platz, nie je Klasse. Mit einer Pauschale ist jeder
weitere Verstoß umsonst, und eine gute Suche findet das: 54 BKU-Kinder saßen 20/19/15 statt
18/18/18, und 39 Kinder in einer Klasse für 30 galten als besser als fünf Kinder ohne
Instrument in den Musikklassen. Wer gleichmäßig verteilen will, braucht außerdem eine Strafe,
die mit der Häufung wächst: Bei gleichem Betrag je Kind ist 9/5/3/3 so gut wie 5/5/5/5.

`scoreOracle.test.ts` ist ein Differentialtest gegen eine unabhängig gebaute
Referenzbewertung – er schlägt an, wenn die Bewertung sich ungewollt verschiebt.
`vollstaendigeSuche.test.ts` probiert an winzigen Jahrgängen jede mögliche Einteilung durch
und schlägt an, wenn das Programm eine harte Regel verletzt, die einzuhalten wäre. Wer an
Gewichten oder Suche dreht, lässt dort einmal 500 Fälle laufen, der Befehl steht in der Datei.

**Profil geht vor Wunsch (J5).** Eine Wunschkette wird nur dann als unteilbarer
Block gesetzt, wenn alle Beteiligten in dieselbe Profilklasse gehören. Sonst zöge
ein Bläserkind, das sich seinen Grundschulfreund wünscht, die ganze Kette in eine
gemischte Klasse – und damit sich selbst aus der Bläserklasse heraus. Eine
Bläserklasse ist aber ein ganzer Klassenverband mit Instrumentalunterricht, kein
Merkmal einzelner Kinder. Aufgelöste Ketten werden in Phase 2 einzeln bewertet,
die Wunsch-Boni gelten dort weiter. `profilklassen.test.ts` sichert das ab.

## Serverfassung

Mehrere Personen bearbeiten gleichzeitig denselben Plan. Der Server legt für alle dieselbe
Reihenfolge fest und schreibt jede Änderung auf die Platte. Der Plan ist ein Dokument aus Bereich,
Eintrag und Feld (`kind`/`17`/`zugewiesenZu`); geschickt werden nur geänderte Felder. Deshalb stören
sich zwei Personen nur, wenn sie dasselbe Feld desselben Kindes ändern, und dann gilt die letzte
Änderung. Rückgängig und Würfeln gehen `sanft` hinaus: Sie gelten nur dort, wo noch der Wert steht,
von dem das Fenster ausging. So macht niemand die Arbeit anderer zunichte.

- **Die Einzeldatei bleibt, wie sie ist.** `src/lib` und `App.svelte` kennen nur die Schnittstelle in
  `anschluss.ts`, dort ist sie `null`. Eine Einfuhr aus `src/gemeinsam` holte den ganzen Netzwerkteil
  in die Einzeldatei.
- **Ein neues Feld am Schüler oder am Plan** gehört in `zustand.ts` und in `felder` in
  `server/dokument.go`. Fehlt es in der ersten Datei, sehen es die anderen nie. Fehlt es in der
  zweiten, lehnt der Server die Änderung ab.
- **Nichts Abgeleitetes ins Dokument.** Wer in welcher Klasse sitzt, steht beim Kind, nirgends sonst.
  Zwei Angaben zur selben Sache widersprechen sich, sobald zwei Personen sie gleichzeitig ändern.
- **Jede Änderung muss über `saveToLocalStorage` gehen**, auch wenn der Name nach der Einzeldatei
  klingt: Dort erfährt `mitarbeit.svelte.ts` davon.
- **`docs/datenschutz.md` verspricht der Schule etwas.** Wer mehr speichert, protokolliert oder jemandem
  mehr zeigt, ändert das Blatt mit und erzeugt die PDF neu.
- **Rechte prüft der Server.** `darfEinteilen` in der Oberfläche blendet nur aus, was er ablehnte. Dasselbe gilt für
  den abgeschlossenen Plan: Ein Fenster kann noch nicht wissen, dass ihn gerade jemand abgeschlossen hat. Im
  Dokument steht nur `abgeschlossen: true` oder nichts, und Öffnen darf nie in derselben Änderung mit anderem stehen.
- **Tagesstände** (`TAGESSTAENDE`) bleiben ab Werk aus: Sie heben auf, was die Schule für gelöscht hält. Der Name der
  Datei trägt den Tag, an dem weitergearbeitet wurde, und von dem an zählt die Frist. Zählte sie ab dem letzten
  Arbeitstag, wäre der Stand von vor den Ferien schon am ersten Tag danach weg.
- **Nach einem Neustart kennt der Server niemanden mehr**, Anmeldungen stehen nur in seinem Arbeitsspeicher.
  Das Fenster lädt dann nicht neu, sondern behält seinen Plan und reicht nach dem Anmelden nach, was noch
  nicht bestätigt war. Neu laden hieße, das zu verlieren.
- **Ein Programmfehler darf nur ein Fenster kosten.** Go fängt ihn bei gewöhnlichen Webanfragen von selbst ab,
  in einem eigenen `go …` beendet er den ganzen Server. Nachrichten gehen deshalb durch `bearbeite` in `leitung.go`.
- **Image** (`Dockerfile`, `docker-compose.yml`): Der Server schreibt nur nach `/daten`, alles andere ist
  gesperrt. Was der Bau neu braucht, muss in `.dockerignore` freigegeben werden. Nach Änderungen daran
  prüft `IMAGE=… npm run durchlauf:gemeinsam` das fertige Image.
- **Ohne HTTPS** fehlen dem Browser Teile von `crypto`, etwa `randomUUID`. Unter `localhost` fällt das
  nicht auf, beim Zugriff von einem anderen Rechner schon.

Höchstens zehn Personen arbeiten zugleich an einem Plan, darauf ist geprüft. `server.test.ts` lässt zehn
Fenster gegen den echten Server durcheinander arbeiten, ihn dabei mehrmals abstürzen und vergleicht am Ende
alle mit der Datei auf der Platte. Es schlägt an, wenn beide Seiten eine Regel verschieden auslegen. Dasselbe
mit zehn echten Browserfenstern macht `npm run durchlauf:gemeinsam`.

## Was leicht schiefgeht

- **Icon-Namen.** Material Symbols ist nicht Material Icons: `help_outline` gibt es
  nicht mehr, es heißt `help`. Ein unbekannter Name erscheint dem Benutzer als
  Wort auf dem Knopf. Zwei Schichten fangen das ab, beide brechen ab: der
  Zuschnitt beim Bauen und `npm run durchlauf` im echten Browser. Der Zuschnitt findet nur Namen,
  die ausgeschrieben im Quelltext stehen, kein `chevron_${richtung}`. Die Namensliste
  in `material-symbols/index.d.ts` ist unvollständig und taugt nicht als Quelle –
  maßgeblich ist die post-Tabelle der Schrift selbst.
- **Doppelte Regeln.** Klassengerüst und Profilklassen-Zuordnung standen je zweimal
  im Projekt und waren bereits auseinandergelaufen. Beide haben jetzt genau eine
  Quelle (`klassenGeruest.ts`, `klassen.ts`). Vor dem Kopieren einer Regel lohnt
  die Suche, ob es sie schon gibt.
- **Kopierte Markup-Blöcke.** Die Schülerkarte trug denselben Block fünfmal, das
  StatsPanel zweimal – in beiden Fällen hat das einen Fehler vervielfacht. Für
  Wiederholungen gibt es Snippets und eigene Komponenten.
- **CSS-Reihenfolge.** `.material-symbols-rounded` wird ausschließlich in
  `src/app.css` gestaltet. Die erzeugte Datei unter `src/assets/` enthält nur die
  Schriftbindung. Die Regel muss in `@layer components` stehen: Ohne Ebene gewinnt sie
  gegen jede Tailwind-Klasse, und alle Icons stehen bei 24 Pixeln.
- **Die Datei ist nicht der Plan.** `rawData` hält die eingelesene Zeile fest und ändert sich beim Bearbeiten
  nicht. Beide Ausgaben schrieben daraus ab: Berichtigtes fehlte, und ein von Hand hinzugefügtes Kind stand in der
  Liste für LUSD als leere Zeile. `ausgabe.ts` gleicht deshalb jede Zeile mit dem Kind ab. Welche Spalte welche
  Angabe trägt, steht in `spalten`.
- **Beim Aktualisieren gilt, was sich auf der Liste geändert hat, nicht die ganze Liste.** Wünsche stehen oft in keiner,
  sondern sind von Hand eingetragen, und waren danach alle weg. `schuelerSync.ts` vergleicht deshalb Zelle für Zelle mit
  der letzten Liste. Und zwei Kinder können gleich heißen: Wer nach dem Namen zuordnet, darf jedes nur einmal vergeben.
- **Geraten wird nur, was noch nichts ist.** Sagt eine Überschrift nichts, rät `erkenneSpalten` nach der Stelle, und das
  Fenster beim Einlesen fragt nach. Dabei standen einmal Straße und Telefonnummer als Wünsche im Plan, obwohl Anschriften
  nie hereinkommen dürfen.
- **Ziehen mit dem Finger** übernimmt außer auf dem iPad `mobile-drag-drop`, Samsungs Browser und Firefox auf Android
  können es bis heute nicht selbst. Die Bibliothek nimmt ein Ziel nur an, wenn schon `dragenter` bestätigt wird, und
  braucht für die Haltezeit eine eigene Suche nach dem Kind (`grundlagen.ts`).
- **Schüler gibt es nur einmal.** Svelte legt um jedes einfache Objekt, das in einen
  `$state` gelangt, eine eigene Hülle. Klassen werden deshalb immer aus
  `rawStudentsData` befüllt (`verknuepfeKlassenMitSchuelern`). Kamen dieselben
  Rohobjekte auch direkt in `klassen`, gab es jedes Kind doppelt: „Klasse fixieren"
  zeigte Schlösser, die das nächste Würfeln nicht kannte.
- **Zwei Fenster, ein Speicher.** Alle Fenster teilen sich den `localStorage`, und das
  letzte Speichern gewinnt. Deshalb geht jedes Schreiben über `saveStateToLocalStorage`:
  Liegt dort inzwischen der Plan eines anderen Fensters, hält dieses an, statt ihn zu
  überschreiben. Das Laden selbst schreibt nicht, sonst hielte schon das zweite Öffnen
  das erste Fenster an.
- **Gesperrter Speicher.** Verbietet der Browser das Speichern, wirft bereits der Zugriff
  auf `window.localStorage`. Er gehört immer in ein `try`; davor stehend verhinderte er
  den Start. `ausfall.test.ts` sichert das und die übrigen Ausfälle ab.
- **Tests brauchen die Browserfassung.** Unter Node übersetzt Vitest `.svelte.ts` für
  den Server, dort ist `$state` nicht reaktiv und genau dieser Fehler unsichtbar.
  `src/test/browserFassung.ts` stellt das um. Tests lesen Schüler aus dem Zustand
  zurück, statt das hineingegebene Objekt zu prüfen.

## Sprache

Kommentare, Bezeichner in neuem Code, Commit-Nachrichten und alle Texte in der
Oberfläche sind deutsch. Kommentare begründen Entscheidungen, statt den Code zu
wiederholen – besonders dort, wo ein Wert nicht frei wählbar ist oder eine
naheliegende Lösung bereits gescheitert ist.
