import { describe, it, expect, vi, afterEach } from 'vitest';
import { calculateWishStats, calculateClassStats, partitionPercents, findEmptyClasses, pruefeKapazitaet } from './stats.svelte';
import { domainState } from './domain.svelte';
import type { Student, Klasse } from '../types';

function mk(id: number, name: string, opts: Partial<Student> = {}): Student {
    return {
        id, nachname: name, vorname: `V${id}`, fullname: name,
        geschlecht: 'M', alteKlasse: '6a',
        w1: '', w2: '', w3: '', dn1: '', dn2: '',
        schulform: 'R', bku: false, spanisch: false, hasFSP: false,
        zugewiesenZu: null, isLocked: false, rawData: {}, ...opts
    };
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

describe('calculateWishStats', () => {
    it('zählt W1 und W2 korrekt', () => {
        const a = mk(1, 'Anna', { w1: 'Bea', w2: 'Cem', zugewiesenZu: '07R1' });
        const b = mk(2, 'Bea', { zugewiesenZu: '07R1' });   // W1 erfüllt
        const c = mk(3, 'Cem', { zugewiesenZu: '07R2' });   // W2 nicht erfüllt
        const alle = [a, b, c];
        domainState.rawStudentsData = alle;

        const st = calculateWishStats(alle, nameMap(alle));
        expect(st.w1Total).toBe(1);
        expect(st.w1Fulfilled).toBe(1);
        expect(st.w2Total).toBe(1);
        expect(st.w2Fulfilled).toBe(0);
    });

    it('berücksichtigt den Drittwunsch W3', () => {
        // Der Verteilalgorithmus bewertet W3 (w3Bonus), der Parser liest ihn ein und
        // StatsPanel warnt bei W3-Tippfehlern – die Statistik muss ihn also auch zählen.
        const a = mk(1, 'Anna', { w3: 'Bea', zugewiesenZu: '07R1' });
        const b = mk(2, 'Bea', { zugewiesenZu: '07R1' });
        const alle = [a, b];
        domainState.rawStudentsData = alle;

        const st = calculateWishStats(alle, nameMap(alle));
        expect(st.w3Total).toBe(1);
        expect(st.w3Fulfilled).toBe(1);
        expect(st.w3Percent).toBe(100);
    });

    it('wertet einen Schüler mit ausschliesslich W3 nicht als wunschlos', () => {
        // Vorher fiel er durch 'hasW1 || hasW2' komplett aus studentsWithWishes heraus
        // und tauchte in der Zufriedenheits-Verteilung gar nicht auf.
        const a = mk(1, 'Anna', { w3: 'Bea', zugewiesenZu: '07R1' });
        const b = mk(2, 'Bea', { zugewiesenZu: '07R1' });
        const alle = [a, b];
        domainState.rawStudentsData = alle;

        const st = calculateWishStats(alle, nameMap(alle));
        expect(st.studentsWithWishes).toBe(1);
        expect(st.fullySatisfied).toBe(1);
        expect(st.unsatisfied).toBe(0);
    });

    it('zählt einen Schüler mit W1+W2+W3 nur teilweise erfüllt', () => {
        const a = mk(1, 'Anna', { w1: 'Bea', w2: 'Cem', w3: 'Dan', zugewiesenZu: '07R1' });
        const b = mk(2, 'Bea', { zugewiesenZu: '07R1' }); // erfüllt
        const c = mk(3, 'Cem', { zugewiesenZu: '07R2' }); // nicht
        const d = mk(4, 'Dan', { zugewiesenZu: '07R2' }); // nicht
        const alle = [a, b, c, d];
        domainState.rawStudentsData = alle;

        const st = calculateWishStats(alle, nameMap(alle));
        expect(st.studentsWithWishes).toBe(1);
        expect(st.partiallySatisfied).toBe(1);
        expect(st.fullySatisfied).toBe(0);
        expect(st.unsatisfied).toBe(0);
    });

    it('ignoriert Wünsche auf Schüler im anderen Zweig', () => {
        const a = mk(1, 'Anna', { w1: 'Bea', zugewiesenZu: '07R1' });
        const b = mk(2, 'Bea', { schulform: 'H', zugewiesenZu: '07H1' });
        const alle = [a, b];
        domainState.rawStudentsData = alle;

        const st = calculateWishStats([a], nameMap(alle));
        expect(st.w1Total).toBe(0);
        expect(st.studentsWithWishes).toBe(0);
    });

    it('verträgt leere Eingaben', () => {
        const st = calculateWishStats([], new Map());
        expect(st.w1Total).toBe(0);
        expect(st.studentsWithWishes).toBe(0);
        expect(st.fullyPercent).toBe(0);
        expect(st.partiallyPercent).toBe(0);
        expect(st.unsatisfiedPercent).toBe(0);
    });
});

// Übernommen aus PR #105: calculateClassStats war komplett ungetestet.
describe('calculateClassStats', () => {
    const urspruenglichesProfil = domainState.selectedProfile;

    afterEach(() => {
        domainState.selectedProfile = urspruenglichesProfil;
        vi.restoreAllMocks();
    });

    it('verträgt leere Eingaben', () => {
        const st = calculateClassStats([]);
        expect(st.minSize).toBe(0);
        expect(st.classes.length).toBe(0);
    });

    it('berechnet Grössen, BKU, Spanisch, FSP und Tag-Zählungen je Klasse', () => {
        const m1 = mk(1, 'Eins', { geschlecht: 'M', bku: true, hasFSP: true, customTags: { tag1: true } });
        const m2 = mk(2, 'Zwei', { geschlecht: 'W', spanisch: true, customTags: { tag2: true } });
        const m3 = mk(3, 'Drei', { geschlecht: 'M', bku: true, spanisch: true, customTags: { tag1: true } });

        const k1: Klasse = { name: 'K1', typ: 'R', max: 30, mitglieder: [m1, m2], targetSpan: 0 };
        const k2: Klasse = { name: 'K2', typ: 'R', max: 30, mitglieder: [m3], targetSpan: 0 };

        // Effektive Grösse hier bewusst gemockt, damit der Test unabhängig von der
        // FSP-Doppelzählung bleibt und nur die Aggregation prüft.
        vi.spyOn(domainState, 'getEffectiveSize').mockImplementation((k: Klasse) => k.mitglieder.length * 2);
        domainState.selectedProfile = { id: 'test', tags: ['tag1', 'tag2'] };

        const st = calculateClassStats([k1, k2]);

        expect(st.minSize).toBe(1);
        expect(st.maxSize).toBe(2);
        expect(st.sizeDiff).toBe(1);
        expect(st.effSizeDiff).toBe(2);

        expect(st.bkuCounts).toEqual([1, 1]);
        expect(st.maxBku).toBe(1);
        expect(st.spanischCounts).toEqual([1, 1]);
        expect(st.spanDiff).toBe(0);
        expect(st.fspCounts).toEqual([1, 0]);

        expect(st.classes).toHaveLength(2);
        expect(st.classes[0]).toMatchObject({
            name: 'K1', size: 2, effSize: 4, mCount: 1, wCount: 1,
            bkuCount: 1, spanischCount: 1, fspCount: 1
        });
        expect(st.classes[0].customTagCounts).toEqual({ tag1: 1, tag2: 1 });
        expect(st.classes[1]).toMatchObject({
            name: 'K2', size: 1, effSize: 2, mCount: 1, wCount: 0,
            bkuCount: 1, spanischCount: 1, fspCount: 0
        });
        expect(st.classes[1].customTagCounts).toEqual({ tag1: 1, tag2: 0 });
    });

    it('liefert leere Tag-Zählungen ohne Profil-Tags', () => {
        const k1: Klasse = { name: 'K1', typ: 'R', max: 30, mitglieder: [mk(1, 'Eins')], targetSpan: 0 };
        vi.spyOn(domainState, 'getEffectiveSize').mockImplementation(() => 1);
        domainState.selectedProfile = { id: 'test', tags: [] };

        expect(calculateClassStats([k1]).classes[0].customTagCounts).toEqual({});
    });

    it('kommt ohne ausgewähltes Profil zurecht', () => {
        const k1: Klasse = { name: 'K1', typ: 'R', max: 30, mitglieder: [mk(1, 'Eins')], targetSpan: 0 };
        vi.spyOn(domainState, 'getEffectiveSize').mockImplementation(() => 1);
        domainState.selectedProfile = null;

        expect(calculateClassStats([k1]).classes[0].customTagCounts).toEqual({});
    });
});

describe('partitionPercents', () => {
    it('behebt den 101%-Fall aus der Zufriedenheits-Leiste', () => {
        // 8 voll / 25 teilweise / 7 gar nicht von 40 Schülern.
        // Unabhängig gerundet: 20% + 63% + 18% = 101% (so stand es in der Anzeige).
        expect(partitionPercents([8, 25, 7], 40)).toEqual([20, 63, 17]);
    });

    it('summiert für jede Aufteilung auf exakt 100', () => {
        const faelle: [number, number, number][] = [
            [1, 1, 1], [0, 0, 5], [33, 33, 34], [8, 25, 7],
            [17, 17, 66], [1, 0, 0], [7, 11, 13], [2, 3, 94]
        ];
        for (const [a, b, c] of faelle) {
            const p = partitionPercents([a, b, c], a + b + c);
            expect(p.reduce((x, y) => x + y, 0), `${a}/${b}/${c}`).toBe(100);
        }
    });

    it('liefert Nullen bei leerer Gesamtmenge', () => {
        expect(partitionPercents([0, 0, 0], 0)).toEqual([0, 0, 0]);
    });
});

describe('pruefeKapazitaet', () => {
    const namen = { R: 'Gymnasium', H: 'Förderklasse' };
    const kl = (name: string, typ: string, max: number): Klasse =>
        ({ name, typ, max, mitglieder: [], targetSpan: 0 });
    const schueler = (anzahl: number, opts: Partial<Student> = {}) =>
        Array.from({ length: anzahl }, (_, i) => mk(i + 1, `S${i + 1}`, opts));

    it('meldet nichts, solange die Plätze reichen', () => {
        const klassen = [kl('05G1', 'R', 30), kl('05G2', 'R', 30)];
        expect(pruefeKapazitaet(klassen, schueler(55), namen)).toEqual([]);
    });

    it('meldet die fehlenden Plätze und die nötige Klassenstärke', () => {
        // 153 Kinder auf 5 Klassen à 30 – genau der Fall aus dem echten Betrieb.
        const klassen = Array.from({ length: 5 }, (_, i) => kl(`05G${i + 1}`, 'R', 30));
        const [befund] = pruefeKapazitaet(klassen, schueler(153), namen);

        expect(befund.summeKapazitaet).toBe(150);
        expect(befund.effektiveLast).toBe(153);
        expect(befund.fehlendePlaetze).toBe(3);
        expect(befund.noetigProKlasse).toBe(31);
        expect(befund.zweig).toBe('Gymnasium');
    });

    it('rechnet Förderschwerpunkte doppelt', () => {
        // 20 Köpfe, davon 6 mit FSP -> 26 Plätze nötig, 25 vorhanden.
        const klassen = [kl('05G1', 'R', 13), kl('05G2', 'R', 12)];
        const gemischt = [...schueler(14), ...schueler(6, { hasFSP: true }).map(s => ({ ...s, id: s.id + 100 }))];
        const [befund] = pruefeKapazitaet(klassen, gemischt, namen);

        expect(befund.effektiveLast).toBe(26);
        expect(befund.fehlendePlaetze).toBe(1);
    });

    it('betrachtet die Zweige getrennt', () => {
        const klassen = [kl('05G1', 'R', 30), kl('05F1', 'H', 10)];
        const alle = [...schueler(20), ...schueler(15, { schulform: 'H' }).map(s => ({ ...s, id: s.id + 100 }))];
        const befunde = pruefeKapazitaet(klassen, alle, namen);

        // Nur die Förderklasse ist zu klein.
        expect(befunde).toHaveLength(1);
        expect(befunde[0].zweig).toBe('Förderklasse');
        expect(befunde[0].fehlendePlaetze).toBe(5);
    });

    it('rechnet der IB-Klasse an, was sie für ihre Kinder braucht', () => {
        // 14 IB-Kinder belegen in der 05F1 allein 28 Plätze, die übrigen 23 sitzen nebenan.
        const klassen = [kl('05F1', 'H', 23), kl('05F2', 'H', 23)];
        const alle = schueler(37).map((s, i) => ({ ...s, schulform: 'H', hasFSP: i < 14 }));
        expect(pruefeKapazitaet(klassen, alle, namen, k => k.name === '05F1')).toEqual([]);
        expect(pruefeKapazitaet(klassen, alle, namen)).toMatchObject([{ fehlendePlaetze: 5 }]);
    });

    it('meldet nichts ohne Klassen oder ohne Schüler', () => {
        expect(pruefeKapazitaet([], schueler(50), namen)).toEqual([]);
        expect(pruefeKapazitaet([kl('05G1', 'R', 30)], [], namen)).toEqual([]);
    });
});

describe('findEmptyClasses', () => {
    const klasse = (name: string, typ: string, mitglieder: Student[] = []): Klasse =>
        ({ name, typ, max: 30, mitglieder, targetSpan: 0 });

    it('meldet nichts, solange gar nicht verteilt wurde', () => {
        // Ausgangszustand direkt nach dem Import: alle Klassen leer, kein Befund.
        expect(findEmptyClasses([klasse('05G1', 'R'), klasse('05G2', 'R')])).toEqual([]);
    });

    it('meldet die leer gebliebene Klasse nach einer Verteilung', () => {
        const leer = findEmptyClasses([
            klasse('05G1', 'R', [mk(1, 'Eins')]),
            klasse('05G2', 'R'),
            klasse('05G3', 'R')
        ]);
        expect(leer.map(k => k.name)).toEqual(['05G2', '05G3']);
    });

    it('betrachtet jeden Zweig für sich', () => {
        // Gymnasium ist verteilt, die Förderklassen sind noch unberührt - die
        // dürfen deshalb nicht als Fehler erscheinen.
        const leer = findEmptyClasses([
            klasse('05G1', 'R', [mk(1, 'Eins')]),
            klasse('05G2', 'R'),
            klasse('05F1', 'H'),
            klasse('05F2', 'H')
        ]);
        expect(leer.map(k => k.name)).toEqual(['05G2']);
    });

    it('meldet nichts, wenn jede Klasse besetzt ist', () => {
        expect(findEmptyClasses([
            klasse('05G1', 'R', [mk(1, 'Eins')]),
            klasse('05G2', 'R', [mk(2, 'Zwei')])
        ])).toEqual([]);
    });

    it('verträgt eine leere Klassenliste', () => {
        expect(findEmptyClasses([])).toEqual([]);
    });
});
