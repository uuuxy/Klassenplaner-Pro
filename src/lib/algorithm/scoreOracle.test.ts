import { describe, it, expect } from 'vitest';
import type { Student, Klasse, SchoolFormSettings } from '../types';
import { shuffleAndDistribute } from './distributor';
import { nachoptimiere } from './nachoptimierung';
import { scoreKlasseForStudent, calculateGlobalScore } from './bewertung';
import { getEffectiveSize } from './klassen';

/**
 * Differentialtest ("Orakel") für die Score-Berechnung.
 *
 * Die produktiven Funktionen sind auf einen einzigen Durchlauf über die
 * Klassenmitglieder optimiert. Hier steht eine bewusst naive, lesbare
 * Referenz-Implementierung derselben Spezifikation - Filter für Filter, wie der
 * Code vor der Optimierung aussah. Beide werden über hunderte deterministisch
 * erzeugte Zufallsfälle verglichen: weichen sie auch nur in einem Fall ab, ist
 * die Optimierung falsch. Der Seed steht in der Fehlermeldung, jeder Fund ist
 * damit exakt reproduzierbar.
 */

// Deterministischer Zufall (mulberry32) - kein Math.random, Fehler sind reproduzierbar.
function rng(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const NAMEN = [
    'Müller Max', 'Schmidt Anna', 'Öztürk Ayşe', 'Weber-Lang Jo', 'Klein Finn',
    'Braun Lena', 'Koch Anton', 'Wolf Nele', 'Richter Lina', 'Fischer Ella'
];

function bauePseudoZufallsSchueler(r: () => number, id: number, profil: string): Student {
    const pick = <T,>(arr: T[]): T => arr[Math.floor(r() * arr.length)];
    const chance = (p: number) => r() < p;
    // Gelegentlich GROSS geschrieben, um die Case-Insensitivität mitzutesten.
    const wunschName = () => {
        const n = pick(NAMEN);
        return chance(0.2) ? n.toUpperCase() : n;
    };
    const tags: Record<string, boolean> = {};
    if (profil === 'j5') {
        if (chance(0.25)) tags['Bläserklasse'] = chance(0.8);
        if (chance(0.25)) tags['Singklasse'] = chance(0.8);
    }
    return {
        id,
        nachname: 'x', vorname: 'x',
        fullname: pick(NAMEN),
        geschlecht: pick(['M', 'W', 'D', '']),
        alteKlasse: '6a',
        w1: chance(0.6) ? wunschName() : '',
        w2: chance(0.5) ? wunschName() : '',
        w3: chance(0.3) ? wunschName() : '',
        dn1: chance(0.3) ? wunschName() : '',
        dn2: chance(0.2) ? wunschName() : '',
        schulform: chance(0.6) ? 'R' : 'H',
        bku: chance(0.3),
        spanisch: chance(0.3),
        hasFSP: chance(0.15),
        zugewiesenZu: null,
        isLocked: false,
        grundschule: chance(0.5) ? pick(['GS Nord', 'GS Süd']) : undefined,
        customTags: tags,
        rawData: {}
    };
}

function baueNameMap(studenten: Student[]): Map<string, Student[]> {
    const map = new Map<string, Student[]>();
    for (const s of studenten) {
        const key = s.fullname.toLowerCase();
        if (!map.has(key)) map.set(key, []);
        map.get(key)!.push(s);
    }
    return map;
}

const heisst = (s: Student, name: string | undefined) => !!name && s.fullname.toLowerCase() === name.toLowerCase();
// Musikklassen gibt es nur im Gymnasium; ein Häkchen in der Förderstufe bedeutet nichts.
const refMusik = (s: Student) => s.schulform !== 'R' ? '-' : s.customTags?.['Bläserklasse'] ? 'B' : s.customTags?.['Singklasse'] ? 'S' : '-';
/** Zeile: Profil des Kindes, Spalte: Profil der Klasse. 05G1 bläst, 05G2 singt, der Rest ist gemischt. */
const MUSIKSTRAFE: Record<string, Record<string, number>> = {
    'B': { 'B': 0, 'S': 900e6, '-': 600e6 },
    'S': { 'B': 900e6, 'S': 0, '-': 600e6 },
    '-': { 'B': 500e6, 'S': 500e6, '-': 0 }
};
const refMusikstrafe = (s: Student, k: Klasse) =>
    MUSIKSTRAFE[refMusik(s)][k.typ === 'R' ? ({ '1': 'B', '2': 'S' }[k.name.replace(/^.*?(\d+)$/, '$1')] ?? '-') : '-'];

/** Gibt es irgendwo im Jahrgang ein anderes Kind, mit dem dieser Wunsch aufgehen kann? */
function refErfuellbar(s: Student, wunsch: string | undefined, alle: Student[], profile: string): boolean {
    return alle.some(t => t.id !== s.id && heisst(t, wunsch) && t.schulform === s.schulform
        && (profile !== 'j5' || refMusik(t) === refMusik(s))
        && ![s.dn1, s.dn2].some(name => heisst(t, name)) && ![t.dn1, t.dn2].some(name => heisst(s, name)));
}

/** Boni für Erst-, Zweit- und Drittwunsch, dazu der Aufschlag für ein Kind ohne jedes Wunschkind. */
function wunschBoni(settings: SchoolFormSettings): [number, number, number, number] {
    if (settings.prioritaetWuensche === 'hoch') return [3000, 1000, 400, 4000];
    if (settings.prioritaetWuensche === 'absolut') return [20000, 8000, 3000, 28000];
    return [400, 150, 60, 550];
}

/** Was eine Klasse mit so vielen belegten Plätzen kostet: 10 Milliarden je Platz zu viel, dazu ein Hundertstel im Quadrat. */
const refUeberlauf = (belegt: number, max: number) => belegt > max ? (belegt - max) * 10e9 + (belegt - max) * (belegt - max) * 100e6 : 0;

/** Förderstufe des Jahrgangs 5, solange nicht aufgeteilt wird: Alle IB-Kinder gehören in die 05F1. */
const refFoerderstufe = (k: Klasse, profile: string, splitH: boolean) => profile === 'j5' && k.typ === 'H' && !splitH;
const refSammelklasse = (k: Klasse, profile: string, splitH: boolean) => refFoerderstufe(k, profile, splitH) && /\D1$/.test(k.name);
/** Dort kostet nur, was zu den IB-Kindern noch hinzukommt. */
const refPlaetze = (mitglieder: Student[], k: Klasse, sammel: boolean) =>
    refUeberlauf(mitglieder.reduce((n, m) => n + (m.hasFSP ? 2 : 1), 0), k.max)
    - (sammel ? refUeberlauf(2 * mitglieder.filter(m => m.hasFSP).length, k.max) : 0);

/** Naive Referenz von scoreKlasseForStudent: jede Kennzahl als eigener Filter-Pass. */
function refScoreKlasseForStudent(
    s: Student, k: Klasse, designatedFspClass: string, settings: SchoolFormSettings,
    fspSplitModeR: boolean, fspSplitModeH: boolean,
    nameMap: Map<string, Student[]>, profile: string, grundschuleGroups: Map<string, number>
): number {
    const eff = k.mitglieder.reduce((n, m) => n + (m.hasFSP ? 2 : 1), 0);
    const sammel = refSammelklasse(k, profile, fspSplitModeH);
    let sc = eff * 10;

    sc += refPlaetze([...k.mitglieder, s], k, sammel) - refPlaetze(k.mitglieder, k, sammel);

    // Jede eingetragene Trennung einzeln, gleich wer von beiden sie eingetragen hat.
    // In der Förderstufe wiegt sie zehntausendmal so viel, sobald ein IB-Kind beteiligt ist.
    const schwer = (...beide: Student[]) => refFoerderstufe(k, profile, fspSplitModeH) && beide.some(x => x.hasFSP) ? 1e12 : 100e6;
    [s.dn1, s.dn2].forEach(name => {
        const gemeint = k.mitglieder.filter(m => heisst(m, name));
        if (gemeint.length > 0) sc += schwer(s, ...gemeint);
    });
    k.mitglieder.forEach(m => [m.dn1, m.dn2].forEach(name => { if (heisst(s, name)) sc += schwer(s, m); }));

    const [w1B, w2B, w3B] = wunschBoni(settings);
    const w1Unmoeglich = !!s.w1 && !refErfuellbar(s, s.w1, [...nameMap.values()].flat(), profile);

    if (s.w1 && k.mitglieder.some(m => m.fullname.toLowerCase() === s.w1.toLowerCase())) sc -= w1B;
    if (s.w2 && k.mitglieder.some(m => m.fullname.toLowerCase() === s.w2.toLowerCase())) sc -= w1Unmoeglich ? w1B : w2B;
    if (s.w3 && k.mitglieder.some(m => m.fullname.toLowerCase() === s.w3!.toLowerCase())) sc -= w3B;

    if (s.bku && k.typ === 'R' && k.mitglieder.filter(m => m.bku).length + 1 > 15) {
        sc += settings.strengesBkuLimit ? 10e6 : 1000;
    }

    if (s.spanisch && k.typ === 'R' && settings.spanischAusgleichen) {
        const c = k.mitglieder.filter(m => m.spanisch).length;
        sc += (2 * (c - k.targetSpan) + 1) * 50;
    }

    // Bewusste Festlegung (dokumentiert): nur M/W fliessen in den Ausgleich ein.
    if (settings.geschlechtAusgleichen && (s.geschlecht === 'M' || s.geschlecht === 'W')) {
        const mC = k.mitglieder.filter(m => m.geschlecht === 'M').length;
        const wC = k.mitglieder.filter(m => m.geschlecht === 'W').length;
        const gleich = s.geschlecht === 'M' ? mC : wC;
        const anders = s.geschlecht === 'M' ? wC : mC;
        sc += (2 * (gleich - anders) + 1) * 30;
    }

    const gepinnt = profile === 'j5' && refMusik(s) !== '-';
    if (s.hasFSP && !gepinnt) {
        const fsp = k.mitglieder.filter(m => m.hasFSP).length;
        const split = s.schulform === 'R' ? fspSplitModeR : fspSplitModeH;
        if (split) sc += fsp * 1000;
        else if (refFoerderstufe(k, profile, fspSplitModeH)) sc += sammel ? 0 : 100e9;
        else if (designatedFspClass) { if (k.name !== designatedFspClass) sc += 10e6; }
        else if (fsp > 0) sc -= 10e6;
    }

    if (profile === 'j5') {
        const m2 = k.name.match(/\d+$/);
        const num = m2 ? parseInt(m2[0]) : -1;
        sc += refMusikstrafe(s, k);
        if (!s.hasFSP && k.typ === 'H' && num === 1 && !fspSplitModeH) sc += 5000;
        if (s.grundschule) {
            const g = grundschuleGroups.get(s.schulform + '_' + s.grundschule);
            if (g && g <= 4) {
                const inKlasse = k.mitglieder.filter(m => m.grundschule === s.grundschule).length;
                if (inKlasse > 0) sc -= 1000 * inKlasse;
            }
        }
    }

    return sc;
}

/** Naive Referenz von calculateGlobalScore, Varianz über die Mittelwert-Formel. */
function refGlobalScore(
    klassen: Klasse[], sR: SchoolFormSettings, sH: SchoolFormSettings,
    splitR: boolean, splitH: boolean, profile: string, groups: Map<string, number>
): number {
    if (!klassen || klassen.length === 0) return 0;
    const alle = klassen.flatMap(k => k.mitglieder);
    const groessen = klassen.map(k => k.mitglieder.reduce((n, m) => n + (m.hasFSP ? 2 : 1), 0));
    const n = klassen.length;
    const mittel = groessen.reduce((a, b) => a + b, 0) / n;
    // Unabhängige Formel: Σ(x-μ)² statt Σx² - (Σx)²/n. Mathematisch gleich,
    // anderer Gleitkomma-Pfad - deshalb unten toBeCloseTo statt toBe.
    let score = groessen.reduce((a, x) => a + (x - mittel) * (x - mittel), 0) * 100;

    klassen.forEach((k, i) => {
        const settings = k.typ === 'R' ? sR : sH;
        score += refPlaetze(k.mitglieder, k, refSammelklasse(k, profile, splitH));
        const bkuZuViel = k.mitglieder.filter(m => m.bku).length - 15;
        if (k.typ === 'R' && bkuZuViel > 0) {
            score += bkuZuViel * (settings.strengesBkuLimit ? 10e6 : 1000) + bkuZuViel * (bkuZuViel - 1) * 500;
        }
        if (k.typ === 'R' && settings.spanischAusgleichen) {
            const c = k.mitglieder.filter(m => m.spanisch).length;
            score += (c - k.targetSpan) * (c - k.targetSpan) * 50;
        }
        if (settings.geschlechtAusgleichen) {
            const mC = k.mitglieder.filter(m => m.geschlecht === 'M').length;
            const wC = k.mitglieder.filter(m => m.geschlecht === 'W').length;
            score += (mC - wC) * (mC - wC) * 30;
        }
        const fsp = k.mitglieder.filter(m => m.hasFSP).length;
        if (k.typ === 'R' ? splitR : splitH) for (let n = 0; n < fsp; n++) score += n * 1000;

        k.mitglieder.forEach(s => {
            const dabei = (name: string | undefined) => k.mitglieder.some(m => m.id !== s.id && heisst(m, name));
            [s.dn1, s.dn2].forEach(t => {
                if (!dabei(t)) return;
                const mitIb = [s, ...k.mitglieder.filter(m => m.id !== s.id && heisst(m, t))].some(m => m.hasFSP);
                score += mitIb && refFoerderstufe(k, profile, splitH) ? 1e12 : 100e6;
            });

            const [w1B, w2B, w3B, leer] = wunschBoni(settings);
            if (dabei(s.w1)) score -= w1B;
            if (dabei(s.w2)) score -= s.w1 && !refErfuellbar(s, s.w1, alle, profile) ? w1B : w2B;
            if (dabei(s.w3)) score -= w3B;
            const wuensche = [s.w1, s.w2, s.w3];
            if (wuensche.some(w => refErfuellbar(s, w, alle, profile)) && !wuensche.some(dabei)) score += leer;
            if (profile === 'j5') {
                const m2 = k.name.match(/\d+$/);
                const num = m2 ? parseInt(m2[0]) : -1;
                score += refMusikstrafe(s, k);
                if (!s.hasFSP && k.typ === 'H' && num === 1 && !splitH) score += 5000;
                if (s.grundschule) {
                    const g = groups.get(s.schulform + '_' + s.grundschule);
                    if (g && g <= 4) {
                        const inKlasse = k.mitglieder.filter(m => m.grundschule === s.grundschule).length;
                        if (inKlasse > 1) score -= 1000 * (inKlasse - 1);
                    }
                }
            }
        });
    });

    for (const [typ, split] of [['R', splitR], ['H', splitH]] as const) {
        if (split) continue;
        // Musikkinder der 5 folgen ihrer Profilklasse, nicht der Bündelung.
        const ib = (k: Klasse) => k.mitglieder.filter(m => m.hasFSP && !(profile === 'j5' && refMusik(m) !== '-')).length;
        const imZweig = klassen.filter(k => k.typ === typ);
        const gesamt = imZweig.reduce((a, k) => a + ib(k), 0);
        if (gesamt === 0) continue;
        // In der Förderstufe ist die 05F1 die Sammelklasse. Sie zählt mit, auch wenn sie leer bleibt.
        const sammel = imZweig.filter(k => profile === 'j5' && typ === 'H' && /\D1$/.test(k.name));
        score += 10e6 * (imZweig.filter(k => ib(k) > 0 || sammel.includes(k)).length - 1);
        // In der 05F1 sollen alle sitzen, sonst zählt der Abstand zur größten Gruppe.
        score += sammel.length > 0 ? 100e9 * (gesamt - ib(sammel.at(-1)!)) : 1000 * (gesamt - Math.max(...imZweig.map(ib)));
    }
    return score;
}

function pseudoZufallsSettings(r: () => number): SchoolFormSettings {
    const pick = <T,>(arr: T[]): T => arr[Math.floor(r() * arr.length)];
    return {
        prioritaetWuensche: pick(['ausgewogen', 'hoch', 'absolut'] as const),
        strengesBkuLimit: r() < 0.5,
        geschlechtAusgleichen: r() < 0.7,
        spanischAusgleichen: r() < 0.7
    };
}

function pseudoZufallsKlasse(r: () => number, profil: string, mitglieder: Student[]): Klasse {
    const pick = <T,>(arr: T[]): T => arr[Math.floor(r() * arr.length)];
    const name = profil === 'j5'
        ? pick(['05G1', '05G2', '05G3', '05F1', '05F2'])
        : pick(['07R1', '07R2', '07H1', 'Klasse']);
    return {
        name,
        typ: r() < 0.6 ? 'R' : 'H',
        max: 2 + Math.floor(r() * 28),
        targetSpan: Math.floor(r() * 6),
        mitglieder
    };
}

function pseudoZufallsGruppen(r: () => number): Map<string, number> {
    const g = new Map<string, number>();
    for (const form of ['R', 'H']) {
        for (const gs of ['GS Nord', 'GS Süd']) {
            if (r() < 0.8) g.set(form + '_' + gs, 1 + Math.floor(r() * 6));
        }
    }
    return g;
}

describe('Score-Orakel: optimierte Funktionen gegen naive Referenz', () => {
    it('scoreKlasseForStudent stimmt in 400 Zufallsfällen exakt überein', () => {
        let id = 1;
        for (let seed = 1; seed <= 8; seed++) {
            const r = rng(seed * 7919);
            for (let fall = 0; fall < 50; fall++) {
                const profil = r() < 0.5 ? 'j5' : 'j7';
                const mitglieder = Array.from(
                    { length: Math.floor(r() * 11) },
                    () => bauePseudoZufallsSchueler(r, id++, profil)
                );
                const s = bauePseudoZufallsSchueler(r, id++, profil);
                const k = pseudoZufallsKlasse(r, profil, mitglieder);
                const aussenstehende = Array.from({ length: 3 }, () => bauePseudoZufallsSchueler(r, id++, profil));
                const nameMap = baueNameMap([...mitglieder, s, ...aussenstehende]);
                const settings = pseudoZufallsSettings(r);
                const splitR = r() < 0.5, splitH = r() < 0.5;
                const designated = [ '', k.name, 'Irgendwo' ][Math.floor(r() * 3)];
                const gruppen = pseudoZufallsGruppen(r);

                const optimiert = scoreKlasseForStudent(
                    s, k, designated, settings, splitR, splitH, nameMap, profil, gruppen);
                const referenz = refScoreKlasseForStudent(
                    s, k, designated, settings, splitR, splitH, nameMap, profil, gruppen);

                // Alle Gewichte sind ganzzahlig -> exakte Gleichheit gefordert.
                expect(optimiert, `Abweichung bei Seed ${seed}, Fall ${fall}`).toBe(referenz);
            }
        }
    });

    it('calculateGlobalScore stimmt in 120 Zufallszuständen mit der Referenz überein', () => {
        let id = 1000;
        for (let seed = 101; seed <= 106; seed++) {
            const r = rng(seed * 104729);
            for (let fall = 0; fall < 20; fall++) {
                const profil = r() < 0.5 ? 'j5' : 'j7';
                const klassen = Array.from({ length: 2 + Math.floor(r() * 4) }, () =>
                    pseudoZufallsKlasse(r, profil, Array.from(
                        { length: Math.floor(r() * 9) },
                        () => bauePseudoZufallsSchueler(r, id++, profil)
                    ))
                );
                const sR = pseudoZufallsSettings(r);
                const sH = pseudoZufallsSettings(r);
                const splitR = r() < 0.5, splitH = r() < 0.5;
                const gruppen = pseudoZufallsGruppen(r);

                const optimiert = calculateGlobalScore(klassen, sR, sH, splitR, splitH, profil, gruppen);
                const referenz = refGlobalScore(klassen, sR, sH, splitR, splitH, profil, gruppen);
                // Varianzterm ist Gleitkomma mit anderem Rechenweg -> enge Toleranz. Bei Milliarden
                // stimmt die sechste Nachkommastelle nicht mehr, echte Unterschiede sind ab 1.
                expect(optimiert, `Abweichung bei Seed ${seed}, Fall ${fall}`).toBeCloseTo(referenz, 3);

                // Der optionale vorberechnete nameMap-Parameter darf das Ergebnis nie ändern.
                const map = baueNameMap(klassen.flatMap(k => k.mitglieder));
                expect(
                    calculateGlobalScore(klassen, sR, sH, splitR, splitH, profil, gruppen, map)
                ).toBe(optimiert);
            }
        }
    });
});

describe('Pipeline-Invarianten über zufällige Jahrgänge', () => {
    const S: SchoolFormSettings = {
        prioritaetWuensche: 'ausgewogen',
        strengesBkuLimit: true, geschlechtAusgleichen: true, spanischAusgleichen: true
    };

    it('Zuordnung, Fixierung und Monotonie der Nachoptimierung halten in jedem Lauf', () => {
        for (const seed of [11, 22, 33]) {
            const r = rng(seed * 31337);
            const students: Student[] = [];
            for (let i = 0; i < 70; i++) {
                const p = String(i).padStart(3, '0');
                students.push({
                    id: i + 1, nachname: `Nach${p}`, vorname: `Vor${p}`, fullname: `Nach${p} Vor${p}`,
                    geschlecht: i % 2 === 0 ? 'M' : 'W', alteKlasse: '6a',
                    w1: '', w2: '', w3: '', dn1: '', dn2: '',
                    schulform: i < 45 ? 'R' : 'H',
                    bku: i < 45 && r() < 0.25, spanisch: i < 45 && r() < 0.3,
                    hasFSP: r() < 0.05, zugewiesenZu: null, isLocked: false, rawData: {}
                });
            }
            students.forEach((s, i) => {
                const pool = students.filter(o => o.schulform === s.schulform && o.id !== s.id);
                if (r() < 0.8) s.w1 = pool[Math.floor(r() * pool.length)].fullname;
                if (r() < 0.6) s.w2 = pool[Math.floor(r() * pool.length)].fullname;
                if (i % 12 === 0) s.dn1 = pool[Math.floor(r() * pool.length)].fullname;
            });
            // Einige Schüler fixieren - sie dürfen sich nie bewegen.
            const fixiert = new Map<number, string>();
            for (const [idx, klasse] of [[0, '07R1'], [3, '07R1'], [7, '07R2'], [50, '07H1'], [55, '07H1']] as const) {
                students[idx].zugewiesenZu = klasse;
                students[idx].isLocked = true;
                fixiert.set(students[idx].id, klasse);
            }

            const res = shuffleAndDistribute(students, [], {
                numR: 3, numH: 2, settingsR: S, settingsH: S,
                fspSplitModeR: false, fspSplitModeH: false,
                customCapacities: {}, scope: 'ALL', regenerateRandom: true, profile: 'j7'
            });

            // Jeder Schüler genau einmal, in einer Klasse seines Zweigs,
            // Mitgliederliste und zugewiesenZu konsistent in beide Richtungen.
            const gesehen = new Set<number>();
            for (const k of res.klassen) {
                for (const m of k.mitglieder) {
                    expect(gesehen.has(m.id), `Seed ${seed}: ${m.fullname} doppelt`).toBe(false);
                    gesehen.add(m.id);
                    expect(m.zugewiesenZu).toBe(k.name);
                    expect(k.typ).toBe(m.schulform);
                }
            }
            for (const s of res.students) {
                expect(s.zugewiesenZu, `Seed ${seed}: ${s.fullname} unverteilt`).toBeTruthy();
                expect(gesehen.has(s.id)).toBe(true);
            }
            // Fixierte Schüler stehen exakt dort, wo sie fixiert wurden.
            for (const s of res.students) {
                if (fixiert.has(s.id)) {
                    expect(s.zugewiesenZu, `Seed ${seed}: Fixierung verletzt`).toBe(fixiert.get(s.id));
                    expect(s.isLocked).toBe(true);
                }
            }
            // Kapazität: mit Auto-Kapazitäten (Puffer +1) und moderater Dichte
            // darf keine Klasse überlaufen.
            expect(
                res.klassen.filter(k => getEffectiveSize(k) > k.max).map(k => k.name),
                `Seed ${seed}: Überfüllung`
            ).toEqual([]);

            // Die Nachoptimierung ist monoton: ein weiterer Lauf darf den Score nie erhöhen.
            const vorher = calculateGlobalScore(res.klassen, S, S, false, false, 'j7', new Map());
            nachoptimiere(res.klassen, {
                settingsR: S, settingsH: S, fspSplitModeR: false, fspSplitModeH: false,
                profile: 'j7', grundschuleGroups: new Map(), nameMap: baueNameMap(res.students)
            });
            const nachher = calculateGlobalScore(res.klassen, S, S, false, false, 'j7', new Map());
            expect(nachher, `Seed ${seed}: Nachoptimierung hat verschlechtert`).toBeLessThanOrEqual(vorher);
        }
    }, 600000);
});
