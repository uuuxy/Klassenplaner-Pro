import { describe, it, expect } from 'vitest';
import { domainState } from './domain.svelte';
import { sammleWarnungen } from './warnungen.svelte';
import type { Student } from '../types';

/** allNamesInList wird beim Import gesetzt, nicht abgeleitet – im Test von Hand. */
function setze(alle: Student[]) {
    domainState.rawStudentsData = alle;
    domainState.allNamesInList = new Set(alle.map(s => s.fullname.toLowerCase()));
}

function mk(id: number, name: string, opts: Partial<Student> = {}): Student {
    return {
        id, nachname: name, vorname: `V${id}`, fullname: name,
        geschlecht: 'M', alteKlasse: '6a',
        w1: '', w2: '', w3: '', dn1: '', dn2: '',
        schulform: 'R', bku: false, spanisch: false, hasFSP: false,
        zugewiesenZu: null, isLocked: false, rawData: {}, ...opts
    };
}

describe('sammleWarnungen – Selbstwunsch', () => {
    it('meldet einen Wunsch auf den eigenen Namen, auch bei anderer Schreibung', () => {
        setze([
            mk(1, 'Anna Abel', { w1: 'Bea Berg', w2: 'anna abel' }),
            mk(2, 'Bea Berg', { w1: 'Anna Abel' })
        ]);
        const w = sammleWarnungen();
        expect(w.selbstwunschWarnings).toHaveLength(1);
        expect(w.selbstwunschWarnings[0].s.id).toBe(1);
        expect(w.selbstwunschWarnings[0].field).toBe('Zweitwunsch (W2)');
        // Der Name existiert – als Tippfehler darf er nicht zusätzlich erscheinen.
        expect(w.typoWarnings).toHaveLength(0);
    });

    it('bleibt still ohne Selbstwunsch', () => {
        setze([
            mk(1, 'Anna Abel', { w1: 'Bea Berg' }),
            mk(2, 'Bea Berg', { w1: 'Anna Abel' })
        ]);
        expect(sammleWarnungen().selbstwunschWarnings).toHaveLength(0);
    });
});

describe('sammleWarnungen – Trennungen', () => {
    const blaeser = { customTags: { 'Bläserklasse': true }, zugewiesenZu: '05G1' };
    const setzeKlasse = (alle: Student[]) => {
        setze(alle);
        const namen = [...new Set(alle.map(s => s.zugewiesenZu!))];
        domainState.klassen = namen.map(name => ({ name, typ: 'R', max: 30, targetSpan: 0, mitglieder: [] }));
        domainState.klassen.forEach(k => k.mitglieder.push(...domainState.rawStudentsData.filter(s => s.zugewiesenZu === k.name)));
    };

    it('meldet jedes Paar einmal, auch wenn beide einander nennen', () => {
        domainState.selectProfile('j7');
        setzeKlasse([
            mk(1, 'Anna Abel', { dn1: 'Bea Berg', zugewiesenZu: '07R1' }),
            mk(2, 'Bea Berg', { dn1: 'Anna Abel', zugewiesenZu: '07R1' }),
            mk(3, 'Cem Coban', { dn1: 'Anna Abel', zugewiesenZu: '07R2' })
        ]);
        const { separationConflicts } = sammleWarnungen();
        expect(separationConflicts.map(k => [k.s1.id, k.s2.id, k.klasse, k.grund])).toEqual([[1, 2, '07R1', null]]);
        expect(domainState.kennzahlen.konflikte).toBe(1);
        expect(domainState.rawStudentsData.map(s => domainState.hasConflict(s))).toEqual([true, true, false]);
    });

    it('sagt bei zwei Bläserkindern dazu, warum die Verteilung sie nicht trennen kann', () => {
        domainState.selectProfile('j5');
        setzeKlasse([mk(1, 'Anna Abel', { ...blaeser, dn1: 'Bea Berg' }), mk(2, 'Bea Berg', blaeser)]);
        expect(sammleWarnungen().separationConflicts[0].grund).toContain('Beide gehören in die Bläserklasse');
    });

    it('nennt die Fixierung, wenn beide von Hand gesetzt sind', () => {
        domainState.selectProfile('j7');
        const fest = { zugewiesenZu: '07R1', isLocked: true };
        setzeKlasse([mk(1, 'Anna Abel', { ...fest, dn1: 'Bea Berg' }), mk(2, 'Bea Berg', fest)]);
        expect(sammleWarnungen().separationConflicts[0].grund).toBe('Beide sind in dieser Klasse fixiert.');
    });
});

describe('sammleWarnungen – Überbelegung', () => {
    it('beginnt beim ersten Platz zu viel, wie in der Kopfzeile', () => {
        domainState.selectProfile('j7');
        setze([]);
        const klasse = (n: number) => ({ name: '07R1', typ: 'R', max: 3, targetSpan: 0, mitglieder: Array.from({ length: n }, (_, i) => mk(i + 1, `Kind ${i}`)) });
        domainState.klassen = [klasse(3)];
        expect(sammleWarnungen().overloadWarnings).toHaveLength(0);
        domainState.klassen = [klasse(4)];
        expect(sammleWarnungen().overloadWarnings).toHaveLength(1);
        expect(domainState.overfilledClasses).toHaveLength(1);
    });
});
