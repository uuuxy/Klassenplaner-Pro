import { describe, it, expect } from 'vitest';
import { vergleicheListen, verschmelzeSchueler } from './schuelerSync';
import type { Student } from '../types';

function mk(id: number, nachname: string, vorname: string, opts: Partial<Student> = {}): Student {
    return {
        id, nachname, vorname, fullname: `${nachname} ${vorname}`,
        geschlecht: 'M', alteKlasse: '4a',
        w1: '', w2: '', w3: '', dn1: '', dn2: '',
        schulform: 'R', bku: false, spanisch: false, hasFSP: false,
        zugewiesenZu: null, isLocked: false, rawData: {}, ...opts
    };
}

describe('verschmelzeSchueler', () => {
    it('behält Klassenzuweisung und Fixierung bekannter Schüler', () => {
        // Der Kern des Ganzen: Eine korrigierte Liste mitten in der Arbeit darf die
        // bereits geleistete Einteilung nicht wegwerfen.
        const vorhanden = [mk(1, 'Müller', 'Leon', { zugewiesenZu: '05G2', isLocked: true, alteKlasse: '4a' })];
        const ausDatei = [mk(99, 'Müller', 'Leon', { alteKlasse: '4c' })];

        const ergebnis = verschmelzeSchueler(vorhanden, ausDatei);

        expect(ergebnis).toHaveLength(1);
        expect(ergebnis[0].zugewiesenZu).toBe('05G2');
        expect(ergebnis[0].isLocked).toBe(true);
        expect(ergebnis[0].id).toBe(1);          // die bestehende Identität bleibt
        expect(ergebnis[0].alteKlasse).toBe('4c'); // Sachdaten kommen aus der Datei
    });

    it('nimmt neue Schüler ohne Zuweisung und ohne Fixierung auf', () => {
        const vorhanden = [mk(7, 'Müller', 'Leon', { zugewiesenZu: '05G1' })];
        const ausDatei = [mk(1, 'Müller', 'Leon'), mk(2, 'Yılmaz', 'Elif', { isLocked: true, zugewiesenZu: '05G3' })];

        const ergebnis = verschmelzeSchueler(vorhanden, ausDatei);

        const neu = ergebnis.find(s => s.nachname === 'Yılmaz')!;
        expect(neu.zugewiesenZu).toBeNull();
        expect(neu.isLocked).toBe(false);
        // Neue IDs setzen über der höchsten bestehenden auf, damit nichts kollidiert.
        expect(neu.id).toBeGreaterThan(7);
    });

    it('entfernt Schüler, die nicht mehr in der Datei stehen', () => {
        const vorhanden = [mk(1, 'Müller', 'Leon'), mk(2, 'Weber', 'Mia', { zugewiesenZu: '05G1' })];
        const ausDatei = [mk(1, 'Müller', 'Leon')];

        const ergebnis = verschmelzeSchueler(vorhanden, ausDatei);

        expect(ergebnis.map(s => s.nachname)).toEqual(['Müller']);
    });

    it('übernimmt die Rohfelder aus der Datei für die spätere Namensauflösung', () => {
        // Ohne das liefe die Auflösung auf den bereits aufgelösten Namen des alten
        // Stands statt auf dem, was wirklich in der neuen Datei steht.
        const vorhanden = [mk(1, 'Müller', 'Leon', { w1: 'Weber Mia', rawW1: 'Weber Mia' })];
        const ausDatei = [mk(1, 'Müller', 'Leon', { w1: 'Wbeer Mia', rawW1: 'Wbeer Mia' })];

        const ergebnis = verschmelzeSchueler(vorhanden, ausDatei);

        expect(ergebnis[0].rawW1).toBe('Wbeer Mia');
    });

    it('füllt beim Aktualisieren fehlende Rohfelder aus den aufgelösten Werten', () => {
        // Sicherheitsnetz für den Fall, dass ein Datensatz ohne Rohfelder ankommt.
        // Der Parser setzt sie zwar immer, aber ohne den Rückfall stünde hier sonst
        // undefined und die Namensauflösung liefe ins Leere.
        const vorhanden = [mk(1, 'Müller', 'Leon', { rawW1: 'Alt' })];
        const ausDatei = [mk(1, 'Müller', 'Leon', { w1: 'Weber Mia', rawW1: undefined })];

        expect(verschmelzeSchueler(vorhanden, ausDatei)[0].rawW1).toBe('Weber Mia');
    });

    it('übernimmt die Rohfelder eines Neuzugangs unverändert aus der Datei', () => {
        const ergebnis = verschmelzeSchueler([], [mk(1, 'Müller', 'Leon', { w1: 'Weber Mia', rawW1: 'Wbeer Mia' })]);
        expect(ergebnis[0].rawW1).toBe('Wbeer Mia');
    });

    it('verträgt eine leere Ausgangsliste und eine leere Datei', () => {
        expect(verschmelzeSchueler([], [])).toEqual([]);
        expect(verschmelzeSchueler([mk(1, 'Müller', 'Leon')], [])).toEqual([]);
        expect(verschmelzeSchueler([], [mk(1, 'Müller', 'Leon')])).toHaveLength(1);
    });
});

describe('vergleicheListen', () => {
    it('nennt Neuzugänge und fehlende Kinder', () => {
        const plan = [mk(1, 'Müller', 'Leon'), mk(2, 'Weber', 'Mia')];
        const { neu, fehlen } = vergleicheListen(plan, [mk(1, 'Müller', 'Leon'), mk(2, 'Yılmaz', 'Elif')]);

        expect(neu.map(s => s.fullname)).toEqual(['Yılmaz Elif']);
        expect(fehlen.map(s => s.fullname)).toEqual(['Weber Mia']);
    });

    it('sagt dasselbe voraus, was das Verschmelzen tut', () => {
        // Liefen die Schlüssel beider auseinander, fragte das Programm nach den falschen Kindern.
        const plan = [mk(1, 'Müller', 'Leon'), mk(2, 'Weber', 'Mia'), mk(3, 'Kaya', 'Can')];
        const datei = [mk(1, ' müller', 'LEON '), mk(2, 'Klein', 'Ida')];
        const { neu, fehlen } = vergleicheListen(plan, datei);
        const danach = verschmelzeSchueler(plan, datei).map(s => s.id);

        expect(plan.filter(s => !danach.includes(s.id))).toEqual(fehlen);
        expect(danach).toHaveLength(plan.length - fehlen.length + neu.length);
    });
});
