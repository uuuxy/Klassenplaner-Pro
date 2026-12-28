# Prinzipien der Klasseneinteilung

Nach diesen Regeln verteilt das Programm die Kinder auf die Klassen, und in dieser Reihenfolge.

## Jahrgänge und Profile

Das System unterstützt zwei unterschiedliche Planungsprofile mit spezifischen Regeln:
- **Jahrgang 7 (Realschule / Hauptschule):** Für die Zuweisung in Realschulklassen (R) und Hauptschulklassen (H). Es berücksichtigt Bekenntnisunterricht (BKU) und den Ausgleich von Spanisch-Schülern.
- **Jahrgang 5 (Gymnasium / Förderklasse):** Für die Zuweisung in Gymnasialklassen (G) und Förderklassen (F). Es berücksichtigt Besonderheiten wie Musikprofile (Sing- und Bläserklassen) sowie eine automatische Grundschul-Bündelung.

Bewertet wird mit **Strafpunkten: Niedrig gewinnt.** Das Programm verteilt den Jahrgang zunächst 80-mal mit immer neuer Zufallsreihenfolge (**Monte-Carlo-Simulation**, Phase 0 bis 2) und behält das beste Ergebnis. Dieses eine wird dann im Ganzen verbessert (Phase 3).

## Was als Wunsch zählt

Ein Wunsch kann vier Zustände haben:

| Zustand | Bedeutung |
| --- | --- |
| erfüllt | Ein Kind dieses Namens sitzt in derselben Klasse. |
| nicht erfüllt | Es wäre möglich, ist aber nicht der Fall. |
| nicht möglich | Keine Verteilung kann oder darf ihn erfüllen: Das Wunschkind ist im anderen Zweig, gehört in eine andere Musikklasse, oder für die beiden ist eine Trennung eingetragen. |
| Name unbekannt | Der Name steht nicht in der Liste, meist ein Tippfehler. |

Ein Wunsch auf den eigenen Namen ist kein Wunsch. Tragen mehrere Kinder denselben Namen, genügt eines von ihnen; ebenso gilt eine Trennung gegenüber allen.

**Alle Quoten zählen nur erfüllbare Wünsche.** Sonst senkte jeder Wunsch über die Musikklassen hinweg eine Zahl, an der keine Verteilung etwas ändern kann. „Ohne Wunschkind" heißt ein Kind, das wenigstens einen erfüllbaren Wunsch hat und mit keinem seiner Wunschkinder zusammensitzt.

## Ablauf der Verteilung

### Phase 0: Fixierte Schüler (Manuelle Zuweisung)
Schüler, die über das Schloss-Symbol (🔒) fixiert wurden, werden vor der Neuverteilung in ihre bisherige Klasse gesetzt. Sie nehmen nicht an der automatischen Zuweisung teil. Wird ein Schüler manuell per Drag & Drop verschoben, wird er automatisch fixiert.

**Hinweis:** Wird die Anzahl der Klassen geändert und existiert die Klasse eines fixierten Schülers nicht mehr, wird die Fixierung automatisch aufgehoben und der Schüler nimmt an der Neuverteilung teil.

### Phase 1: Zyklische Wunschketten & Gegenseitige Wünsche

Das System erkennt geschlossene Wunschketten beliebiger Länge (z. B. A wünscht sich B, B wünscht sich C, C wünscht sich A) sowie gegenseitige Wünsche.

- **Gegenseitige Wünsche:** Auf den Schülerkarten und im Dashboard werden alle Kombinationen von gegenseitigen Wünschen (W1-W1, W1-W2, W2-W1, W2-W2) erkannt und visualisiert.
- **Gruppenbildung:** Für die automatische Verteilung in Phase 1 (unteilbare Gruppen) werden aus Stabilitätsgründen bevorzugt die primären W1-Beziehungen genutzt. Diese Schüler werden als unteilbare Gruppe bevorzugt gemeinsam in eine Klasse zugewiesen.

Bedingungen für eine gemeinsame Zuweisung:
1. **Verfügbarkeit:** Kein Schüler der Kette darf bereits durch eine Fixierung einer anderen Klasse zugewiesen sein.
2. **Schulform:** Alle Schüler der Gruppe müssen für dieselbe Schulform (H oder R) vorgesehen sein.
3. **Trennungen (K.O.-Kriterium):** Es darf sich weder ein Trennungskonflikt innerhalb der Gruppe befinden, noch mit einem bereits fixierten Schüler in der Zielklasse.
4. **Musikprofil (Jahrgang 5):** Alle Kinder der Kette müssen in dieselbe Klasse gehören. Eine Bläserklasse ist ein ganzer Klassenverband, da kann der Freund ohne Instrument nicht mit hinein.
5. **Kapazität & BKU:** Die Zielklasse muss Platz für die ganze Gruppe haben und darf das strenge BKU-Limit (höchstens 15 je R-Klasse) nicht überschreiten.
6. **IB-Kinder der Förderstufe (Jahrgang 5):** Eine Kette mit einem IB-Kind kommt nur in die 05F1. Passen die Freunde dort nicht mehr hinein, löst sie sich auf.

Passt eine Gruppe nirgends als Ganzes hinein, werden ihre Kinder in Phase 2 einzeln verteilt. Die Wünsche zählen dort weiter.

### Phase 2: Struktureller Ausgleich (Punkte-System & Dependency Sorting)
Alle verbliebenen, unverteilten Schüler werden einzeln zugewiesen. Die Reihenfolge der Zuweisung wird durch ein **Dependency Sorting** bestimmt: Zielschüler (Wunschempfänger) werden stets vor den Schülern einsortiert, die sie sich wünschen, damit letztere ihnen in die bereits zugewiesene Klasse „folgen“ können.

Für jede in Frage kommende Klasse wird ein Punktewert berechnet. Die Klasse mit der **niedrigsten Punktzahl** erhält den Zuschlag. Das System summiert folgende Faktoren:

**Harte Regeln.** Jede Stufe wiegt schwerer als alles, was darunter steht, auch wenn eine ganze Klasse auf dasselbe Kind wartet:

| Punkte | Regel |
| --- | --- |
| 1 Billion | **Trennung eines IB-Kindes (nur Förderstufe, Jahrgang 5):** Ein IB-Kind säße neben einem Kind, von dem es getrennt sein soll. Nur das hält ein IB-Kind von der 05F1 fern. |
| 100 Milliarden | **Alle IB-Kinder in die 05F1 (nur Förderstufe, Jahrgang 5):** je IB-Kind, das woanders säße. Diese Festlegung der Schule geht auch vor die Plätze: Reichen sie nicht, wird die 05F1 größer als eingestellt, und das Programm weist darauf hin. |
| 10 Milliarden | **Kapazität:** Die Klasse hätte mehr Kinder als Plätze. Jeder weitere Platz zu viel kostet noch einmal so viel; es lohnt sich also nie, eine Klasse zu überfüllen, um eine andere Regel einzuhalten. Ein IB/FSP-Kind belegt zwei Plätze. In der 05F1 zählt nur, was zu den IB-Kindern noch hinzukommt. |
| 900 / 600 Millionen | **Musikprofil (nur Gymnasium, Jahrgang 5):** Ein Bläserkind säße in der Singklasse (05G2) bzw. in einer gemischten Klasse; für Singkinder gilt dasselbe mit der Bläserklasse (05G1). Ist die Musikklasse voll, weichen überzählige Kinder in eine gemischte aus. |
| 500 Millionen | **Reservierung (nur Gymnasium, Jahrgang 5):** Ein Kind ohne Musikprofil säße in 05G1 oder 05G2. Bei wenigen Musikkindern bleiben diese Klassen deshalb kleiner. |
| 100 Millionen | **Trennung:** Zwei Kinder, die getrennt werden sollen, säßen zusammen. Es zählt jede eingetragene Trennung. Sitzt in jeder Klasse jemand, der im Weg steht, kommt das Kind deshalb dorthin, wo es die wenigsten sind. |
| 10 Millionen | **IB-Kinder bündeln** (Schalter „IB-Kinder auf mehrere Klassen verteilen“ aus): Das Kind säße außerhalb der Sammelklasse. Ist sie voll oder steht dort eine Trennung entgegen, geht es in die nächste. Sammelklasse ist die erste Klasse mit einem IB-Kind. In der Förderstufe gilt stattdessen die Regel ganz oben. |
| 10 Millionen | **Strenges BKU-Limit (nur Realschule):** je BKU-Kind über 15. Ohne den Schalter „Höchstens 15 BKU-Kinder“ sind es 1.000. |

Eine Trennung geht damit vor Bündelung: Bündeln ist eine Frage der Organisation, eine Trennung eine pädagogische Entscheidung. Zusammen bleiben zwei getrennte Kinder nur, wenn die Verteilung nicht anders kann, meist weil beide dasselbe Musikprofil haben oder von Hand in derselben Klasse fixiert sind. Das Programm meldet das mit dem Grund.

**Das gilt bei jedem Gewicht der Wünsche, auch bei „Absolut“.** Dort gehen die Wünsche vor der Mischung der Klassen, aber nicht vor den harten Regeln.

**Wünsche** (Abzug, je nach eingestellter Priorität):

| | Ausgewogen | Bevorzugt | Absolut |
| --- | --- | --- | --- |
| Erstwunsch | 400 | 3.000 | 20.000 |
| Zweitwunsch | 150 | 1.000 | 8.000 |
| Drittwunsch | 60 | 400 | 3.000 |

Ist der Erstwunsch nicht möglich, zählt der Zweitwunsch so viel wie ein Erstwunsch.

**Weiche Mischung:**
- **IB-Kinder aufteilen** (Schalter „IB-Kinder auf mehrere Klassen verteilen“ an): +1.000 je IB-Kind, das schon in der Klasse sitzt. Mit jedem weiteren wird die Klasse also teurer.
- **05F1 klein halten (nur Jahrgang 5, Schalter „aufteilen" aus):** +5.000 für ein Kind ohne Förderschwerpunkt in der 05F1. Beim Aufteilen ist sie eine Klasse wie jede andere.
- **Kleine Grundschulgruppen (nur Jahrgang 5):** Kommen höchstens vier Kinder eines Zweigs von derselben Grundschule, gibt es −1.000 je Kind dieser Schule, das schon in der Klasse sitzt.
- **Klassengröße:** +10 je belegtem Platz.
- **Geschlecht:** 30 Punkte, wachsend mit dem Quadrat des Unterschieds zwischen Jungen und Mädchen.
- **Spanisch (nur Realschule):** 50 Punkte, wachsend mit dem Quadrat der Abweichung vom Durchschnitt.

### Phase 3: Nachoptimierung

Das Zuteilen geht Kind für Kind vor und nimmt nichts zurück. Deshalb wird das beste Ergebnis anschließend im Ganzen verbessert: Für jeden Zweig werden einige hunderttausend Mal Kinder versetzt oder getauscht, die Hälfte davon gezielt in die Klasse eines Wunschkindes. Oft kommt ein Freund gleich mit, einzeln verlöre ihn das Kind erst. Am Anfang bleiben auch Züge bestehen, die das Ergebnis etwas verschlechtern, später nur noch Verbesserungen („simulierte Abkühlung"). Eine Freundesgruppe zusammenzuführen braucht oft zwei Umzüge, von denen der erste allein ungünstig aussieht.

Das geschieht in zwei Stufen:
1. **Die harten Regeln:** Zuerst ziehen nur die IB/FSP-Kinder um und alle, die in einer fremden Musikklasse sitzen, danach einmal alle Kinder. Weil ein IB/FSP-Kind zwei Plätze belegt, tauscht es auch gegen zwei andere Kinder. Hier entscheidet sich, wie viele Klassen eine Förderung brauchen.
2. **Wünsche und Mischung:** Danach sind alle Kinder an der Reihe.

**Bündeln kostet Wünsche.** Jedes IB-Kind belegt zwei Plätze, die gemeinsame Klasse ist also schnell voll, und für Freunde ohne Förderschwerpunkt bleibt dort kaum Platz. Das ist der Preis dafür, dass die Förderung an einem Ort stattfindet.

Das Ergebnis ist nie schlechter als die Vorlage. Fixierte Kinder bleiben sitzen, und wer nur einen Zweig neu würfelt, verändert den anderen nicht.

In der **Gesamtbewertung** kommen Punkte hinzu, die erst im Überblick entstehen:
- **Kein Kind ohne Wunschkind:** Ein Kind, das mit keinem seiner erreichbaren Wunschkinder zusammensitzt, kostet so viel, wie Erst- und Zweitwunsch zusammen bringen. Ohne diesen Aufschlag stünde ein Kind mit zwei erfüllten Wünschen neben einem ganz ohne besser da als zwei Kinder mit je einem.
- **IB-Kinder bündeln:** 10 Millionen je weiterer Klasse, in der IB-Kinder sitzen, dazu 1.000 je Kind außerhalb der größten Gruppe. Entscheidend ist also, wie viele Klassen eine Förderung brauchen. In der Förderstufe ist die 05F1 immer eine davon, und statt der 1.000 zählen 100 Milliarden je Kind außerhalb von ihr.
- **Gleich große Klassen:** 100 Punkte mal Summe der quadrierten Abweichungen vom Durchschnitt.

## Manuelle Verschiebung

Beim Verschieben von Schülern per Drag & Drop gelten folgende Regeln:
- **Schulform-Prüfung:** R-Schüler (Realschule bzw. Gymnasium im J5-Profil) können nur in R-Klassen (bzw. G-Klassen) und H-Schüler (Hauptschule bzw. Förderklasse im J5-Profil) nur in H-Klassen (bzw. F-Klassen) verschoben werden. Bei einem Verstoß wird eine Fehlermeldung angezeigt.
- **Automatische Fixierung:** Manuell verschobene Schüler werden automatisch fixiert (🔒), damit sie bei einem anschließenden „Neu würfeln“ nicht verloren gehen.

In der Übersicht lässt sich ein Kind auch anklicken. Das Programm nennt dann für jede andere Klasse des Zweigs, wie sich die Zahl der erfüllten Wünsche und der Kinder ohne Wunschkind änderte, und ordnet sie nach derselben Bewertung wie oben. Ist eine Klasse voll, schlägt es den günstigsten Tausch vor. Beim Tausch werden beide Kinder fixiert; ein Schritt „Rückgängig" nimmt ihn zurück.

## Mehrere Würfe vergleichen

Jedes „Neu würfeln" ergibt eine etwas andere Einteilung. Die letzten fünf je Zweig bleiben erhalten und lassen sich in der Übersicht mit ihrer Wunschquote vergleichen und zurückholen, samt allem, was daran von Hand geändert wurde. Ein neuer Import, das Laden einer Projektdatei und „Plan löschen" verwerfen sie; gespeichert wird nur die angezeigte Einteilung.

## Technische Hinweise

- **CSV-Import & Dynamische Header:** Das System liest die erste Zeile der CSV-Datei aus und sucht case-insensitive (unabhängig von Groß-/Kleinschreibung) nach Schlüsselbegriffen. Die Spalten können eine beliebige Reihenfolge haben. Erkannt werden Wünsche (z. B. `Wunsch 1 (Nachname)`, `Wunsch 1 (Vorname)`, `Freund 1`), Trennungen (z. B. `Darf nicht mit 1 (Nachname)`, `Trennung 1`, `Getrennt von`) und Inklusion/IB (z. B. `IB bleiben zusammen`, `FSP`, `Inklusionsbedarf`). Sagt eine Überschrift nichts aus, wird die übliche Reihenfolge angenommen und beim Einlesen nachgefragt.
- **Excel-Kompatibilität:** Deutsche Excel-Wahrheitswerte (`WAHR`, `W`, `V` für Häkchen) werden beim Import automatisch erkannt und als `true` ausgewertet.
- **CSV-Formel-Injektion (Sicherheitsschutz):** Felder, die mit den Zeichen `=`, `+`, `-` oder `@` beginnen, bekommen beim Export einen Tabulator vorangestellt. Sonst führte Microsoft Excel sie beim Öffnen als Formel aus. Beim erneuten Einlesen fällt er wieder weg.
- **UTF-8 Support & BOM:** Unterstützt sowohl UTF-8 als auch Windows-1252 (ANSI/Latin1) beim Import. Der CSV-Export erfolgt standardmäßig in UTF-8 inklusive BOM (Byte Order Mark), damit Microsoft Excel die Sonderzeichen und Umlaute beim Öffnen direkt korrekt darstellt.
- **Erhalt der Originalspalten:** Die genauen Originaldaten jeder Zeile sowie alle zusätzlichen Spalten werden beim Import zwischengespeichert und beim Export unverändert beibehalten. Lediglich am Ende wird die neu zugewiesene Klasse als Spalte angehängt.
- **Klassenanzahl:** Minimum 1, Maximum 10 Klassen pro Schulform.
- **Geschlechts-Erkennung:** Falls die CSV-Spalte für das Geschlecht leer ist, wird anhand des letzten Buchstabens des Vornamens geschätzt (Endung auf a, e, i, y → W, sonst M). Diese Heuristik ist unzuverlässig und sollte durch korrekte Daten in der CSV ersetzt werden.
