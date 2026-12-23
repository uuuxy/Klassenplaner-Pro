import { describe, it, expect } from 'vitest';
import { baueKlassenGeruest, type GeruestEingaben } from './klassenGeruest';
import type { Student } from '../types';

function schueler(anzahl: number, opts: Partial<Student> = {}): Student[] {
    return Array.from({ length: anzahl }, (_, i) => ({
        id: i + 1, nachname: `N${i}`, vorname: `V${i}`, fullname: `N${i} V${i}`,
        geschlecht: 'M', alteKlasse: '4a',
        w1: '', w2: '', w3: '', dn1: '', dn2: '',
        schulform: 'R', bku: false, spanisch: false, hasFSP: false,
        zugewiesenZu: null, isLocked: false, rawData: {}, ...opts
    }));
}

const basis = (ueberschreibe: Partial<GeruestEingaben> = {}): GeruestEingaben => ({
    profileId: 'j7', numR: 3, numH: 2, schueler: [], customCapacities: {}, ...ueberschreibe
});

describe('baueKlassenGeruest', () => {
    it('benennt die Klassen nach dem Profil', () => {
        expect(baueKlassenGeruest(basis({ profileId: 'j7' }), 'R').map(k => k.name)).toEqual(['07R1', '07R2', '07R3']);
        expect(baueKlassenGeruest(basis({ profileId: 'j7' }), 'H').map(k => k.name)).toEqual(['07H1', '07H2']);
        expect(baueKlassenGeruest(basis({ profileId: 'j5' }), 'R').map(k => k.name)).toEqual(['05G1', '05G2', '05G3']);
        expect(baueKlassenGeruest(basis({ profileId: 'j5' }), 'H').map(k => k.name)).toEqual(['05F1', '05F2']);
    });

    it('rechnet FSP-Schüler bei der Kapazität doppelt', () => {
        // 10 Köpfe, davon 4 mit FSP -> effektive Last 14, auf 2 Klassen -> 7, plus Puffer.
        const gemischt = [...schueler(6), ...schueler(4, { hasFSP: true })];
        const klassen = baueKlassenGeruest(basis({ numR: 2, schueler: gemischt }), 'R');
        expect(klassen.map(k => k.max)).toEqual([8, 8]);
    });

    it('lässt von Hand gesetzte Kapazitäten unangetastet', () => {
        const klassen = baueKlassenGeruest(
            basis({ numR: 2, schueler: schueler(20), customCapacities: { '07R1': 12 } }), 'R'
        );
        expect(klassen[0].max).toBe(12);
        expect(klassen[1].max).not.toBe(12);
    });

    it('nutzt im J5-Profil die Vorgabekapazitäten', () => {
        const eingaben = basis({ profileId: 'j5', numR: 2, numH: 2, schueler: schueler(50), defaultMaxGym: 30, defaultMaxFoe: 23 });
        expect(baueKlassenGeruest(eingaben, 'R').every(k => k.max === 30)).toBe(true);
        expect(baueKlassenGeruest(eingaben, 'H').every(k => k.max === 23)).toBe(true);
    });

    it('fällt auf die berechnete Grenze zurück, wenn die J5-Vorgabe fehlt', () => {
        // Genau hier waren die beiden früheren Fassungen auseinandergelaufen: ohne
        // diese Prüfung entstünde eine Klasse mit Kapazität 0 oder null.
        const eingaben = basis({ profileId: 'j5', numR: 2, schueler: schueler(20), defaultMaxGym: null });
        expect(baueKlassenGeruest(eingaben, 'R').every(k => k.max > 0)).toBe(true);
    });

    it('verträgt eine Klassenzahl von 0 aus beschädigtem Speicher', () => {
        const klassen = baueKlassenGeruest(basis({ numR: 0, schueler: schueler(10) }), 'R');
        expect(klassen).toHaveLength(1);
        expect(Number.isFinite(klassen[0].max)).toBe(true);
    });

    it('zählt schwebende Schüler bei keinem der beiden Zweige mit', () => {
        const gemischt = [...schueler(10), ...schueler(10, { schulform: 'schwebend' })];
        const nurR = baueKlassenGeruest(basis({ numR: 2, schueler: schueler(10) }), 'R');
        const mitSchwebenden = baueKlassenGeruest(basis({ numR: 2, schueler: gemischt }), 'R');
        expect(mitSchwebenden.map(k => k.max)).toEqual(nurR.map(k => k.max));
    });

    it('verteilt den Spanisch-Sollwert nur im J7-Profil und nur auf den R-Zweig', () => {
        const mitSpanisch = schueler(12, { spanisch: true });
        expect(baueKlassenGeruest(basis({ numR: 3, schueler: mitSpanisch }), 'R')[0].targetSpan).toBe(4);
        expect(baueKlassenGeruest(basis({ numR: 3, schueler: mitSpanisch }), 'H')[0].targetSpan).toBe(0);
        expect(baueKlassenGeruest(basis({ profileId: 'j5', numR: 3, schueler: mitSpanisch }), 'R')[0].targetSpan).toBe(0);
    });
});
