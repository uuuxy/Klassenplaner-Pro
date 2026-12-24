import { describe, it, expect } from 'vitest';
import type { Student, Klasse, SchoolFormSettings } from '../types';
import { erstelleRahmen } from './bewertung';
import { schlageVor } from './vorschlaege';

const EINSTELLUNGEN: SchoolFormSettings = {
    prioritaetWuensche: 'ausgewogen', strengesBkuLimit: true, geschlechtAusgleichen: false, spanischAusgleichen: false
};

function mk(id: number, klasse: string, o: Partial<Student> = {}): Student {
    return {
        id, nachname: `N${id}`, vorname: `V${id}`, fullname: `N${id} V${id}`,
        geschlecht: 'M', alteKlasse: '', w1: '', w2: '', w3: '', dn1: '', dn2: '',
        schulform: 'R', bku: false, spanisch: false, hasFSP: false,
        zugewiesenZu: klasse, isLocked: false, rawData: {}, customTags: {}, ...o
    };
}

function frage(id: number, kinder: Student[], max: number, profile = 'j7') {
    const namen = [...new Set(kinder.map(s => s.zugewiesenZu!))].sort();
    const klassen: Klasse[] = namen.map(name => ({
        name, typ: 'R', max, targetSpan: 0, mitglieder: kinder.filter(s => s.zugewiesenZu === name)
    }));
    const rahmen = erstelleRahmen(kinder, {
        settingsR: EINSTELLUNGEN, settingsH: EINSTELLUNGEN, fspSplitModeR: false, fspSplitModeH: false, profile
    });
    return schlageVor(id, klassen, rahmen);
}

describe('Vorschläge für ein Kind', () => {
    it('setzt die Klasse des Wunschkindes an die erste Stelle und nennt den Gewinn', () => {
        // N1 wünscht sich N2; das Kind ohne Wünsche N3 bleibt in der dritten Klasse.
        const kinder = [mk(1, '07R1', { w1: 'N2 V2' }), mk(2, '07R2'), mk(3, '07R3')];
        const [erster, zweiter] = frage(1, kinder, 5);
        expect(erster).toMatchObject({ klasse: '07R2', partner: null, wuensche: 1, ohneWunsch: -1, ueberfuellt: false });
        expect(zweiter).toMatchObject({ klasse: '07R3', wuensche: 0, ohneWunsch: 0 });
    });

    it('sucht in einer vollen Klasse den Tauschpartner, der am wenigsten verliert', () => {
        // N3 hat seinen Freund N4 in der Klasse, N5 niemanden – also geht N5.
        const kinder = [
            mk(1, '07R1', { w1: 'N2 V2' }), mk(6, '07R1'), mk(7, '07R1'), mk(8, '07R1'),
            mk(2, '07R2', { w1: 'N3 V3' }), mk(3, '07R2', { w1: 'N4 V4' }), mk(4, '07R2', { w1: 'N3 V3' }), mk(5, '07R2')
        ];
        const [v] = frage(1, kinder, 4);
        expect(v).toMatchObject({ klasse: '07R2', partner: { id: 5, name: 'V5 N5' }, wuensche: 1, ueberfuellt: false });
    });

    it('tauscht keine fixierten Kinder und sagt dann, dass die Klasse voll ist', () => {
        const kinder = [mk(1, '07R1'), mk(2, '07R2', { isLocked: true }), mk(3, '07R2', { isLocked: true })];
        expect(frage(1, kinder, 2)[0]).toMatchObject({ klasse: '07R2', partner: null, ueberfuellt: true });
    });

    it('lässt ein Förderkind nur gegen zwei Plätze herein', () => {
        // Ein Förderkind braucht zwei Plätze. Gegen ein Kind mit einem Platz liefe die Klasse über.
        const kinder = [
            mk(1, '07R1', { hasFSP: true }),
            mk(2, '07R2'), mk(3, '07R2', { hasFSP: true })
        ];
        expect(frage(1, kinder, 3)[0].partner?.id).toBe(3);
    });

    it('nennt Trennungen in beide Richtungen und stuft sie hinter alles andere', () => {
        const kinder = [mk(1, '07R1', { w1: 'N2 V2' }), mk(2, '07R2', { dn1: 'N1 V1' }), mk(3, '07R3')];
        const vorschlaege = frage(1, kinder, 5);
        expect(vorschlaege.map(v => v.klasse)).toEqual(['07R3', '07R2']);
        expect(vorschlaege[1].konflikte).toEqual(['V1 und V2 N2']);
    });

    it('kennzeichnet Klassen, die einem Musikprofil vorbehalten sind', () => {
        const kinder = [
            mk(1, '05G3'), mk(2, '05G1', { customTags: { 'Bläserklasse': true } }),
            mk(3, '05G2', { customTags: { 'Singklasse': true } }), mk(4, '05G4')
        ];
        const vorschlaege = frage(1, kinder, 5, 'j5');
        expect(vorschlaege[0]).toMatchObject({ klasse: '05G4', fremdesProfil: false });
        expect(vorschlaege.filter(v => v.fremdesProfil).map(v => v.klasse).sort()).toEqual(['05G1', '05G2']);

        // Umgekehrt genauso: Ein Bläserkind gehört in keine andere Klasse als seine eigene.
        expect(frage(2, kinder, 5, 'j5').every(v => v.fremdesProfil)).toBe(true);
    });

    it('verändert die übergebenen Kinder nicht', () => {
        const kinder = [mk(1, '07R1', { w1: 'N2 V2' }), mk(2, '07R2'), mk(3, '07R2')];
        const vorher = structuredClone(kinder);
        frage(1, kinder, 2);
        expect(kinder).toEqual(vorher);
    });

    it('hilft auch einem Kind, das noch in keiner Klasse sitzt', () => {
        const kinder = [mk(2, '07R1'), mk(3, '07R2')];
        const neu = { ...mk(1, ''), zugewiesenZu: null, w1: 'N3 V3' };
        const klassen: Klasse[] = kinder.map(s => ({ name: s.zugewiesenZu!, typ: 'R', max: 5, targetSpan: 0, mitglieder: [s] }));
        const rahmen = erstelleRahmen([...kinder, neu], {
            settingsR: EINSTELLUNGEN, settingsH: EINSTELLUNGEN, fspSplitModeR: false, fspSplitModeH: false, profile: 'j7'
        });
        expect(schlageVor(1, klassen, rahmen)[0]).toMatchObject({ klasse: '07R2', wuensche: 1 });
    });

    it('hat in der 05F1 für ein IB-Kind immer Platz, für andere nicht', () => {
        const kinder = [1, 2, 3, 4].map(id => mk(id, '05F1', { schulform: 'H', hasFSP: id < 3, isLocked: true }));
        kinder.push(mk(5, '05F2', { schulform: 'H', hasFSP: true }), mk(6, '05F2', { schulform: 'H' }));
        const klassen = ['05F1', '05F2'].map((name): Klasse =>
            ({ name, typ: 'H', max: 5, targetSpan: 0, mitglieder: kinder.filter(s => s.zugewiesenZu === name) }));
        const rahmen = erstelleRahmen(kinder, {
            settingsR: EINSTELLUNGEN, settingsH: EINSTELLUNGEN, fspSplitModeR: false, fspSplitModeH: false, profile: 'j5'
        });
        expect(schlageVor(5, klassen, rahmen)[0]).toMatchObject({ klasse: '05F1', partner: null, ueberfuellt: false });
        expect(schlageVor(6, klassen, rahmen)[0]).toMatchObject({ klasse: '05F1', ueberfuellt: true });
    });
});
