import { describe, expect, it, vi } from 'vitest';
import type { SchoolFormSettings, Student } from '../types';
import { shuffleAndDistribute } from './distributor';

/**
 * Winzige Jahrgänge, bei denen sich jede denkbare Einteilung durchprobieren lässt.
 *
 * Damit steht fest, wie gut es gehen KANN, und die Verteilung muss genau das treffen: erst so wenige
 * Plätze zu viel wie möglich, dann die Musikklassen, dann die Trennungen, dann IB-Bündelung und
 * BKU-Limit. Jede Stufe geht vor allem, was darunter steht, gleich wie schwer die Wünsche wiegen.
 * In der Förderstufe geht noch vor den Plätzen, dass alle IB-Kinder in der 05F1 sitzen, und davor
 * nur, dass keines von ihnen neben jemandem sitzt, von dem es getrennt sein soll.
 *
 * Gezählt wird hier noch einmal von Hand, ohne die Bewertung des Programms: Ein falsches Gewicht
 * fiele sonst nicht auf. Genau so blieb lange unbemerkt, dass bei "absolut" vier Kinder mit
 * demselben einzigen Freund stärker waren als eine Trennung.
 *
 * Nach einer Änderung an Bewertung oder Suche lohnt der große Lauf über die ersten 500 Fälle:
 * `BIS=500 npx vitest run vollstaendigeSuche`, mit `AB=251` davor nur die zweite Hälfte.
 */

/** Zwei statt fünfzehn, sonst käme das BKU-Limit bei so wenigen Kindern nie zum Tragen. */
const BKU_LIMIT = 2;
vi.mock('../types', async original => ({ ...await original<typeof import('../types')>(), MAX_BKU_PER_CLASS: 2 }));

function mulberry32(start: number): () => number {
    let a = start >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** Auch die Verteilung würfelt mit festem Zufall, damit ein Fehlschlag wiederholbar ist. */
let zufallDerVerteilung = mulberry32(1);
vi.mock('../utils/mathUtils', () => ({ secureRandom: () => zufallDerVerteilung() }));

interface Fall {
    kinder: Student[];
    klassen: string[];
    plaetze: Record<string, number>;
    typ: 'R' | 'H';
    profile: 'j5' | 'j7';
    aufteilen: boolean;
    strengesBkuLimit: boolean;
}

/**
 * `magnet`: Fast alle wünschen sich dasselbe Kind, viele von ihnen sitzen fixiert in einer Klasse, und
 * dort sitzt auch jemand, von dem es getrennt sein soll. Sonst geht alles durcheinander.
 */
function erfinde(nr: number, magnet: boolean): Fall {
    const r = mulberry32(nr * 7919 + 17);
    const chance = (p: number) => r() < p;
    const waehle = <T,>(liste: T[]): T => liste[Math.floor(r() * liste.length)];

    const profile = chance(0.5) ? 'j5' : 'j7';
    const typ = chance(0.65) ? 'R' : 'H';
    const mitMusik = profile === 'j5' && typ === 'R';
    const anzahlKlassen = mitMusik ? (chance(0.5) ? 3 : 4) : (chance(0.6) ? 3 : 2);
    const anzahl = anzahlKlassen === 4 ? 6 + Math.floor(r() * 2) : 7 + Math.floor(r() * 3);
    const vorsatz = profile === 'j5' ? (typ === 'R' ? '05G' : '05F') : `07${typ}`;
    const klassen = Array.from({ length: anzahlKlassen }, (_, i) => `${vorsatz}${i + 1}`);

    const kinder = Array.from({ length: anzahl }, (_, i): Student => ({
        id: i + 1, nachname: `N${i + 1}`, vorname: `V${i + 1}`, fullname: `N${i + 1} V${i + 1}`,
        geschlecht: chance(0.5) ? 'M' : 'W', alteKlasse: '', w1: '', w2: '', w3: '', dn1: '', dn2: '', schulform: typ,
        bku: profile === 'j7' && typ === 'R' && chance(0.4), spanisch: profile === 'j7' && typ === 'R' && chance(0.4),
        hasFSP: chance(magnet ? 0.15 : 0.3), zugewiesenZu: null, isLocked: false, rawData: {},
        grundschule: profile === 'j5' ? waehle(['Nord', 'Süd', '']) : '', customTags: {}
    }));
    if (mitMusik) for (const s of kinder) {
        if (chance(0.25)) s.customTags = { 'Bläserklasse': true };
        else if (chance(0.25)) s.customTags = { 'Singklasse': true };
    }
    const anderer = (s: Student) => waehle(kinder.filter(t => t !== s)).fullname;
    const fixiere = (s: Student, klasse: string) => { s.zugewiesenZu = klasse; s.isLocked = true; };

    if (magnet) {
        const [beliebt, feind, ...rest] = kinder;
        const dort = waehle(klassen.slice(mitMusik ? 2 : 0));
        beliebt.customTags = feind.customTags = {};
        if (chance(0.5)) beliebt.dn1 = feind.fullname; else feind.dn1 = beliebt.fullname;
        fixiere(feind, dort);
        for (const s of rest) {
            if (chance(0.85)) s.w1 = beliebt.fullname;
            if (chance(0.7)) { fixiere(s, dort); s.customTags = {}; }
        }
        if (chance(0.6)) beliebt.w1 = waehle(rest).fullname;
    } else for (const s of kinder) {
        if (chance(0.8)) s.w1 = anderer(s);
        if (chance(0.6)) s.w2 = anderer(s);
        if (chance(0.3)) s.w3 = anderer(s);
        if (chance(0.25)) s.dn1 = anderer(s);
        if (chance(0.1)) s.dn2 = anderer(s);
        if (chance(0.3)) fixiere(s, waehle(klassen));
    }

    // Mal reichlich, mal knapp, mal so eng, dass es nicht aufgehen kann.
    const last = kinder.reduce((summe, s) => summe + (s.hasFSP ? 2 : 1), 0);
    const plaetze = Object.fromEntries(klassen.map(k => [k, Math.ceil(last / anzahlKlassen) + Math.floor(r() * 4)]));
    return { kinder, klassen, plaetze, typ, profile, aufteilen: chance(0.3), strengesBkuLimit: chance(0.7) };
}

type Verstoesse = [
    trennungVonIb: number, ibNichtIn05F1: number, plaetze: number, musik: number, trennungen: number, buendelungUndBku: number
];

const musik = (f: Fall, s: Student) => f.profile === 'j5' && f.typ === 'R'
    ? (s.customTags?.['Bläserklasse'] ? 'bläst' : s.customTags?.['Singklasse'] ? 'singt' : 'nichts') : 'nichts';
const rolle = (f: Fall, klasse: string) => f.profile === 'j5' && f.typ === 'R'
    ? ({ '05G1': 'bläst', '05G2': 'singt' }[klasse] ?? 'nichts') : 'nichts';

/** Kind am falschen Ort, nach docs/Sortierprinzipien.md in Hundertmillionen. */
function musikstrafe(f: Fall, s: Student, klasse: string): number {
    const [eigenes, dort] = [musik(f, s), rolle(f, klasse)];
    if (eigenes === dort) return 0;
    return eigenes === 'nichts' ? 5 : dort === 'nichts' ? 6 : 9;
}

const eintraege = (a: Student, b: Student) =>
    [a.dn1, a.dn2].filter(n => n === b.fullname).length + [b.dn1, b.dn2].filter(n => n === a.fullname).length;

function zaehle(f: Fall, belegung: Student[][]): Verstoesse {
    const v: Verstoesse = [0, 0, 0, 0, 0, 0];
    const foerderstufe = f.profile === 'j5' && f.typ === 'H' && !f.aufteilen;
    const gebuendelt = (s: Student) => s.hasFSP && musik(f, s) === 'nichts';
    let ibKlassen = 0;
    belegung.forEach((kinder, i) => {
        const klasse = f.klassen[i];
        const ibKinder = kinder.filter(s => s.hasFSP).length;
        // In der 05F1 zählt nur, was zu den IB-Kindern noch hinzukommt.
        const erlaubt = foerderstufe && klasse === '05F1' ? Math.max(f.plaetze[klasse], 2 * ibKinder) : f.plaetze[klasse];
        if (foerderstufe && klasse !== '05F1') v[1] += ibKinder;
        v[2] += Math.max(0, kinder.length + ibKinder - erlaubt);
        for (const s of kinder) v[3] += musikstrafe(f, s, klasse);
        kinder.forEach((a, n) => kinder.slice(n + 1).forEach(b => { v[foerderstufe && (a.hasFSP || b.hasFSP) ? 0 : 4] += eintraege(a, b); }));
        if (f.typ === 'R' && f.strengesBkuLimit) v[5] += Math.max(0, kinder.filter(s => s.bku).length - BKU_LIMIT);
        // Die 05F1 ist die Sammelklasse und zählt mit, auch wenn dort kein IB-Kind sitzt.
        if (kinder.some(gebuendelt) || klasse === '05F1') ibKlassen++;
    });
    if (!f.aufteilen && f.kinder.some(gebuendelt)) v[5] += ibKlassen - 1;
    return v;
}

const besser = (a: Verstoesse, b: Verstoesse) => {
    const i = a.findIndex((wert, stufe) => wert !== b[stufe]);
    return i !== -1 && a[i] < b[i];
};

/** Probiert jede Einteilung durch, in der die Fixierten sitzen bleiben. */
function bestmoeglich(f: Fall): Verstoesse {
    const belegung: Student[][] = f.klassen.map(() => []);
    // Fixierte zuerst: Je früher feststeht, dass ein Weg nichts taugt, desto weniger bleibt zu prüfen.
    const reihenfolge = [...f.kinder].sort((a, b) => Number(b.isLocked) - Number(a.isLocked));
    let beste: Verstoesse = [Infinity, 0, 0, 0, 0, 0];
    const setze = (n: number) => {
        // Alle Stufen bis auf die letzte werden mit jedem weiteren Kind nur schlechter.
        const ohneLetzte = (v: Verstoesse) => [...v.slice(0, -1), 0] as Verstoesse;
        if (besser(ohneLetzte(beste), ohneLetzte(zaehle(f, belegung)))) return;
        if (n === reihenfolge.length) {
            const stand = zaehle(f, belegung);
            if (besser(stand, beste)) beste = stand;
            return;
        }
        const s = reihenfolge[n];
        f.klassen.forEach((klasse, i) => {
            if (s.isLocked && s.zugewiesenZu !== klasse) return;
            belegung[i].push(s);
            setze(n + 1);
            belegung[i].pop();
        });
    };
    setze(0);
    return beste;
}

const alleBis = Array.from({ length: Number(process.env.BIS ?? 0) }, (_, i) => i + 1).slice(Number(process.env.AB ?? 1) - 1);

describe('Verteilung gegen jede mögliche Einteilung', () => {
    // An den ersten beiden Reihen ist Fassung 1.2.0 gescheitert, an den anderen 1.2.1: Dort gingen in
    // der Förderstufe die Plätze vor. Sieben bis neun Kinder genügten.
    it.each([
        ['beliebige Jahrgänge', false, [4, 17, 23, 35, 74, 100, 105, 118, 123, 147, 163, 234, 243, 315, 501, 551, 559, 566, 597, 730]],
        ['alle warten auf ein Kind, das dort nicht hin soll', true, [16, 211, 234, 328, 502, 591, 596, 597, 736, 762]],
        ['Förderstufe: alle IB-Kinder in die 05F1', false, [1, 40, 50, 80, 136, 171, 244, 257, 313, 379, 470, 623]],
        ['Förderstufe: eine Trennung steht dagegen', true, [8, 95, 239, 249, 297, 432, 737]]
    ])('%s', (_, magnet, schwierige) => {
        const daneben: string[] = [];
        for (const nr of alleBis.length > 0 ? alleBis : schwierige) {
            const f = erfinde(nr, magnet);
            const soll = bestmoeglich(f);
            for (const prioritaetWuensche of ['ausgewogen', 'hoch', 'absolut'] as const) {
                zufallDerVerteilung = mulberry32(nr);
                const einstellungen: SchoolFormSettings = {
                    prioritaetWuensche, strengesBkuLimit: f.strengesBkuLimit, geschlechtAusgleichen: true, spanischAusgleichen: true
                };
                const { klassen } = shuffleAndDistribute(f.kinder.map(s => ({ ...s })), [], {
                    numR: f.klassen.length, numH: f.klassen.length, settingsR: einstellungen, settingsH: einstellungen,
                    fspSplitModeR: f.aufteilen, fspSplitModeH: f.aufteilen, customCapacities: f.plaetze,
                    scope: f.typ, regenerateRandom: true, profile: f.profile
                });

                const belegung = f.klassen.map(name => klassen.find(k => k.name === name)!.mitglieder);
                const alle = belegung.flatMap((kinder, i) => kinder.map(s => ({ s, klasse: f.klassen[i] })));
                expect(alle.map(({ s }) => s.id).sort((a, b) => a - b), `Fall ${nr}`).toEqual(f.kinder.map(s => s.id));
                for (const { s, klasse } of alle) if (s.isLocked) expect(klasse, `Fall ${nr}`).toBe(f.kinder[s.id - 1].zugewiesenZu);

                const ist = zaehle(f, belegung);
                if (ist.join() !== soll.join()) daneben.push(`Fall ${nr}, ${prioritaetWuensche}: ${ist} statt ${soll}`);
            }
        }
        expect(daneben).toEqual([]);
    }, 120000);
});
