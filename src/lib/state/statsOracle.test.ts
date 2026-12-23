import { describe, it, expect } from 'vitest';
import { calculateWishStats, partitionPercents } from './stats.svelte';
import { domainState } from './domain.svelte';
import type { Student } from '../types';

/**
 * Differentialtest der angezeigten Statistik gegen eine unabhängig gebaute
 * Referenzrechnung – das Gegenstück zu scoreOracle.test.ts, nur für die Zahlen,
 * die die Lehrkraft tatsächlich sieht (Kacheln, Zufriedenheitsleiste, Kopfzeile).
 *
 * Die Referenz ist bewusst naiv und quadratisch geschrieben: Lesbarkeit schlägt
 * Tempo, denn ihr einziger Zweck ist, unabhängig richtig zu sein.
 *
 * Festgeschriebene Semantik (bei Abweichung schlägt der Test an):
 *  - Ein Wunsch zählt nur, wenn ein ANDERER Schüler dieses Namens im selben
 *    Zweig existiert. Ein Wunsch auf sich selbst ist kein Wunsch.
 *  - Im Gymnasium der 5 muss auch das Musikprofil übereinstimmen: In die Bläserklasse
 *    kann der Freund ohne Instrument nicht mit. Ebenso wenig zählt ein Wunsch, dem eine
 *    Trennung entgegensteht. Sitzen beide trotzdem zusammen, etwa weil eine Klasse voll
 *    war, zählt der Wunsch als erfüllt.
 *  - Bei Namensgleichen zählt der Wunsch als erfüllt, wenn IRGENDEIN Träger des
 *    Namens im selben Zweig in derselben Klasse sitzt – dieselbe Jeder-Träger-
 *    Semantik, mit der auch Trennungen geprüft werden (separationsById).
 *  - Gegenseitig: mindestens ein Mitschüler desselben Zweigs wünscht zurück;
 *    erfüllt, wenn einer dieser Partner in derselben Klasse sitzt.
 */

function mulberry32(saat: number) {
    return () => {
        saat |= 0; saat = (saat + 0x6d2b79f5) | 0;
        let t = Math.imul(saat ^ (saat >>> 15), 1 | saat);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function baueJahrgang(saat: number): Student[] {
    const z = mulberry32(saat);
    const n = 30 + Math.floor(z() * 90);
    const schueler: Student[] = [];
    for (let i = 0; i < n; i++) {
        // Bewusst kollidierende Namen: jeder 7. Name kommt doppelt vor.
        const nameNr = z() < 0.15 ? Math.floor(i / 7) * 7 : i;
        const schulform = z() < 0.25 ? 'H' : z() < 0.05 ? 'schwebend' : 'R';
        schueler.push({
            id: i + 1, nachname: `N${nameNr}`, vorname: `V${nameNr}`, fullname: `N${nameNr} V${nameNr}`,
            geschlecht: z() < 0.5 ? 'M' : 'W', alteKlasse: '4a',
            w1: '', w2: '', w3: '', dn1: '', dn2: '',
            schulform, bku: false, spanisch: false, hasFSP: z() < 0.1,
            zugewiesenZu: z() < 0.15 ? null : `${schulform === 'H' ? '05F' : '05G'}${1 + Math.floor(z() * 4)}`,
            isLocked: false, rawData: {},
            customTags: z() < 0.2 ? { 'Bläserklasse': true } : z() < 0.2 ? { 'Singklasse': true } : {}
        });
    }
    // Wünsche streuen: echte Ziele, Fremdzweig-Ziele, Tippfehler, Selbstwünsche.
    for (const s of schueler) {
        const wunsch = () => {
            const wurf = z();
            if (wurf < 0.55) return schueler[Math.floor(z() * n)].fullname;   // irgendwer
            if (wurf < 0.65) return `Gibt Esnicht ${Math.floor(z() * 9)}`;    // Tippfehler
            if (wurf < 0.70) return s.fullname;                               // sich selbst
            return '';
        };
        s.w1 = wunsch(); s.w2 = wunsch(); if (z() < 0.4) s.w3 = wunsch();
        // Oft genug gegen den eigenen Wunsch, sonst träfen sich beide im Zufall nie.
        if (z() < 0.3) s.dn1 = z() < 0.5 ? s.w1 : schueler[Math.floor(z() * n)].fullname;
    }
    return schueler;
}

const musik = (s: Student) => s.customTags?.['Bläserklasse'] ? 'B' : s.customTags?.['Singklasse'] ? 'S' : '-';

/** Können die beiden zusammensitzen – oder tun sie es schon? */
function passen(s: Student, t: Student): boolean {
    if (t.id === s.id || t.schulform !== s.schulform) return false;
    if (s.zugewiesenZu && s.zugewiesenZu === t.zugewiesenZu) return true;
    const nennt = (a: Student, b: Student) => [a.dn1, a.dn2].some(name => name.toLowerCase() === b.fullname.toLowerCase());
    if (nennt(s, t) || nennt(t, s)) return false;
    return domainState.selectedProfile?.id !== 'j5' || s.schulform !== 'R' || musik(s) === musik(t);
}

/** Alle ANDEREN Träger dieses Namens, mit denen der Wunsch aufgehen kann. */
function traeger(alle: Student[], s: Student, name: string): Student[] {
    return alle.filter(t => passen(s, t) && t.fullname.toLowerCase() === name.toLowerCase());
}

function wunschGilt(alle: Student[], s: Student, name: string | undefined) {
    if (!name) return null;
    const kandidaten = traeger(alle, s, name);
    if (kandidaten.length === 0) return null;
    return {
        erfuellt: !!s.zugewiesenZu && kandidaten.some(t => t.zugewiesenZu === s.zugewiesenZu)
    };
}

/** Unabhängige Nachrechnung von calculateWishStats für einen Zweig. */
function referenz(alle: Student[], zweig: string) {
    const imZweig = alle.filter(s => s.schulform === zweig);
    const r = {
        w1Total: 0, w1Fulfilled: 0, w2Total: 0, w2Fulfilled: 0, w3Total: 0, w3Fulfilled: 0,
        mutualTotal: 0, mutualFulfilled: 0,
        fullySatisfied: 0, partiallySatisfied: 0, unsatisfied: 0, studentsWithWishes: 0
    };
    for (const s of imZweig) {
        const werte = [wunschGilt(alle, s, s.w1), wunschGilt(alle, s, s.w2), wunschGilt(alle, s, s.w3)];
        const [w1, w2, w3] = werte;
        if (w1) { r.w1Total++; if (w1.erfuellt) r.w1Fulfilled++; }
        if (w2) { r.w2Total++; if (w2.erfuellt) r.w2Fulfilled++; }
        if (w3) { r.w3Total++; if (w3.erfuellt) r.w3Fulfilled++; }

        // Gegenseitig: ein anderer passender Schüler, den s nennt und der s nennt.
        const meineNamen = [s.w1, s.w2, s.w3].filter(Boolean).map(x => x!.toLowerCase());
        const partner = alle.filter(t =>
            passen(s, t) &&
            meineNamen.includes(t.fullname.toLowerCase()) &&
            [t.w1, t.w2, t.w3].some(w => !!w && w.toLowerCase() === s.fullname.toLowerCase())
        );
        if (partner.length > 0) {
            r.mutualTotal++;
            if (s.zugewiesenZu && partner.some(t => t.zugewiesenZu === s.zugewiesenZu)) r.mutualFulfilled++;
        }

        const vorhandene = werte.filter(w => w !== null);
        if (vorhandene.length > 0) {
            r.studentsWithWishes++;
            const erfuellt = vorhandene.filter(w => w!.erfuellt).length;
            if (erfuellt === vorhandene.length) r.fullySatisfied++;
            else if (erfuellt > 0) r.partiallySatisfied++;
            else r.unsatisfied++;
        }
    }
    return r;
}

/** Unabhängige Nachrechnung der Kopfzeile „x % der erfüllbaren Wünsche" für einen Zweig. */
function referenzKopfzeile(alle: Student[], zweig: string): number {
    let gesamt = 0, erfuellt = 0;
    for (const s of alle.filter(x => x.schulform === zweig)) {
        for (const w of [s.w1, s.w2, s.w3]) {
            const g = wunschGilt(alle, s, w);
            if (!g) continue;
            gesamt++;
            if (g.erfuellt) erfuellt++;
        }
    }
    return gesamt > 0 ? Math.round((100 * erfuellt) / gesamt) : 0;
}

function nameMap(students: Student[]) {
    const m = new Map<string, Student[]>();
    for (const s of students) {
        const k = s.fullname.toLowerCase();
        if (!m.has(k)) m.set(k, []);
        m.get(k)!.push(s);
    }
    return m;
}

describe('Statistik-Orakel', () => {
    it('stimmt über 40 zufällige Jahrgänge mit der Referenz überein', () => {
        for (let saat = 1; saat <= 40; saat++) {
            const alle = baueJahrgang(saat * 7919);
            domainState.selectProfile(saat % 2 ? 'j5' : 'j7');
            domainState.rawStudentsData = alle;
            const map = nameMap(alle);

            for (const zweig of ['R', 'H']) {
                const ist = calculateWishStats(alle.filter(s => s.schulform === zweig), map);
                const soll = referenz(alle, zweig);
                for (const feld of Object.keys(soll) as (keyof typeof soll)[]) {
                    expect(ist[feld], `Saat ${saat}, Zweig ${zweig}, Feld ${feld}`).toBe(soll[feld]);
                }
                // Prozente aus den bestätigten Zählern nachrechnen
                expect(ist.w1Percent).toBe(soll.w1Total > 0 ? Math.round((100 * soll.w1Fulfilled) / soll.w1Total) : 0);
                const anteile = partitionPercents(
                    [soll.fullySatisfied, soll.partiallySatisfied, soll.unsatisfied], soll.studentsWithWishes);
                expect(ist.fullyPercent).toBe(anteile[0]);
                expect(ist.partiallyPercent).toBe(anteile[1]);
                expect(ist.unsatisfiedPercent).toBe(anteile[2]);
            }
        }
    });

    it('Kopfzeile und Analyse rechnen mit derselben Wunsch-Definition', () => {
        // Nicht dieselbe Zahl (die Kopfzeile mittelt über Wünsche, die Kacheln je
        // Rang), aber dieselben Regeln: Selbstwünsche zählen nicht, Namensgleiche
        // erfüllen als Jeder-Träger.
        for (let saat = 1; saat <= 10; saat++) {
            const alle = baueJahrgang(saat * 104729);
            domainState.selectProfile(saat % 2 ? 'j5' : 'j7');
            domainState.rawStudentsData = alle;
            const map = nameMap(alle);
            for (const zweig of ['R', 'H']) {
                const ist = calculateWishStats(alle.filter(s => s.schulform === zweig), map);
                const gesamt = ist.w1Total + ist.w2Total + ist.w3Total;
                const erfuellt = ist.w1Fulfilled + ist.w2Fulfilled + ist.w3Fulfilled;
                const erwartet = gesamt > 0 ? Math.round((100 * erfuellt) / gesamt) : 0;
                expect(referenzKopfzeile(alle, zweig), `Saat ${saat}, Zweig ${zweig}`).toBe(erwartet);

                const kopf = domainState.kennzahlenFuer(zweig);
                expect(kopf.quote, `Kopfzeile, Saat ${saat}, Zweig ${zweig}`).toBe(erwartet);
                // "Ohne Wunschkind" meint in Kopfzeile und Analyse dieselben Kinder. Die Analyse
                // zählt auch die noch nicht verteilten mit, die Kopfzeile erst, wer sitzt.
                const verteilt = alle.filter(s => s.schulform === zweig && s.zugewiesenZu);
                expect(kopf.ohneWunsch).toBe(calculateWishStats(verteilt, map).unsatisfied);
            }
        }
    });

    it('ein Wunsch auf sich selbst zählt weder als Wunsch noch als erfüllt', () => {
        const s1: Student = {
            id: 1, nachname: 'N1', vorname: 'V1', fullname: 'N1 V1', geschlecht: 'M',
            alteKlasse: '4a', w1: 'N1 V1', w2: '', w3: '', dn1: '', dn2: '',
            schulform: 'R', bku: false, spanisch: false, hasFSP: false,
            zugewiesenZu: '05G1', isLocked: false, rawData: {}, customTags: {}
        };
        domainState.rawStudentsData = [s1];
        const ist = calculateWishStats([s1], nameMap([s1]));
        expect(ist.w1Total).toBe(0);
        expect(ist.studentsWithWishes).toBe(0);
    });

    it('bei Namensgleichen erfüllt jeder Träger des Namens', () => {
        const mk = (id: number, fullname: string, klasse: string | null, w1 = ''): Student => ({
            id, nachname: fullname.split(' ')[0], vorname: fullname.split(' ')[1] ?? '', fullname,
            geschlecht: 'M', alteKlasse: '4a', w1, w2: '', w3: '', dn1: '', dn2: '',
            schulform: 'R', bku: false, spanisch: false, hasFSP: false,
            zugewiesenZu: klasse, isLocked: false, rawData: {}, customTags: {}
        });
        // Zwei "Müller Leon": der erste sitzt woanders, der zweite in meiner Klasse.
        const alle = [
            mk(1, 'Weber Mia', '05G1', 'Müller Leon'),
            mk(2, 'Müller Leon', '05G2'),
            mk(3, 'Müller Leon', '05G1')
        ];
        domainState.rawStudentsData = alle;
        const ist = calculateWishStats(alle, nameMap(alle));
        expect(ist.w1Fulfilled, 'der Namensvetter in 05G1 erfüllt den Wunsch').toBe(1);
    });
});
