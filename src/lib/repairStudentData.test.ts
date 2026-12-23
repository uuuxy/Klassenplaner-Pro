import { describe, it, expect } from 'vitest';
import { repairStudentData } from './persistence';

/**
 * repairStudentData verarbeitet Rohdaten aus Projektdateien und dem localStorage.
 * Diese Daten sind nicht vertrauenswürdig: sie können aus einer älteren Version
 * stammen, von Hand bearbeitet oder schlicht kaputt sein. Die Funktion muss daraus
 * immer einen wohlgeformten Schüler machen, statt später an anderer Stelle zu werfen.
 */
describe('repairStudentData', () => {
    it('übernimmt saubere Daten unverändert', () => {
        const s = repairStudentData({
            id: 7, nachname: 'Müller', vorname: 'Max', fullname: 'Müller Max',
            geschlecht: 'M', schulform: 'R', bku: true, spanisch: true, hasFSP: false
        });
        expect(s.id).toBe(7);
        expect(s.nachname).toBe('Müller');
        expect(s.schulform).toBe('R');
        expect(s.bku).toBe(true);
    });

    it('verträgt Zahlen in Textfeldern', () => {
        const s = repairStudentData({ id: 1, nachname: 2024, vorname: 5, schulform: 'R' });
        expect(s.nachname).toBe('2024');
        expect(s.vorname).toBe('5');
    });

    it('verträgt null und undefined in allen Feldern', () => {
        const s = repairStudentData({
            id: 1, nachname: null, vorname: undefined, fullname: null,
            w1: null, dn1: undefined, schulform: 'R', customTags: null, rawData: undefined
        });
        expect(s.nachname).toBe('');
        expect(s.vorname).toBe('');
        expect(s.w1).toBe('');
        expect(s.customTags).toEqual({});
        expect(s.rawData).toEqual({});
    });

    it('verträgt ein komplett leeres Objekt', () => {
        const s = repairStudentData({});
        expect(s.schulform).toBe('R');
        expect(s.fullname).toBe('');
        expect(s.geschlecht).toBe('M');
        expect(s.isLocked).toBe(false);
    });

    it('verträgt null und Nicht-Objekte als Eingabe', () => {
        for (const eingabe of [null, undefined, 'text', 42, []]) {
            const s = repairStudentData(eingabe);
            expect(s.schulform).toBe('R');
            expect(s.fullname).toBe('');
        }
    });

    it('wehrt falsch getypte customTags und rawData ab', () => {
        const s = repairStudentData({ id: 1, schulform: 'R', customTags: 'kaputt', rawData: [1, 2, 3] });
        expect(s.customTags).toEqual({});
        expect(s.rawData).toEqual({});
    });

    it('stuft unbekannte Schulformen als "schwebend" ein statt sie durchzulassen', () => {
        // Früher blieb der Rohwert stehen ("M" -> schulform "M"). Solche Schüler
        // passten in keine Klasse, erschienen in keiner Spalte und tauchten auch
        // nicht unter "Unverteilt" auf - sie verschwanden lautlos aus der Planung.
        for (const roh of ['M', 'X', 'Klasse 7', '?', '123']) {
            expect(repairStudentData({ id: 1, schulform: roh }).schulform, roh).toBe('schwebend');
        }
    });

    it('erkennt gültige Schulformen weiterhin korrekt', () => {
        for (const roh of ['R', 'Realschule', 'GYM', 'Gymnasium', 'g']) {
            expect(repairStudentData({ id: 1, schulform: roh }).schulform, roh).toBe('R');
        }
        for (const roh of ['H', 'Hauptschule', 'F', 'Förderstufe', 'FOE']) {
            expect(repairStudentData({ id: 1, schulform: roh }).schulform, roh).toBe('H');
        }
    });

    it('erkennt "schwebend" unabhängig von der Schreibweise', () => {
        expect(repairStudentData({ schulform: 'Schwebend' }).schulform).toBe('schwebend');
        expect(repairStudentData({ schulform: '  SCHWEBEND ' }).schulform).toBe('schwebend');
    });

    it('setzt BKU und Spanisch für Nicht-Realschüler zurück', () => {
        const s = repairStudentData({ id: 1, schulform: 'H', bku: true, spanisch: true });
        expect(s.schulform).toBe('H');
        expect(s.bku).toBe(false);
        expect(s.spanisch).toBe(false);
    });

    it('akzeptiert die verschiedenen Wahrheitswert-Schreibweisen', () => {
        for (const wahr of [true, 'true', 1, '1']) {
            expect(repairStudentData({ schulform: 'R', bku: wahr }).bku, String(wahr)).toBe(true);
        }
        for (const falsch of [false, 'false', 0, '0', null, undefined, 'ja']) {
            expect(repairStudentData({ schulform: 'R', bku: falsch }).bku, String(falsch)).toBe(false);
        }
    });

    it('leitet die raw-Felder aus den aufgelösten Werten ab, wenn sie fehlen', () => {
        // Altprojekte kannten rawW1/rawDn1 noch nicht.
        const s = repairStudentData({ id: 1, schulform: 'R', w1: 'Anna Meier', dn1: 'Bea Schulz' });
        expect(s.rawW1).toBe('Anna Meier');
        expect(s.rawDn1).toBe('Bea Schulz');
    });

    it('behält gesetzte raw-Felder bei', () => {
        const s = repairStudentData({
            id: 1, schulform: 'R', w1: 'Anna Meier', rawW1: 'Ana Maier'
        });
        expect(s.w1).toBe('Anna Meier');
        expect(s.rawW1).toBe('Ana Maier');
    });
});
