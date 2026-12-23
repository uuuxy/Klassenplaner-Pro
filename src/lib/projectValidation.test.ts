import { describe, it, expect } from 'vitest';
import { validateProjectData } from './projectValidation';
import { core } from 'zod/mini';

const ZodError = core.$ZodError;

// Übernommen aus PR #107.
describe('validateProjectData', () => {
    it('gibt ein gültiges Projekt unverändert zurück', () => {
        const gueltig = {
            students: [],
            klassen: [
                { name: '05G1', typ: 'R', max: 30, targetSpan: 15 }
            ],
            settingsR: {
                prioritaetWuensche: 'ausgewogen',
                strengesBkuLimit: true,
                geschlechtAusgleichen: false,
                spanischAusgleichen: false
            }
        };

        expect(validateProjectData(gueltig)).toEqual(gueltig);
    });

    it('wirft, wenn students fehlt', () => {
        const ungueltig = {
            klassen: [{ name: '05G1', typ: 'R', max: 30, targetSpan: 15 }]
        };

        expect(() => validateProjectData(ungueltig)).toThrowError(ZodError);
        expect(() => validateProjectData(ungueltig)).toThrowError(/students/i);
    });

    it('wirft bei ungültigem prioritaetWuensche in settingsR', () => {
        const ungueltig = {
            students: [],
            settingsR: {
                prioritaetWuensche: 'gibt-es-nicht',
                strengesBkuLimit: true,
                geschlechtAusgleichen: false,
                spanischAusgleichen: false
            }
        };

        expect(() => validateProjectData(ungueltig)).toThrowError(ZodError);
        expect(() => validateProjectData(ungueltig)).toThrowError(/prioritaetWuensche/i);
    });

    it('wirft bei falschem Typ in einem optionalen Feld', () => {
        const ungueltig = { students: [], csvHeaders: 123 };

        expect(() => validateProjectData(ungueltig)).toThrowError(ZodError);
        expect(() => validateProjectData(ungueltig)).toThrowError(/csvHeaders/i);
    });

    it('entfernt unbekannte Schlüssel', () => {
        const mitUnbekanntem = {
            students: [],
            unbekannt: 'sollte verschwinden'
        };

        const ergebnis = validateProjectData(mitUnbekanntem);

        expect(ergebnis).not.toHaveProperty('unbekannt');
        expect(ergebnis).toEqual({ students: [] });
    });

    it('gibt den Prototyp nicht weiter', () => {
        // Im Objektliteral setzt __proto__ tatsächlich den Prototyp (anders als in JSON).
        // Das Ergebnis von zod muss davon unberührt bleiben.
        const boesartig = { students: [], __proto__: { polluted: true } };

        const ergebnis = validateProjectData(boesartig);

        expect(Object.getPrototypeOf(ergebnis)).not.toHaveProperty('polluted');
        expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    });

    it('wirft, wenn die Eingabe kein Objekt ist', () => {
        expect(() => validateProjectData(null)).toThrowError(ZodError);
        expect(() => validateProjectData('text')).toThrowError(ZodError);
        expect(() => validateProjectData(123)).toThrowError(ZodError);
    });

    it('akzeptiert ein leeres students-Array', () => {
        expect(validateProjectData({ students: [] })).toEqual({ students: [] });
    });
});
