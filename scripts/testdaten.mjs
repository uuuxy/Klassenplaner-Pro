/**
 * Erzeugt einen realistischen Jahrgang als CSV, wie ihn der Import erwartet.
 *
 * Gedacht zum Ausprobieren der App von Hand und für den Durchlauf in
 * scripts/durchlauf.mjs. Echte Schülerdaten gehören aus Datenschutzgründen nicht
 * ins Repository — dieser Datensatz ist frei erfunden, aber so gebaut, dass die
 * interessanten Fälle vorkommen: gegenseitige Wünsche, Wünsche über die Zweiggrenze,
 * Trennungen, Musikprofile, Förderschwerpunkte und zwei Tippfehler für die
 * Namensauflösung.
 *
 * Aufruf:  node scripts/testdaten.mjs [zieldatei.csv] [anzahl]
 */
import fs from 'node:fs';

const ZIEL = process.argv[2] ?? 'testdaten-jahrgang5.csv';
const ANZAHL = Number(process.argv[3] ?? 78);

// Fester Zufall: derselbe Aufruf liefert denselben Datensatz, sonst wäre ein
// Vorher-Nachher-Vergleich von Screenshots wertlos.
let saat = 20260815;
const zufall = () => ((saat = (saat * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const waehle = (a) => a[Math.floor(zufall() * a.length)];

// Namen mit Absicht quer durch die üblichen Herkünfte einer deutschen Schule —
// auch, damit die latin-ext-Zeichen (ć, š, ž, ı, ő) im Schriftbild geprüft werden.
const NACHNAMEN = ['Müller', 'Schmidt', 'Schneider', 'Fischer', 'Weber', 'Meyer', 'Wagner', 'Becker', 'Schulz', 'Hoffmann', 'Schäfer', 'Koch', 'Bauer', 'Richter', 'Klein', 'Wolf', 'Schröder', 'Neumann', 'Braun', 'Werner', 'Yılmaz', 'Kaya', 'Demir', 'Şahin', 'Öztürk', 'Nowak', 'Kowalski', 'Đukić', 'Petrović', 'Horváth', 'Nagy', 'Popescu', 'Bergmann', 'Krüger', 'Hartmann', 'Lange', 'Schmitt', 'Vogel', 'Friedrich', 'Keller'];
const VORNAMEN_M = ['Leon', 'Paul', 'Ben', 'Elias', 'Noah', 'Luis', 'Finn', 'Felix', 'Jonas', 'Emil', 'Mert', 'Emir', 'Luka', 'Mateo', 'Anton', 'Jakob', 'Theo', 'Moritz', 'Oskar', 'Tim'];
const VORNAMEN_W = ['Emma', 'Mia', 'Hannah', 'Sofia', 'Lina', 'Ella', 'Marie', 'Lena', 'Clara', 'Ida', 'Zeynep', 'Elif', 'Ana', 'Lara', 'Nele', 'Frieda', 'Johanna', 'Charlotte', 'Mathilda', 'Greta'];
const GRUNDSCHULEN = ['GS Amselweg', 'GS Lindenhof', 'GS Am Berg', 'Mustertal-Schule', 'GS Nordstadt', 'GS Talblick'];

const schueler = [];
const vergeben = new Set();
for (let i = 0; i < ANZAHL; i++) {
    const maennlich = zufall() < 0.5;
    let nachname, vorname;
    do {
        nachname = waehle(NACHNAMEN);
        vorname = waehle(maennlich ? VORNAMEN_M : VORNAMEN_W);
    } while (vergeben.has(nachname + ',' + vorname));
    vergeben.add(nachname + ',' + vorname);
    schueler.push({
        nachname, vorname,
        geschlecht: maennlich ? 'm' : 'w',
        alteKlasse: waehle(['4a', '4b', '4c', '4d']),
        grundschule: waehle(GRUNDSCHULEN),
        schulform: zufall() < 0.21 ? 'Fö' : 'Gym',
        fsp: '', blaeser: '', sing: '', bemerkung: '',
        w1: '', w1v: '', w2: '', w2v: '', d1: '', d1v: ''
    });
}

for (const s of schueler) {
    if (s.schulform === 'Fö' && zufall() < 0.5) s.fsp = 'x';
    if (s.schulform === 'Gym' && zufall() < 0.06) s.fsp = 'x';
    if (s.schulform === 'Gym' && zufall() < 0.14) s.blaeser = 'x';
    else if (s.schulform === 'Gym' && zufall() < 0.12) s.sing = 'x';
    if (zufall() < 0.08) s.bemerkung = waehle(['Sitzt gerne vorne', 'Braucht Nachteilsausgleich', 'Geschwisterkind in 7b', 'Fährt Bus, kommt selten pünktlich']);
}

const setzeWunsch = (s, feld, feldVorname, kandidaten) => {
    const ziel = waehle(kandidaten);
    if (!ziel || ziel === s) return;
    s[feld] = ziel.nachname;
    s[feldVorname] = ziel.vorname;
};
for (const s of schueler) {
    const gleicherZweig = schueler.filter(a => a !== s && a.schulform === s.schulform);
    const alle = schueler.filter(a => a !== s);
    // Ein Zehntel der Erstwünsche zeigt absichtlich in den anderen Zweig — dieser
    // Fall ist unerfüllbar und soll in der Auswertung als solcher auftauchen.
    if (zufall() < 0.92) setzeWunsch(s, 'w1', 'w1v', zufall() < 0.9 ? gleicherZweig : alle);
    if (zufall() < 0.7) setzeWunsch(s, 'w2', 'w2v', gleicherZweig);
    if (zufall() < 0.12) setzeWunsch(s, 'd1', 'd1v', gleicherZweig);
}
// Gegenseitige Wünsche kommen sonst kaum zustande, sind aber der Fall, den der
// Algorithmus am ehesten erfüllen können muss.
for (let i = 0; i < 12; i++) {
    const a = waehle(schueler);
    const b = waehle(schueler.filter(p => p !== a && p.schulform === a.schulform));
    if (!b) continue;
    a.w1 = b.nachname; a.w1v = b.vorname;
    b.w1 = a.nachname; b.w1v = a.vorname;
}
// Zwei Tippfehler für die Namensauflösung und die Warnung "unbekannter Wunsch".
schueler[3].w1 = 'Schmitd'; schueler[3].w1v = 'Pual';
schueler[17].w2 = 'Wagnre'; schueler[17].w2v = 'Lenna';

const KOPF = ['Nachname', 'Vorname', 'Geschlecht', 'Bisherige Klasse', 'Wunsch 1 Nachname', 'Wunsch 1 Vorname', 'Wunsch 2 Nachname', 'Wunsch 2 Vorname', 'Trennung 1 Nachname', 'Trennung 1 Vorname', 'Grundschule', 'FSP', 'Bläserklasse', 'Singklasse', 'Schulform', 'Bemerkung'];
const zeilen = schueler.map(s => [s.nachname, s.vorname, s.geschlecht, s.alteKlasse, s.w1, s.w1v, s.w2, s.w2v, s.d1, s.d1v, s.grundschule, s.fsp, s.blaeser, s.sing, s.schulform, s.bemerkung]);

// BOM voran, damit Excel die Umlaute richtig liest.
fs.writeFileSync(ZIEL, '﻿' + [KOPF, ...zeilen].map(r => r.join(';')).join('\r\n'), 'utf8');

const zaehle = (pruef) => schueler.filter(pruef).length;
console.log(`${ZIEL}: ${schueler.length} Schüler — Gym ${zaehle(s => s.schulform === 'Gym')}, Fö ${zaehle(s => s.schulform === 'Fö')}, FSP ${zaehle(s => s.fsp)}, Bläser ${zaehle(s => s.blaeser)}, Sing ${zaehle(s => s.sing)}`);
