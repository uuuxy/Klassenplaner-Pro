# Angaben für Schulleitung, Datenschutz und Personalrat

Der Klassenplaner Pro hilft beim Einteilen neuer Klassen in den Jahrgängen 5 und 7. In der
Serverfassung arbeiten mehrere Lehrkräfte gleichzeitig an einem Plan. Dieses Blatt sagt, welche Daten
dabei gespeichert werden, wer sie sieht und was die Schule festlegt, bevor echte Kinder darin stehen.
Eine rechtliche Prüfung ersetzt es nicht.

## Das Wichtigste

- Alle Daten liegen auf dem Server, den die Schule dafür bestimmt. Das Programm schickt nichts ins
  Internet und benutzt keinen fremden Dienst.
- Hinein kommt nur, wer ein Schulkonto und im Programm eine Rolle hat, und nur von Rechnern, die die
  Schule zulässt.
- Das Programm macht einen Vorschlag, entscheiden müssen Menschen: Jedes Kind lässt sich von Hand
  umsetzen. Künstliche Intelligenz ist nicht beteiligt. Das Programm probiert viele Einteilungen durch
  und bewertet sie nach festen Regeln, die öffentlich nachzulesen sind.
- Den Plan löscht das Programm nie von selbst. Dafür braucht die Schule einen Termin.
- Der Quelltext ist öffentlich: <https://github.com/uuuxy/Klassenplaner-Pro>. Der Urheber hat keinen
  Zugriff auf Daten der Schule.

## Daten der Kinder

| Angabe | Wozu |
| --- | --- |
| Name, Geschlecht, bisherige Klasse, Schulzweig | Grundlage der Einteilung |
| Wunschkinder und Kinder, die getrennt werden sollen | Freundschaften und Konflikte beachten |
| Förderschwerpunkt (IB) | Das Kind zählt für zwei Plätze. |
| Jahrgang 5: Grundschule, Empfehlung, Bläser- oder Singklasse | gemeinsam einteilen |
| Jahrgang 7: Bekenntnisunterricht (BKU), Spanisch | gleichmäßig verteilen |
| neue Klasse | das Ergebnis |

**Zwei Angaben sind besonders heikel.** Der Bekenntnisunterricht lässt auf die Religion schließen, der
Förderschwerpunkt womöglich auf die Gesundheit. Solche Daten schützt Art. 9 DSGVO besonders. Fehlt eine
der beiden Spalten, arbeitet das Programm trotzdem und achtet bei der Einteilung nicht darauf.

**Die Schülerliste wird vollständig gespeichert,** auch mit Spalten, die das Programm nicht braucht, etwa
Geburtsdatum oder Bemerkungen. Beim Export kommen sie wieder heraus. Nur Anschrift, Telefon und E-Mail
fallen beim Einlesen weg, erkannt an der Überschrift der Spalte. Die Liste sollte deshalb nur enthalten,
was gebraucht wird.

## Daten des Kollegiums

- **Rollen:** Anmeldename, Name und Rolle aller, die mitarbeiten dürfen.
- **Verlauf:** wer wann was geändert hat, mit dem alten und dem neuen Wert. Ihn sehen alle, die den Plan
  öffnen dürfen. Er ist dazu da, Änderungen nachzuvollziehen und einen früheren Plan zurückzuholen.
  Er zeigt aber auch, wer wann gearbeitet hat, und gehört deshalb in das Gespräch mit dem Personalrat.
- **Anwesenheit:** Oben im Fenster steht, wer gerade am selben Plan arbeitet. Das wird nicht gespeichert.

Passwörter speichert das Programm nicht. Es gibt sie verschlüsselt an den Verzeichnisdienst der Schule
weiter, der sie prüft. Auch wer sich wann anmeldet, hält es nicht fest. Der Webserver, der davorsteht,
führt womöglich ein eigenes Protokoll mit den Adressen der Rechner.

## Wer was darf

| Rolle | Jahrgang 5 | Jahrgang 7 |
| --- | --- | --- |
| Klassenleitung der 6 | – | alles |
| Unterstufenleitung | alles | – |
| Schulleitung, Admin | alles | alles |
| Sekretariat | Schülerliste pflegen, Einteilung ansehen | Schülerliste pflegen, Einteilung ansehen |

Schulleitung und Admin vergeben außerdem die Rollen. Wer keine Rolle hat, sieht nichts. Wird eine Rolle
entzogen, gilt das sofort, auch in Fenstern, die noch offen sind.

Unabhängig davon kann alles lesen, wer den Server verwaltet oder an seine Sicherungen kommt. Die Dateien
liegen dort unverschlüsselt.

## Schutz

- Die Verbindungen zum Browser und zum Verzeichnisdienst sind verschlüsselt. Ohne Verschlüsselung ist
  keine Anmeldung möglich.
- Nach fünf falschen Passwörtern ist die Anmeldung für dieses Konto 15 Minuten lang gesperrt.
- Eine Anmeldung endet mit „Abmelden“, sonst spätestens nach zwölf Stunden.
- Im Browser bleiben keine Daten der Kinder zurück. Was jemand druckt oder als Datei speichert, etwa die
  Klassenlisten für Excel oder die Liste für LUSD und LANIS, liegt danach außerhalb des Programms.

## Löschen

„Plan für alle löschen“ im Menü entfernt Kinder, Einteilung, Verlauf und frühere Pläne vom Server. Die
Rollen bleiben, bis sie jemand entfernt. Beim Laden einer neuen Liste bleiben bis zu drei frühere Pläne
liegen, damit sie sich zurückholen lassen.

**Tagesstände** gibt es nur, wenn die Schule sie einschaltet. Der Server legt dann vor der ersten Änderung
eines Tages den Plan so beiseite, wie er am letzten Arbeitstag war, und löscht ihn nach so vielen Tagen, wie
die Schule festlegt. Ein Kind, das jemand aus dem Plan entfernt, steht darin bis dahin weiter. „Plan für alle
löschen“ entfernt auch die Tagesstände sofort.

In den Sicherungen des Servers und in ausgegebenen Dateien steht alles weiter, bis auch sie gelöscht
werden.

## Was die Schule festlegt

| Frage | Antwort |
| --- | --- |
| Wer ist verantwortlich? Meist ist es die Schulleitung. | |
| Welche Rechtsgrundlage gilt? Meist ist es das Schulgesetz des Landes. | |
| Welche Spalten kommen in die Liste? Braucht es BKU und Förderschwerpunkt? | |
| Wer bekommt welche Rolle, und wer ist Admin? | |
| Wo steht der Server, und wer verwaltet ihn? Ist es nicht die Schule selbst, braucht es einen Vertrag zur Auftragsverarbeitung (Art. 28 DSGVO). | |
| Wann wird der Plan gelöscht? Vorschlag: sobald die neuen Klassen in der Schulverwaltung eingetragen sind. | |
| Hebt der Server Tagesstände auf, damit sich ein Versehen vom Vortag beheben lässt, und wie lange? Ohne Angabe hebt er keine auf. Vorschlag: 14 Tage. | |
| Wo liegen die Sicherungen, und wann werden sie gelöscht? | |
| Ist der Personalrat wegen des Verlaufs zu beteiligen? | |
| Ist eine Datenschutz-Folgenabschätzung nötig (Art. 35 DSGVO)? | |
| Steht das Programm im Verzeichnis der Verarbeitungstätigkeiten (Art. 30 DSGVO)? Sind Eltern und Kollegium informiert (Art. 13 DSGVO)? | |

## Ohne Server

Die Einzeldatei kommt ohne Server aus. Dann liegen die Daten nur im Browser eines einzigen Rechners. Es
gibt weder Anmeldung noch Verlauf, und „Plan löschen“ im Menü entfernt alles.
