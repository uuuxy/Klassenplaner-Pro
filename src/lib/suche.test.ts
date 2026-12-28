import { describe, expect, it } from 'vitest';
import { enthaelt, inWorte } from './suche';

const findet = (getippt: string, name: string) => enthaelt(name, inWorte(getippt));

describe('Suche', () => {
    it('findet einen Namen, wie er dasteht, wie man ihn sagt und mitten im Tippen', () => {
        for (const getippt of ['Müller, Anna', 'Anna Müller', 'müller an', 'Anna ', ' ANNA', 'llerann'.slice(0, 4)]) {
            expect(findet(getippt, 'Müller Anna'), getippt).toBe(true);
        }
        expect(findet('Müller Bernd', 'Müller Anna')).toBe(false);
    });

    it('verlangt keine Zeichen, die auf der Tastatur fehlen', () => {
        expect(findet('simic', 'Šimić Đorđe')).toBe(true);
        expect(findet('dorde', 'Šimić Đorđe')).toBe(true);
        expect(findet('Lukasz', 'Żak Łukasz')).toBe(true);
        expect(findet('isik', 'Işık İpek')).toBe(true);
        expect(findet('strauss', 'Strauß Ida')).toBe(true);
        expect(findet('Šimić', 'Simic Ana')).toBe(true);
    });

    it('meint ohne Eingabe alle', () => {
        expect(inWorte(' , ')).toEqual([]);
        expect(findet('', 'Müller Anna')).toBe(true);
    });
});
