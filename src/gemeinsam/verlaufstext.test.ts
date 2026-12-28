import { describe, expect, it } from 'vitest';
import type { Teil } from './dokument';
import { einzelheiten, getan, type Benennung, type Verlaufszeile } from './verlaufstext';

const B: Benennung = { klasse: s => (s === '07R2' ? '7b' : s), zweig: { R: 'Realschule', H: 'Hauptschule' } };

const zeile = (teile: Teil[], mehr: Partial<Verlaufszeile> = {}): Verlaufszeile => ({
    nr: 1, zeit: '2026-12-23T10:00:00Z', teile, namen: { 1: 'Bauer Emil', 2: 'Kaya Emir' }, anzahl: 1,
    person: { p: 0, name: 'K. Meier', kuerzel: 'KM' }, ...mehr
});
const kind = (f: string | undefined, alt: unknown, neu: unknown, id = '1'): Teil => ({ b: 'kind', id, f, alt, neu });
const plan = (f: string, neu: unknown): Teil => ({ b: 'plan', id: 'plan', f, alt: null, neu });
const text = (...teile: Teil[]) => einzelheiten(zeile(teile), B);

describe('Verlaufstexte', () => {
    it('nennt, was jemand im Ganzen getan hat, und in welchem Zweig', () => {
        expect(getan('wuerfeln', 'H', B)).toBe('neu gewürfelt (Hauptschule)');
        expect(getan('neue-liste', '', B)).toBe('eine neue Schülerliste geladen');
        expect(getan('abschliessen', '', B)).toBe('den Plan abgeschlossen');
        expect(text(plan('abgeschlossen', true))).toEqual([]);
        // Eine einzelne Änderung von Hand steht schon in den Einzelheiten.
        expect(getan(undefined, undefined, B)).toBe('');
    });

    it('sagt beim Verschieben, woher und wohin, ohne das Fixieren eigens zu erwähnen', () => {
        expect(text(kind('zugewiesenZu', '07R1', '07R2'), kind('isLocked', false, true))).toEqual(['Bauer Emil: 07R1 → 7b']);
        expect(text(kind('zugewiesenZu', null, '07R1'))).toEqual(['Bauer Emil: unverteilt → 07R1']);
        expect(text(kind('isLocked', false, true))).toEqual(['Bauer Emil: fixiert']);
        expect(text(kind('isLocked', true, false))).toEqual(['Bauer Emil: Fixierung gelöst']);
    });

    it('fasst alles zu einem Kind in einem Satz zusammen', () => {
        expect(text(
            kind('rawW1', '', 'Kaya Emir'), kind('bku', false, true), kind('merkmal:VM', undefined, true),
            kind('schulform', 'R', 'schwebend'), kind('nachname', 'Kaja', 'Kaya', '2')
        )).toEqual([
            'Bauer Emil: Wunsch 1: – → Kaya Emir, BKU: ja, VM: ja, Realschule → Zweig offen',
            'Kaya Emir: Nachname: Kaja → Kaya'
        ]);
        expect(text(kind('rawData', {}, { Bemerkung: 'neu' }))).toEqual(['Bauer Emil: weitere Angaben geändert']);
    });

    it('nennt neue und entfernte Kinder', () => {
        expect(text(kind(undefined, null, { nachname: 'Bauer' }), kind(undefined, { nachname: 'Kaya' }, null, '2')))
            .toEqual(['Bauer Emil kam dazu', 'Kaya Emir wurde entfernt']);
    });

    it('beschreibt Einstellungen des Plans und lässt weg, was niemandem etwas sagt', () => {
        expect(text(
            plan('numR', 4), plan('defaultMaxFoe', 20), plan('settingsR:strengesBkuLimit', true), plan('platz:07R2', 31),
            plan('platz:07R2', 1), plan('platz:07R2', null), plan('name:07R1', '7a'), plan('name:07R1', null), plan('csvHeaders', 'Nachname'),
            plan('settingsR:unbekannt', 1)
        )).toEqual([
            'Klassen in Realschule: 4', 'Plätze je Klasse in Hauptschule: 20', 'Strenges BKU-Limit in Realschule: ja',
            '7b: 31 Plätze', '7b: 1 Platz', '7b: übliche Größe', '07R1 heißt jetzt 7a', '07R1 heißt wieder 07R1'
        ]);
    });

    it('zählt nur noch, wenn es viele sind', () => {
        // So kommt es vom Server: ohne Namen, `alt` und `neu` sagen nur, ob es den Eintrag gab.
        const viele = [
            kind(undefined, false, true, '1'), kind(undefined, true, false, '2'), kind(undefined, true, false, '3'),
            kind('zugewiesenZu', undefined, undefined, '4'), kind('isLocked', undefined, undefined, '4'),
            kind('bku', undefined, undefined, '5')
        ];
        expect(einzelheiten(zeile(viele, { namen: undefined, anzahl: 13 }), B)).toEqual([
            '1 Kind kam dazu', '2 Kinder wurden entfernt', '1 Kind sitzt jetzt woanders', '1 Kind geändert'
        ]);
        expect(einzelheiten(zeile([], { kinder: 78 }), B)).toEqual(['78 Kinder']);
    });
});
