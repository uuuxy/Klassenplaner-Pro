/**
 * Erfindet einen Jahrgang als CSV, wie ihn der Import erwartet: für den Probebetrieb der
 * Serverfassung und für `scripts/testdaten.mjs`.
 *
 * Echte Schülerdaten gehören aus Datenschutzgründen nicht ins Repository. Dieser Datensatz ist frei
 * erfunden, aber so gebaut, dass die interessanten Fälle vorkommen: gegenseitige Wünsche, Wünsche
 * über die Zweiggrenze, Trennungen, Musikprofile oder BKU und Spanisch, Förderschwerpunkte und zwei
 * Tippfehler für die Namensauflösung.
 */

// Namen mit Absicht quer durch die üblichen Herkünfte einer deutschen Schule —
// auch, damit die latin-ext-Zeichen (ć, š, ž, ı, ő) im Schriftbild geprüft werden.
const NACHNAMEN = ['Müller', 'Schmidt', 'Schneider', 'Fischer', 'Weber', 'Meyer', 'Wagner', 'Becker', 'Schulz', 'Hoffmann', 'Schäfer', 'Koch', 'Bauer', 'Richter', 'Klein', 'Wolf', 'Schröder', 'Neumann', 'Braun', 'Werner', 'Yılmaz', 'Kaya', 'Demir', 'Şahin', 'Öztürk', 'Nowak', 'Kowalski', 'Đukić', 'Petrović', 'Horváth', 'Nagy', 'Popescu', 'Bergmann', 'Krüger', 'Hartmann', 'Lange', 'Schmitt', 'Vogel', 'Friedrich', 'Keller'];
const VORNAMEN_M = ['Leon', 'Paul', 'Ben', 'Elias', 'Noah', 'Luis', 'Finn', 'Felix', 'Jonas', 'Emil', 'Mert', 'Emir', 'Luka', 'Mateo', 'Anton', 'Jakob', 'Theo', 'Moritz', 'Oskar', 'Tim'];
const VORNAMEN_W = ['Emma', 'Mia', 'Hannah', 'Sofia', 'Lina', 'Ella', 'Marie', 'Lena', 'Clara', 'Ida', 'Zeynep', 'Elif', 'Ana', 'Lara', 'Nele', 'Frieda', 'Johanna', 'Charlotte', 'Mathilda', 'Greta'];
const GRUNDSCHULEN = ['GS Amselweg', 'GS Lindenhof', 'GS Am Berg', 'Mustertal-Schule', 'GS Nordstadt', 'GS Talblick'];

const WUENSCHE = ['Wunsch 1 Nachname', 'Wunsch 1 Vorname', 'Wunsch 2 Nachname', 'Wunsch 2 Vorname', 'Trennung 1 Nachname', 'Trennung 1 Vorname'];
const KOPF = {
    j5: ['Nachname', 'Vorname', 'Geschlecht', 'Bisherige Klasse', ...WUENSCHE, 'Grundschule', 'FSP', 'Bläserklasse', 'Singklasse', 'Schulform', 'Bemerkung'],
    j7: ['Nachname', 'Vorname', 'Geschlecht', 'Bisherige Klasse', ...WUENSCHE, 'FSP', 'BKU', 'Spanisch', 'Schulform', 'Bemerkung']
};

export function erfundeneListe(jahrgang: 'j5' | 'j7', anzahl: number): string {
    // Fester Zufall: derselbe Aufruf liefert denselben Datensatz, sonst wäre ein
    // Vorher-Nachher-Vergleich von Screenshots wertlos.
    let saat = 20260815;
    const zufall = () => ((saat = (saat * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    const waehle = <T>(a: T[]) => a[Math.floor(zufall() * a.length)];
    const j5 = jahrgang === 'j5';
    const [oben, unten] = j5 ? ['Gym', 'Fö'] : ['R', 'H'];

    const kinder: Record<string, string>[] = [];
    const vergeben = new Set<string>();
    for (let i = 0; i < anzahl; i++) {
        const maennlich = zufall() < 0.5;
        let nachname, vorname;
        do {
            nachname = waehle(NACHNAMEN);
            vorname = waehle(maennlich ? VORNAMEN_M : VORNAMEN_W);
        } while (vergeben.has(nachname + ',' + vorname));
        vergeben.add(nachname + ',' + vorname);
        kinder.push({
            Nachname: nachname, Vorname: vorname, Geschlecht: maennlich ? 'm' : 'w',
            'Bisherige Klasse': waehle(j5 ? ['4a', '4b', '4c', '4d'] : ['6a', '6b', '6c', '6d', '6e']),
            Grundschule: waehle(GRUNDSCHULEN),
            Schulform: zufall() < (j5 ? 0.21 : 0.35) ? unten : oben
        });
    }

    for (const s of kinder) {
        const istOben = s.Schulform === oben;
        if (!istOben && zufall() < (j5 ? 0.5 : 0.2)) s.FSP = 'x';
        if (istOben && zufall() < 0.06) s.FSP = 'x';
        if (j5) {
            if (istOben && zufall() < 0.14) s['Bläserklasse'] = 'x';
            else if (istOben && zufall() < 0.12) s.Singklasse = 'x';
        } else if (istOben) {
            if (zufall() < 0.3) s.BKU = 'x';
            if (zufall() < 0.4) s.Spanisch = 'x';
        }
        if (zufall() < 0.08) s.Bemerkung = waehle(['Sitzt gerne vorne', 'Braucht Nachteilsausgleich', 'Geschwisterkind in 7b', 'Fährt Bus, kommt selten pünktlich']);
    }

    const setze = (s: Record<string, string>, feld: string, ziel: Record<string, string> | undefined) => {
        if (!ziel || ziel === s) return;
        s[feld + ' Nachname'] = ziel.Nachname;
        s[feld + ' Vorname'] = ziel.Vorname;
    };
    for (const s of kinder) {
        const gleicherZweig = kinder.filter(a => a !== s && a.Schulform === s.Schulform);
        const alle = kinder.filter(a => a !== s);
        // Ein Zehntel der Erstwünsche zeigt absichtlich in den anderen Zweig — dieser
        // Fall ist unerfüllbar und soll in der Auswertung als solcher auftauchen.
        if (zufall() < 0.92) setze(s, 'Wunsch 1', waehle(zufall() < 0.9 ? gleicherZweig : alle));
        if (zufall() < 0.7) setze(s, 'Wunsch 2', waehle(gleicherZweig));
        if (zufall() < 0.12) setze(s, 'Trennung 1', waehle(gleicherZweig));
    }
    // Gegenseitige Wünsche kommen sonst kaum zustande, sind aber der Fall, den der
    // Algorithmus am ehesten erfüllen können muss.
    for (let i = 0; i < 12; i++) {
        const a = waehle(kinder);
        const b = waehle(kinder.filter(p => p !== a && p.Schulform === a.Schulform));
        if (!b) continue;
        setze(a, 'Wunsch 1', b);
        setze(b, 'Wunsch 1', a);
    }
    // Zwei Tippfehler für die Namensauflösung und die Warnung "unbekannter Wunsch".
    setze(kinder[3], 'Wunsch 1', { Nachname: 'Schmitd', Vorname: 'Pual' });
    setze(kinder[17], 'Wunsch 2', { Nachname: 'Wagnre', Vorname: 'Lenna' });

    const zeilen = kinder.map(s => KOPF[jahrgang].map(spalte => s[spalte] ?? ''));
    // BOM voran, damit Excel die Umlaute richtig liest.
    return '\uFEFF' + [KOPF[jahrgang], ...zeilen].map(r => r.join(';')).join('\r\n');
}
