import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Student, Klasse, SchoolFormSettings } from '../types';
import { nachoptimiere } from './nachoptimierung';
import { calculateGlobalScore, type Bewertungsrahmen } from './bewertung';
import { getEffectiveSize } from './klassen';
import { addToMap } from './namensIndex';

// Fester Zufall, damit ein Fehlschlag wiederholbar ist (wie in verteilungsregeln.test.ts).
let zufallsstand = 0;
vi.mock('../utils/mathUtils', () => ({
    secureRandom: () => {
        zufallsstand = (zufallsstand + 0x6D2B79F5) >>> 0;
        let t = zufallsstand;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
}));
beforeEach(() => { zufallsstand = 20261222; });

const EINSTELLUNGEN: SchoolFormSettings = {
    prioritaetWuensche: 'ausgewogen', strengesBkuLimit: true, geschlechtAusgleichen: true, spanischAusgleichen: true
};

function mk(id: number, o: Partial<Student> = {}): Student {
    return {
        id, nachname: `N${id}`, vorname: `V${id}`, fullname: `N${id} V${id}`,
        geschlecht: '', alteKlasse: '', w1: '', w2: '', w3: '', dn1: '', dn2: '',
        schulform: 'R', bku: false, spanisch: false, hasFSP: false,
        zugewiesenZu: null, isLocked: false, rawData: {}, ...o
    };
}

/** Mehrere gleichartige Kinder, fortlaufend nummeriert. */
let naechsteId = 1;
const reihe = (anzahl: number, o: Partial<Student> = {}) => Array.from({ length: anzahl }, () => mk(naechsteId++, o));

/** Setzt die Kinder der Reihe nach in Klassen zu je `groesse` Plätzen, randvoll. */
function setzeReihum(kinder: Student[], groesse: number, praefix = '07R'): Klasse[] {
    return Array.from({ length: Math.ceil(kinder.length / groesse) }, (_, i) =>
        klasse(`${praefix}${i + 1}`, praefix.at(-1)!, groesse, kinder.slice(i * groesse, (i + 1) * groesse)));
}

function klasse(name: string, typ: string, max: number, mitglieder: Student[]): Klasse {
    mitglieder.forEach(m => { m.zugewiesenZu = name; });
    return { name, typ, max, targetSpan: 0, mitglieder };
}

function rahmenFuer(klassen: Klasse[], profile = 'j7', settings = EINSTELLUNGEN): Bewertungsrahmen {
    const nameMap = new Map<string, Student[]>();
    klassen.forEach(k => k.mitglieder.forEach(m => addToMap(nameMap, m)));
    return {
        settingsR: settings, settingsH: settings, fspSplitModeR: false, fspSplitModeH: false,
        profile, grundschuleGroups: new Map(), nameMap
    };
}

const punkte = (klassen: Klasse[]) => calculateGlobalScore(klassen, EINSTELLUNGEN, EINSTELLUNGEN, false, false, 'j7');

describe('Nachoptimierung', () => {
    it('führt eine Freundesgruppe zusammen, auch wenn der erste Umzug allein es schlechter macht', () => {
        // N1 und N2 haben einander und wünschen sich beide noch N11 aus der anderen Klasse.
        // Beide Klassen sind voll. Zieht nur einer um, verlieren beide ihren Erstwunsch –
        // eine Suche, die nur Verbesserungen annimmt, bleibt hier stehen.
        const kinder = Array.from({ length: 20 }, (_, i) => mk(i + 1));
        kinder[0].w1 = kinder[1].fullname;
        kinder[1].w1 = kinder[0].fullname;
        kinder[0].w2 = kinder[1].w2 = kinder[10].fullname;
        const klassen = setzeReihum(kinder, 10);

        nachoptimiere(klassen, rahmenFuer(klassen));
        expect(kinder[0].zugewiesenZu).toBe(kinder[10].zugewiesenZu);
        expect(kinder[1].zugewiesenZu).toBe(kinder[10].zugewiesenZu);
        expect(klassen.map(k => k.mitglieder.length)).toEqual([10, 10]);
    });

    it('gibt lieber jedem ein Wunschkind als einem zwei', () => {
        // N1 könnte bei N2 und N3 sitzen, N4 bei N5. Fest sitzen N2, N3 und N5 so, dass N1 und
        // N4 um denselben Platz streiten: Entweder hat N1 zwei Freunde und N4 keinen, oder
        // jeder hat einen. Nach reinen Wunschpunkten gewönne die erste Lösung.
        const [n1, n2, n3, n4, n5, n6] = Array.from({ length: 6 }, (_, i) => mk(i + 1));
        n1.w1 = n2.fullname;
        n1.w2 = n3.fullname;
        n1.w3 = n6.fullname;
        n4.w3 = n5.fullname;
        [n2, n3, n5, n6].forEach(s => { s.isLocked = true; });
        // Klasse 1: N2, N3, N5 und ein freier Platz – Klasse 2: N6 und zwei freie Plätze.
        const klassen = setzeReihum([n2, n3, n5, n1, n6, n4], 4);

        nachoptimiere(klassen, rahmenFuer(klassen));
        expect(n1.zugewiesenZu).toBe('07R2');
        expect(n4.zugewiesenZu).toBe('07R1');
    });

    it('verliert und verdoppelt niemanden, lässt Fixierte sitzen und verschlechtert nie', () => {
        for (let lauf = 0; lauf < 5; lauf++) {
            const kinder = Array.from({ length: 60 }, (_, i) => mk(i + 1, {
                geschlecht: i % 3 ? 'M' : 'W', bku: i % 4 === 0, hasFSP: i % 15 === 0, isLocked: i % 5 === 0
            }));
            kinder.forEach((s, i) => {
                s.w1 = kinder[(i * 7 + 3 + lauf) % 60].fullname;
                if (i % 6 === 0) s.dn1 = kinder[(i * 11 + 5) % 60].fullname;
            });
            const klassen = setzeReihum(kinder, 20);
            klassen.forEach(k => { k.max = 24; });
            const fixiert = kinder.filter(s => s.isLocked).map(s => [s.id, s.zugewiesenZu]);
            const vorher = punkte(klassen);

            nachoptimiere(klassen, rahmenFuer(klassen));

            expect(punkte(klassen)).toBeLessThan(vorher);
            expect(klassen.flatMap(k => k.mitglieder.map(m => m.id)).sort((a, b) => a - b)).toEqual(kinder.map(s => s.id));
            for (const k of klassen) for (const m of k.mitglieder) expect(m.zugewiesenZu).toBe(k.name);
            expect(kinder.filter(s => s.isLocked).map(s => [s.id, s.zugewiesenZu])).toEqual(fixiert);
        }
    });

    it('lässt eine Einteilung stehen, an der nichts zu verbessern ist', () => {
        const kinder = Array.from({ length: 12 }, (_, i) => mk(i + 1));
        kinder.forEach((s, i) => { s.w1 = kinder[i % 2 ? i - 1 : i + 1].fullname; });
        const klassen = setzeReihum(kinder, 6);
        const vorher = kinder.map(s => s.zugewiesenZu);

        nachoptimiere(klassen, rahmenFuer(klassen));
        expect(kinder.map(s => s.zugewiesenZu)).toEqual(vorher);
    });

    it('holt ein Förderkind in eine volle Klasse, indem zwei andere dafür gehen', () => {
        // Alle Plätze sind belegt, ein Förderkind braucht zwei. Jeder einfache Wechsel und
        // jeder Tausch eins gegen eins überfüllte eine Klasse.
        const klassen = [
            klasse('07R1', 'R', 12, [...reihe(2, { hasFSP: true }), ...reihe(8)]),
            klasse('07R2', 'R', 12, [...reihe(2, { hasFSP: true }), ...reihe(8)]),
            klasse('07R3', 'R', 12, [...reihe(1, { hasFSP: true }), ...reihe(10)])
        ];

        nachoptimiere(klassen, rahmenFuer(klassen));
        expect(klassen.map(k => k.mitglieder.filter(m => m.hasFSP).length).sort()).toEqual([0, 0, 5]);
        expect(klassen.map(getEffectiveSize)).toEqual([12, 12, 12]);
    });

    it('räumt beide Musikklassen, damit statt zwei Kindern nur das Förderkind ausweicht', () => {
        // Zwölf Plätze braucht es für die Kinder ohne Instrument, zehn hat die gemischte Klasse.
        // Das Förderkind belegt zwei: Geht es, dürfen beide anderen zurück. Dafür muss eines
        // erst in die andere Musikklasse wechseln, dann tauscht das Förderkind gegen beide. Der
        // Umweg eins gegen eins kostet es zunächst nur seine drei Freunde, bei "absolut" zu viel.
        const foerderkind = reihe(1, { hasFSP: true })[0];
        const freunde = reihe(3, { w1: foerderkind.fullname });
        [foerderkind.w1, foerderkind.w2, foerderkind.w3] = freunde.map(f => f.fullname);
        const klassen = [
            klasse('05G1', 'R', 10, [...reihe(9, { customTags: { 'Bläserklasse': true } }), ...reihe(1)]),
            klasse('05G2', 'R', 10, [...reihe(8, { customTags: { 'Singklasse': true } }), ...reihe(1)]),
            klasse('05G3', 'R', 10, [foerderkind, ...freunde, ...reihe(5)])
        ];

        nachoptimiere(klassen, rahmenFuer(klassen, 'j5', { ...EINSTELLUNGEN, prioritaetWuensche: 'absolut' }));
        expect(foerderkind.zugewiesenZu).toBe('05G2');
        expect(klassen.map(k => k.mitglieder.length)).toEqual([9, 9, 10]);
    });

    it('tauscht ein Bläserkind aus der gemischten Klasse in die volle Bläserklasse', () => {
        const blaeser = { customTags: { 'Bläserklasse': true } };
        const klassen = [
            klasse('05G1', 'R', 10, [...reihe(9, blaeser), ...reihe(1)]),
            klasse('05G2', 'R', 10, reihe(10, { customTags: { 'Singklasse': true } })),
            klasse('05G3', 'R', 10, [...reihe(1, blaeser), ...reihe(9)])
        ];

        nachoptimiere(klassen, rahmenFuer(klassen, 'j5'));
        expect(klassen[0].mitglieder.filter(m => m.customTags?.['Bläserklasse'])).toHaveLength(10);
        expect(klassen[2].mitglieder).toHaveLength(10);
    });

    it('wechselt niemals den Zweig', () => {
        const r = Array.from({ length: 10 }, (_, i) => mk(i + 1));
        const h = Array.from({ length: 10 }, (_, i) => mk(i + 11, { schulform: 'H' }));
        r[0].w1 = h[0].fullname;
        h[0].w1 = r[0].fullname;
        const klassen = [...setzeReihum(r, 5), ...setzeReihum(h, 5, '07H')];

        nachoptimiere(klassen, rahmenFuer(klassen));
        for (const k of klassen) for (const m of k.mitglieder) expect(m.schulform).toBe(k.typ);
    });
});
