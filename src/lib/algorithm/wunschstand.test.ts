import { describe, it, expect } from 'vitest';
import type { Student } from '../types';
import { addToMap } from './namensIndex';
import { beurteileWunsch, bliebOhneWunsch, wunschErfuellbar } from './wunschstand';

function mk(id: number, name: string, o: Partial<Student> = {}): Student {
    return {
        id, nachname: name, vorname: '', fullname: name,
        geschlecht: 'M', alteKlasse: '', w1: '', w2: '', w3: '', dn1: '', dn2: '',
        schulform: 'R', bku: false, spanisch: false, hasFSP: false,
        zugewiesenZu: null, isLocked: false, rawData: {}, ...o
    };
}

const index = (...kinder: Student[]) => {
    const map = new Map<string, Student[]>();
    kinder.forEach(k => addToMap(map, k));
    return map;
};

describe('Stand eines Wunsches', () => {
    const anna = mk(1, 'Anna', { zugewiesenZu: '05G3' });

    it.each([
        ['erfuellt', 'sitzt in derselben Klasse', { zugewiesenZu: '05G3' }],
        ['offen', 'sitzt in einer anderen Klasse', { zugewiesenZu: '05G4' }],
        ['offen', 'ist noch nicht verteilt', { zugewiesenZu: null }],
        ['unmoeglich', 'gehört in den anderen Zweig', { schulform: 'H', zugewiesenZu: '05F1' }],
        ['unmoeglich', 'gehört in die Bläserklasse', { zugewiesenZu: '05G1', customTags: { 'Bläserklasse': true } }],
        ['erfuellt', 'sitzt trotz Bläserprofil mit in der Klasse', { zugewiesenZu: '05G3', customTags: { 'Bläserklasse': true } }],
        ['unmoeglich', 'soll von ihm getrennt sein', { zugewiesenZu: '05G4', dn1: 'Anna' }],
        ['erfuellt', 'sitzt trotz Trennung mit in der Klasse', { zugewiesenZu: '05G3', dn2: 'anna' }]
    ] as const)('ist "%s", wenn das Wunschkind %s', (stand, _, wo) => {
        const ben = mk(2, 'Ben', wo as Partial<Student>);
        expect(beurteileWunsch(anna, 'BEN', index(anna, ben), 'j5')).toBe(stand);
    });

    it('eine Trennung gilt, gleich wer von beiden sie eingetragen hat', () => {
        const ben = mk(2, 'Ben', { zugewiesenZu: '05G4' });
        const cem = mk(3, 'Cem', { zugewiesenZu: '05G3', dn2: 'BEN' });
        expect(beurteileWunsch(cem, 'Ben', index(ben, cem), 'j7')).toBe('unmoeglich');
        expect(beurteileWunsch(ben, 'Cem', index(ben, cem), 'j7')).toBe('unmoeglich');
    });

    it('kennt das Musikprofil nur im Gymnasium der 5', () => {
        const blaeser = { customTags: { 'Bläserklasse': true } };
        const ben = mk(2, 'Ben', blaeser);
        expect(wunschErfuellbar(anna, 'Ben', index(anna, ben), 'j7')).toBe(true);
        const [cem, dana] = [mk(3, 'Cem', { schulform: 'H' }), mk(4, 'Dana', { schulform: 'H', ...blaeser })];
        expect(wunschErfuellbar(cem, 'Dana', index(cem, dana), 'j5')).toBe(true);
    });

    it('meldet einen Namen, den es nicht gibt, als unbekannt', () => {
        expect(beurteileWunsch(anna, 'Bne', index(anna), 'j5')).toBe('unbekannt');
    });

    it('zählt den Wunsch auf sich selbst nicht, den auf ein gleichnamiges Kind schon', () => {
        expect(beurteileWunsch(anna, 'Anna', index(anna), 'j5')).toBeNull();
        const andereAnna = mk(9, 'Anna', { zugewiesenZu: '05G4' });
        expect(beurteileWunsch(anna, 'Anna', index(anna, andereAnna), 'j5')).toBe('offen');
    });

    it('genügt bei Namensgleichen einer in der Klasse', () => {
        const fern = mk(2, 'Ben', { zugewiesenZu: '05G4' });
        const nah = mk(3, 'Ben', { zugewiesenZu: '05G3' });
        expect(beurteileWunsch(anna, 'Ben', index(anna, fern, nah), 'j5')).toBe('erfuellt');
    });
});

describe('Kinder ohne Wunschkind', () => {
    it('sind nur solche, denen eines möglich gewesen wäre', () => {
        expect(bliebOhneWunsch(['offen', 'unmoeglich', null])).toBe(true);
        expect(bliebOhneWunsch(['offen', 'erfuellt'])).toBe(false);
        expect(bliebOhneWunsch(['unmoeglich', 'unbekannt'])).toBe(false);
        expect(bliebOhneWunsch([null, null, null])).toBe(false);
    });
});
