import { describe, it, expect } from 'vitest';
import { vergleicheListen, verschmelzeSchueler } from './schuelerSync';
import { parseCSV } from '../parser/csvParser';
import type { Student } from '../types';

const KOPF = 'Nachname;Vorname;Geschlecht;Klasse;Schulform;BKU;Nummer';
const lies = (kopf: string, ...zeilen: string[]) => parseCSV([kopf, ...zeilen].join('\n'), ['BKU', 'Spanisch']);

/** Ein Plan nach dem Einlesen der ersten Liste, und je Kind, was danach von Hand geschah. */
function plan(erste: ReturnType<typeof lies>, ...vonHand: Partial<Student>[]) {
    const kinder = erste.students.map((s, i) => ({ ...s, ...vonHand[i] }));
    return {
        kinder,
        aktualisiere: (neue: ReturnType<typeof lies>, gemerkt = erste.spalten) => verschmelzeSchueler(kinder, gemerkt, neue),
        vergleiche: (neue: ReturnType<typeof lies>) => vergleicheListen(kinder, erste.spalten, neue)
    };
}

describe('verschmelzeSchueler', () => {
    it('behält Klasse, Fixierung und Nummer und übernimmt, was auf der Liste anders ist', () => {
        // Der Kern des Ganzen: Eine korrigierte Liste mitten in der Arbeit darf die
        // bereits geleistete Einteilung nicht wegwerfen.
        const p = plan(lies(KOPF, 'Birke;Tom;m;6a;R;;7', 'Müller;Leon;m;6a;R;;8'), {}, { zugewiesenZu: '07R2', isLocked: true });
        const [leon, tom] = p.aktualisiere(lies(KOPF, 'Müller;Leon;m;6c;R;;8', 'Birke;Tom;m;6a;R;;9'));

        expect(leon).toMatchObject({ id: 2, zugewiesenZu: '07R2', isLocked: true, alteKlasse: '6c' });
        // Auch eine Spalte, mit der das Programm nichts anfängt, steht danach neu in der Ausgabe.
        expect(tom.rawData.Nummer).toBe('9');
    });

    it('lässt stehen, was von Hand eingetragen ist und worüber die Liste nichts Neues sagt', () => {
        // Die Liste hat keine Spalte für Wünsche, Trennungen und Förderschwerpunkt. Früher waren sie danach alle weg.
        const erste = lies(KOPF, 'Ahorn;Mia;w;6a;;;1');
        const vonHand = {
            w1: 'Birke Tom', rawW1: 'Birke Tom', dn1: 'Linde Max', rawDn1: 'Linde Max', hasFSP: true, bku: true,
            alteKlasse: '6b', schulform: 'R', geschlecht: 'M', geschlechtGeraten: false
        };
        const [mia, tom] = plan(erste, vonHand).aktualisiere(lies(KOPF, 'Ahorn;Mia;w;6a;;;1', 'Birke;Tom;m;6a;R;;2'));
        expect(mia).toMatchObject(vonHand);
        expect(tom.id).toBe(2);
    });

    it('nimmt die Liste, wo sie sich seit dem letzten Mal geändert hat', () => {
        const erste = lies(KOPF, 'Ahorn;Mia;w;6a;R;x;1');
        const [mia] = plan(erste, { alteKlasse: '6b', bku: false }).aktualisiere(lies(KOPF, 'Ahorn;Mia;w;6d;R;x;1'));
        expect(mia).toMatchObject({ alteKlasse: '6d', bku: false });
    });

    it('übernimmt eine neue Spalte und behält, was in einer weggefallenen stand', () => {
        const p = plan(lies(KOPF, 'Ahorn;Mia;w;6a;R;x;1'));
        const [mia] = p.aktualisiere(lies('Nachname;Vorname;Wunsch 1 Name;Wunsch 1 Vorname', 'Ahorn;Mia;Birke;Tom'));
        expect(mia).toMatchObject({ alteKlasse: '6a', schulform: 'R', bku: true, geschlecht: 'W', geschlechtGeraten: false, rawW1: 'Birke Tom', w1: 'Birke Tom' });
    });

    it('liest BKU neu, wenn ein Kind laut Liste den Zweig wechselt', () => {
        const p = plan(lies(KOPF, 'Ahorn;Mia;w;6a;H;x;1', 'Birke;Tom;m;6a;R;x;2'));
        expect(p.kinder.map(s => s.bku)).toEqual([false, true]);
        expect(p.aktualisiere(lies(KOPF, 'Ahorn;Mia;w;6a;R;x;1', 'Birke;Tom;m;6a;H;x;2')).map(s => [s.schulform, s.bku])).toEqual([['R', true], ['H', false]]);
    });

    it('erkennt ein Kind wieder, dessen Name im Programm berichtigt ist', () => {
        const berichtigt = () => plan(lies(KOPF, 'Ahron;Mia;w;6a;R;;1'), { nachname: 'Ahorn', fullname: 'Ahorn Mia', zugewiesenZu: '07R1' });
        // Das Sekretariat schreibt noch falsch, hat es selbst berichtigt oder ändert es noch einmal.
        for (const [aufDerListe, imPlan] of [['Ahron', 'Ahorn'], ['Ahorn', 'Ahorn']]) {
            const neue = lies(KOPF, `${aufDerListe};Mia;w;6b;R;;1`);
            expect(berichtigt().vergleiche(neue)).toEqual({ neu: [], fehlen: [] });
            expect(berichtigt().aktualisiere(neue)).toMatchObject([{ id: 1, nachname: imPlan, zugewiesenZu: '07R1', alteKlasse: '6b' }]);
        }
        expect(berichtigt().vergleiche(lies(KOPF, 'Ahornblatt;Mia;w;6a;R;;1')).neu).toHaveLength(1);
    });

    it('verwechselt niemanden, wenn die Namensspalte keine Überschrift hat', () => {
        const ohne = (...zeilen: string[]) => lies(';;Geschlecht;Klasse', ...zeilen);
        const p = plan(ohne('Ahorn;Mia;w;6a'), { zugewiesenZu: '07R1' });
        p.kinder.push({ ...p.kinder[0], id: 2, nachname: 'Zeder', vorname: 'Neo', fullname: 'Zeder Neo', rawData: {} });
        const { neu, fehlen } = p.vergleiche(ohne('Ahorn;Mia;w;6a', 'Birke;Tom;m;6a'));
        expect([neu.map(s => s.nachname), fehlen.map(s => s.nachname)]).toEqual([['Birke'], ['Zeder']]);
    });

    it('vergleicht bei einem Plan ohne gemerkte Spalten nach den Überschriften der neuen Liste', () => {
        const erste = lies(KOPF, 'Ahorn;Mia;w;6a;R;;1', 'Birke;Tom;m;6a;R;;2');
        const [mia, tom] = plan(erste, { alteKlasse: '6c' }).aktualisiere(lies(KOPF, 'Ahorn;Mia;w;6a;R;;1', 'Birke;Tom;m;6b;R;;2'), {});
        expect([mia.alteKlasse, tom.alteKlasse]).toEqual(['6c', '6b']);
    });

    it('nimmt neue Schüler ohne Zuweisung und ohne Fixierung auf und zählt ihre Nummern weiter', () => {
        const p = plan(lies(KOPF, 'Müller;Leon;m;6a;R;;1'), { id: 7, zugewiesenZu: '07R1', isLocked: true });
        expect(p.aktualisiere(lies(KOPF, 'Yılmaz;Elif;w;6a;R;;2', 'Müller;Leon;m;6a;R;;1')).map(s => [s.nachname, s.id, s.zugewiesenZu, s.isLocked]))
            .toEqual([['Yılmaz', 8, null, false], ['Müller', 7, '07R1', true]]);
    });

    it('entfernt Schüler, die nicht mehr in der Datei stehen', () => {
        const p = plan(lies(KOPF, 'Müller;Leon;m;6a;R;;1', 'Weber;Mia;w;6a;R;;2'));
        expect(p.aktualisiere(lies(KOPF, 'Müller;Leon;m;6a;R;;1')).map(s => s.nachname)).toEqual(['Müller']);
    });
});

describe('vergleicheListen', () => {
    it('hält zwei Kinder mit demselben Namen auseinander', () => {
        const meier = (klasse: string, nummer: number) => `Meier;Anna;w;${klasse};R;;${nummer}`;
        const p = () => plan(lies(KOPF, meier('6a', 1), meier('6b', 2)), { zugewiesenZu: '07R1' }, { zugewiesenZu: '07R2' });
        const sitzt = (...zeilen: string[]) => p().aktualisiere(lies(KOPF, ...zeilen)).map(s => [s.id, s.alteKlasse, s.zugewiesenZu]);

        // In umgekehrter Reihenfolge, damit nicht der Zufall hilft.
        expect(sitzt(meier('6b', 2), meier('6a', 1))).toEqual([[2, '6b', '07R2'], [1, '6a', '07R1']]);
        // Beide haben die Klasse getauscht: Die Nummer verrät noch, wer wer ist, sonst nichts.
        expect(sitzt(meier('6c', 2), meier('6d', 1))).toEqual([[2, '6c', '07R2'], [1, '6d', '07R1']]);
        // Eine ist weggezogen, eine dritte kommt dazu.
        expect(p().vergleiche(lies(KOPF, meier('6b', 2))).fehlen.map(s => s.id)).toEqual([1]);
        expect(p().vergleiche(lies(KOPF, meier('6c', 3), meier('6a', 1), meier('6b', 2))).neu.map(s => s.alteKlasse)).toEqual(['6c']);
    });

    it('sagt dasselbe voraus, was das Verschmelzen tut', () => {
        // Liefen die Schlüssel beider auseinander, fragte das Programm nach den falschen Kindern.
        const p = plan(lies(KOPF, 'Müller;Leon;m;6a;R;;1', 'Weber;Mia;w;6a;R;;2', 'Kaya;Can;m;6a;R;;3'));
        const neue = lies(KOPF, ' müller;LEON ;m;6a;R;;1', 'Klein;Ida;w;6a;R;;4');
        const { neu, fehlen } = p.vergleiche(neue);
        const danach = p.aktualisiere(neue).map(s => s.id);

        expect(neu.map(s => s.fullname)).toEqual(['Klein Ida']);
        expect(fehlen.map(s => s.fullname)).toEqual(['Weber Mia', 'Kaya Can']);
        expect(danach).toEqual([1, 4]);
    });
});
