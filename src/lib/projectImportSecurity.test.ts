import { describe, it, expect, afterEach } from 'vitest';
import { validateProjectData } from './projectValidation';
import { repairStudentData } from './persistence';

/**
 * Prototype-Pollution beim Projekt-Import.
 *
 * Der Importpfad in dateien.ts ist: JSON.parse mit Reviver → validateProjectData
 * (zod) → importProjectData → repairStudentData. Diese Tests bilden die Kette nach und
 * belegen, dass kein Schritt den Object-Prototyp beschädigen kann.
 */

/** Identisch zum Reviver in dateien.ts (liesProjektdatei). */
const reviver = (k: string, v: unknown) =>
    (k === '__proto__' || k === 'constructor' ? undefined : v);

const geparst = (json: string) => JSON.parse(json, reviver);

afterEach(() => {
    // Sicherstellen, dass kein Test Spuren hinterlässt
    delete (Object.prototype as any).polluted;
    delete (Object.prototype as any).isAdmin;
});

describe('Projekt-Import: Prototype Pollution', () => {
    it('JSON.parse allein setzt keinen Prototyp (Eigenschaft statt Prototyp)', () => {
        // Ohne Reviver: JSON.parse legt __proto__ als EIGENE Eigenschaft an
        // (DefineOwnProperty statt Set), verändert also Object.prototype nicht.
        JSON.parse('{"__proto__": {"polluted": "ja"}}');
        expect(({} as any).polluted).toBeUndefined();
    });

    it('der Reviver entfernt __proto__ und constructor', () => {
        const data = geparst('{"__proto__": {"polluted": "ja"}, "constructor": {"x": 1}, "ok": 1}');
        expect(Object.keys(data)).toEqual(['ok']);
        expect(({} as any).polluted).toBeUndefined();
    });

    it('verschachteltes __proto__ wird ebenfalls entfernt', () => {
        const data = geparst('{"students": [{"__proto__": {"isAdmin": true}, "nachname": "Test"}]}');
        expect(Object.keys(data.students[0])).toEqual(['nachname']);
        expect(({} as any).isAdmin).toBeUndefined();
    });

    it('validateProjectData entfernt unbekannte Schlüssel', () => {
        const roh = geparst('{"students": [], "boesartig": {"x": 1}, "numR": 3}');
        const geprueft = validateProjectData(roh);
        expect('boesartig' in geprueft).toBe(false);
        expect(geprueft.numR).toBe(3);
    });

    it('überlebt einen vollständigen bösartigen Projekt-Import unbeschadet', () => {
        const boesartig = JSON.stringify({
            __proto__: { polluted: 'ja' },
            constructor: { prototype: { isAdmin: true } },
            students: [
                { nachname: 'Müller', vorname: 'Max', schulform: 'R', __proto__: { isAdmin: true } }
            ],
            customCapacities: { '07R1': 30 },
            numR: 2,
            numH: 1
        });

        const roh = geparst(boesartig);
        const geprueft = validateProjectData(roh);
        const schueler = geprueft.students.map((s: any) => repairStudentData(s));

        expect(({} as any).polluted).toBeUndefined();
        expect(({} as any).isAdmin).toBeUndefined();
        expect(schueler[0].nachname).toBe('Müller');
        expect((schueler[0] as any).isAdmin).toBeUndefined();
    });

    it('weist Nicht-Objekte und Arrays als Projektdatei ab', () => {
        for (const json of ['[1,2,3]', '"text"', 'null', '42']) {
            expect(() => validateProjectData(geparst(json)), `${json} hätte abgewiesen werden müssen`).toThrow();
        }
    });

    it('lässt customCapacities keine Nicht-Zahlen durch', () => {
        const roh = geparst('{"students": [], "customCapacities": {"07R1": "boese"}}');
        expect(() => validateProjectData(roh)).toThrow();
    });
});
