import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { listeAlsCsv, spaltenDerListe } from '../ausgabe';
import { parseCSVRows } from '../parser/csvParser';
import { domainState } from './index';

/**
 * Aktualisieren mit zufälligen Listen. Einzelne Fälle zu prüfen reichte hier nicht: Namensvettern verschmolzen, wer den
 * Zweig wechselte, blieb in der alten Klasse, und die Ausgabe zeigte weiter den alten Stand. Gemeldet hat das Programm
 * jedes Mal Erfolg.
 */
type Zeile = [nachname: string, vorname: string, geschlecht: string, klasse: string, zweig: string, bemerkung: string];

const KOPF = ['Nachname', 'Vorname', 'Geschlecht', 'Klasse', 'Schulform', 'Bemerkung'];
const alsDatei = (liste: string[][], kopf = KOPF) => new TextEncoder().encode([kopf, ...liste].map(z => z.join(';')).join('\n')).buffer as ArrayBuffer;

/** Zufall, der bei jedem Lauf derselbe ist. */
function wuerfel(z: number) {
    const zufall = (bis: number) => Math.floor(((z = (z * 48271) % 2147483647) / 2147483647) * bis);
    return { zufall, eins: <T>(aus: readonly T[]) => aus[zufall(aus.length)] };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

it('hält bei jeder neuen Liste Plan, Klassen und Ausgabe zusammen', async () => {
    const { zufall, eins } = wuerfel(4711);
    // Wenige Namen, damit sich oft zwei Kinder einen teilen.
    const neuesKind = (): Zeile => [
        eins(['Ahorn', 'Birke', 'Eiche', 'Linde', 'Şahin']), eins(['Mia', 'Tom', 'Lea', 'Max']), eins(['m', 'w']),
        eins(['6a', '6b', '6c']), eins(['R', 'R', 'H', '']), eins(['', 'kommt später', 'Bus, Linie 3'])
    ];

    for (let lauf = 0; lauf < 12; lauf++) {
        domainState.leere();
        domainState.selectProfile('j7');
        let liste = Array.from({ length: 12 + zufall(12) }, neuesKind);
        domainState.importCSVFromBuffer(alsDatei(liste));
        await vi.runAllTimersAsync();

        for (let mal = 0; mal < 5; mal++) {
            for (const s of domainState.rawStudentsData) if (s.zugewiesenZu && zufall(3) === 0) s.isLocked = true;
            const davor = domainState.rawStudentsData.map(s => ({ ...s }));

            liste = liste.filter(() => zufall(12) > 0).map(alt => {
                const neu: Zeile = [...alt];
                if (zufall(5) === 0) {
                    const feld = 1 + zufall(5);
                    neu[feld] = neuesKind()[feld];
                }
                return neu;
            });
            for (let n = zufall(3); n > 0; n--) liste.splice(zufall(liste.length + 1), 0, neuesKind());
            domainState.smartSyncCSVFromBuffer(alsDatei(liste));

            const kinder = domainState.rawStudentsData;
            expect(kinder.map(s => [s.nachname, s.vorname]), 'genau die Kinder der Liste').toEqual(liste.map(k => [k[0], k[1]]));
            expect(new Set(kinder.map(s => s.id)).size, 'jede Nummer einmal').toBe(kinder.length);
            for (const s of kinder) {
                const klasse = domainState.klassen.find(k => k.name === s.zugewiesenZu);
                expect(klasse?.typ ?? 'schwebend', `Klasse von ${s.fullname}`).toBe(s.schulform);
            }
            expect(domainState.klassen.flatMap(k => k.mitglieder.map(s => `${s.id} ${k.name}`)).sort(), 'jedes Kind sitzt einmal')
                .toEqual(kinder.filter(s => s.zugewiesenZu).map(s => `${s.id} ${s.zugewiesenZu}`).sort());
            for (const alt of davor) {
                const jetzt = kinder.find(s => s.id === alt.id);
                if (jetzt?.schulform === alt.schulform) {
                    expect([jetzt.zugewiesenZu, jetzt.isLocked], `Platz von ${alt.fullname}`).toEqual([alt.zugewiesenZu, alt.isLocked]);
                }
            }
            const sortiert = (zeilen: string[][]) => zeilen.map(k => k.join('|')).sort();
            expect(sortiert(parseCSVRows(listeAlsCsv(spaltenDerListe()), ';').slice(1)), 'Ausgabe').toEqual(sortiert(liste));

            if (zufall(4) === 0) {
                domainState.undo();
                expect(domainState.rawStudentsData.map(s => [s.id, s.zugewiesenZu, s.alteKlasse])).toEqual(davor.map(s => [s.id, s.zugewiesenZu, s.alteKlasse]));
                domainState.redo();
            }
        }
    }
});

it('lässt von Hand Eingetragenes stehen, bis die Liste selbst etwas anderes sagt', async () => {
    const { zufall, eins } = wuerfel(815);
    /** Überschrift, Angabe am Kind, mögliche Zellen und was eine davon bedeutet. */
    const wort = (z: string) => z, kreuz = (z: string) => z === 'x';
    const SPALTEN = [
        ['Klasse', 'alteKlasse', ['', '6a', '6b', '6c'], wort], ['Wunsch 1', 'rawW1', ['', 'Birke Tom', 'Eiche Lea'], wort],
        ['BKU', 'bku', ['', 'x'], kreuz], ['IB', 'hasFSP', ['', 'x'], kreuz], ['Grundschule', 'grundschule', ['', 'Nord', 'Süd'], wort]
    ] as const;
    type Kind = { name: string; nummer: number; zellen: string[]; zuletzt: string[]; plan: (string | boolean)[]; heisst: string };
    let nummer = 0;
    const neuesKind = (): Kind => {
        const zellen = SPALTEN.map(([, , werte]) => eins<string>(werte)), name = `Kind${++nummer}`;
        return { name, nummer, zellen, zuletzt: zellen, plan: zellen.map((z, i) => SPALTEN[i][3](z)), heisst: name };
    };
    const lies = (kinder: Kind[], da: number[]) => alsDatei(
        kinder.map(k => [k.name, `V${k.nummer}`, 'w', 'R', ...da.map(i => k.zellen[i])]), ['Nachname', 'Vorname', 'Geschlecht', 'Schulform', ...da.map(i => SPALTEN[i][0])]
    );
    const alle = SPALTEN.map((_, i) => i);

    for (let lauf = 0; lauf < 6; lauf++) {
        domainState.leere();
        domainState.selectProfile('j7');
        let kinder = Array.from({ length: 15 }, neuesKind);
        domainState.importCSVFromBuffer(lies(kinder, alle));
        await vi.runAllTimersAsync();

        for (let mal = 0; mal < 8; mal++) {
            const imPlan = (k: Kind) => domainState.rawStudentsData.find(s => s.vorname === `V${k.nummer}`)!;
            for (const k of kinder.filter(() => zufall(3) === 0)) {
                const i = zufall(SPALTEN.length), [, angabe, werte, bedeutet] = SPALTEN[i];
                k.plan[i] = bedeutet(eins<string>(werte));
                domainState.updateStudent(imPlan(k).id, { [angabe === 'rawW1' ? 'w1' : angabe]: k.plan[i] });
                if (zufall(4) === 0) domainState.updateStudent(imPlan(k).id, { nachname: k.heisst = `Anders${k.nummer}` });
            }

            // Mal fehlt der neuen Liste eine Spalte, mal steht in einer Zelle etwas anderes, mal ist jemand weg oder neu.
            const da = alle.filter(() => zufall(6) > 0);
            kinder = [...kinder.filter(() => zufall(15) > 0), ...Array.from({ length: zufall(3) }, neuesKind)].sort(() => zufall(3) - 1);
            for (const k of kinder) {
                k.zellen = k.zellen.map((z, i) => (zufall(6) === 0 ? eins<string>(SPALTEN[i][2]) : z));
                for (const i of alle) {
                    const istNeu = !imPlan(k), zelle = da.includes(i) ? k.zellen[i] : '';
                    if (istNeu || (da.includes(i) && zelle !== k.zuletzt[i])) k.plan[i] = SPALTEN[i][3](zelle);
                }
                k.zuletzt = alle.map(i => (da.includes(i) ? k.zellen[i] : ''));
            }
            domainState.smartSyncCSVFromBuffer(lies(kinder, da));

            expect(domainState.rawStudentsData.map(s => [s.nachname, s.vorname, ...SPALTEN.map(([, angabe]) => s[angabe] || false)]))
                .toEqual(kinder.map(k => [k.heisst, `V${k.nummer}`, ...k.plan.map(w => w || false)]));
            // Die Ausgabe zeigt, was im Plan steht.
            const ausgabe = parseCSVRows(listeAlsCsv(['Vorname', 'Nachname', ...da.map(i => SPALTEN[i][0])]), ';').slice(1);
            for (const k of kinder) {
                const zeile = ausgabe.find(z => z[0] === `V${k.nummer}`)!;
                expect([zeile[1], ...da.map((i, n) => SPALTEN[i][3](zeile[n + 2]) || false)]).toEqual([k.heisst, ...da.map(i => k.plan[i] || false)]);
            }
        }
    }
});
