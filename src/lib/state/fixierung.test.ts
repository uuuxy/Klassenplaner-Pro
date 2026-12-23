import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { DomainState } from './domain.svelte';
import type { Student } from '../types';

/**
 * Schülerliste und Klassenlisten müssen DIESELBEN Objekte enthalten.
 *
 * Svelte legt um jedes einfache Objekt, das in einen $state gelangt, eine eigene
 * reaktive Hülle. Kam derselbe Schüler auf zwei Wegen hinein – über die Liste und über
 * seine Klasse –, gab es ihn zweimal: "Klasse fixieren" zeigte dreissig Schlösser und
 * speicherte keines, das nächste Würfeln mischte die Klasse durch. Diese Tests halten
 * die Verbindung für jeden Weg fest, auf dem Schüler in eine Klasse kommen.
 */

function mk(id: number, o: Partial<Student> = {}): Student {
    return {
        id, nachname: `N${id}`, vorname: `V${id}`, fullname: `N${id} V${id}`,
        geschlecht: id % 2 ? 'M' : 'W', alteKlasse: '4a',
        w1: '', w2: '', w3: '', dn1: '', dn2: '',
        schulform: 'R', bku: false, spanisch: false, hasFSP: false,
        zugewiesenZu: null, isLocked: false, rawData: {}, customTags: {}, ...o
    };
}

function erwarteEineQuelle(state: DomainState) {
    for (const k of state.klassen) {
        for (const m of k.mitglieder) {
            expect(state.rawStudentsData.find(s => s.id === m.id) === m, `${m.fullname} gibt es doppelt`).toBe(true);
            expect(m.zugewiesenZu).toBe(k.name);
        }
    }
    const inKlassen = state.klassen.reduce((n, k) => n + k.mitglieder.length, 0);
    expect(inKlassen).toBe(state.rawStudentsData.filter(s => s.zugewiesenZu).length);
}

describe('Fixieren nach einer Verteilung', () => {
    let state: DomainState;
    const wuerfeln = (umfang: 'ALL' | 'R' | 'H' = 'ALL') => {
        state.shuffleAndDistribute(true, umfang);
        vi.runAllTimers();
    };

    beforeEach(() => {
        vi.useFakeTimers();
        state = new DomainState();
        state.selectProfile('j7');
        state.rawStudentsData = [
            ...Array.from({ length: 60 }, (_, i) => mk(i + 1)),
            ...Array.from({ length: 20 }, (_, i) => mk(i + 101, { schulform: 'H' }))
        ];
        state.allNamesInList = new Set(state.rawStudentsData.map(s => s.fullname.toLowerCase()));
        wuerfeln();
    });
    afterEach(() => vi.useRealTimers());

    it('Schülerliste und Klassen teilen sich nach dem Würfeln dieselben Objekte', () => {
        erwarteEineQuelle(state);
    });

    it('eine fixierte Klasse bleibt beim nächsten Würfeln vollständig stehen', () => {
        const klasse = state.klassen[0];
        const vorher = klasse.mitglieder.map(m => m.id).sort();
        state.toggleLockClass(klasse.name);
        expect(state.rawStudentsData.filter(s => s.isLocked).map(s => s.id).sort()).toEqual(vorher);

        wuerfeln('R');
        const nachher = state.klassen.find(k => k.name === klasse.name)!.mitglieder.map(m => m.id);
        expect(vorher.filter(id => !nachher.includes(id)), 'aus der fixierten Klasse gewürfelt').toEqual([]);
    });

    it('Schloss und FSP am einzelnen Kind kommen in der Klasse an', () => {
        const klasse = state.klassen[0];
        const id = klasse.mitglieder[0].id;
        const plaetze = state.getEffectiveSize(klasse);

        state.toggleLock(id);
        expect(klasse.mitglieder.find(m => m.id === id)!.isLocked).toBe(true);
        state.toggleFSP(id);
        expect(state.getEffectiveSize(klasse), 'FSP zählt doppelt').toBe(plaetze + 1);
    });

    it('gilt auch für neu angelegte Schüler und nach dem Rückgängigmachen', () => {
        state.addStudent({ nachname: 'Neu', vorname: 'Nina', schulform: 'R' });
        erwarteEineQuelle(state);
        const nina = state.rawStudentsData.find(s => s.fullname === 'Neu Nina')!;
        state.toggleLock(nina.id);
        const klasse = state.klassen.find(k => k.name === nina.zugewiesenZu)!;
        expect(klasse.mitglieder.find(m => m.id === nina.id)!.isLocked).toBe(true);

        state.undo();
        erwarteEineQuelle(state);
    });

    it('eine im Dialog gewählte Klasse verdoppelt den neuen Schüler nicht', () => {
        state.addStudent({ nachname: 'Neu', vorname: 'Nils', schulform: 'R', zugewiesenZu: '07R2' });
        erwarteEineQuelle(state);
    });
});
