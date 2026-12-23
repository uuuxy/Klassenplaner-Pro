import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { DomainState } from './domain.svelte';
import { uiState } from './ui.svelte';
import type { ProjectData, Student } from '../types';

/** Was die Übersicht über das Board hinaus kann: tauschen, Würfe vergleichen, Beziehungen zeigen. */

function mk(id: number, o: Partial<Student> = {}): Student {
    return {
        id, nachname: `N${id}`, vorname: `V${id}`, fullname: `N${id} V${id}`,
        geschlecht: id % 2 ? 'M' : 'W', alteKlasse: '4a',
        w1: '', w2: '', w3: '', dn1: '', dn2: '',
        schulform: 'R', bku: false, spanisch: false, hasFSP: false,
        zugewiesenZu: null, isLocked: false, rawData: {}, customTags: {}, ...o
    };
}

let state: DomainState;
const wuerfeln = (umfang: 'ALL' | 'R' | 'H' = 'R') => {
    state.shuffleAndDistribute(true, umfang);
    vi.runAllTimers();
};
const plaetze = (typ = 'R') => state.rawStudentsData
    .filter(s => s.schulform === typ).map(s => [s.id, s.zugewiesenZu, s.isLocked]);
const kind = (id: number) => state.rawStudentsData.find(s => s.id === id)!;

beforeEach(() => {
    vi.useFakeTimers();
    state = new DomainState();
    state.selectProfile('j7');
    const alle = [
        ...Array.from({ length: 60 }, (_, i) => mk(i + 1)),
        ...Array.from({ length: 20 }, (_, i) => mk(i + 101, { schulform: 'H' }))
    ];
    alle.forEach((s, i) => { s.w1 = alle[(i * 7 + 3) % 60].fullname; });
    state.rawStudentsData = alle;
    state.allNamesInList = new Set(alle.map(s => s.fullname.toLowerCase()));
    uiState.activeTab = 'R';
    uiState.hoveredStudent = null;
    uiState.gewaehltId = null;
    uiState.boardAnsicht = 'uebersicht';
    wuerfeln('ALL');
});
afterEach(() => vi.useRealTimers());

describe('Tauschen', () => {
    it('setzt beide Kinder um, fixiert sie und ist mit einem Schritt rückgängig', () => {
        const [a, b] = [state.klassen[0].mitglieder[0], state.klassen[1].mitglieder[0]];
        const vorher = plaetze();
        const groessen = state.klassen.map(k => k.mitglieder.length);

        state.tauscheSchueler(a.id, b.id);
        expect([kind(a.id).zugewiesenZu, kind(b.id).zugewiesenZu]).toEqual([state.klassen[1].name, state.klassen[0].name]);
        expect(kind(a.id).isLocked && kind(b.id).isLocked).toBe(true);
        expect(state.klassen.map(k => k.mitglieder.length)).toEqual(groessen);

        state.undo();
        expect(plaetze()).toEqual(vorher);
    });

    it('geht nicht über den Zweig hinweg', () => {
        const vorher = [plaetze('R'), plaetze('H')];
        state.tauscheSchueler(1, 101);
        expect([plaetze('R'), plaetze('H')]).toEqual(vorher);
        expect(state.canUndo).toBe(true); // nur das Würfeln, kein leerer Schritt
        expect(state.undoStack).toHaveLength(1);
    });

    it('ein ausgeführter Vorschlag bringt genau, was er versprochen hat', () => {
        const ohne = state.rawStudentsData.filter(s => s.schulform === 'R' && state.istOhneWunsch(s));
        for (const s of [...ohne.slice(0, 3), kind(5), kind(17)]) {
            for (const v of state.vorschlaegeFuer(s)) {
                const vorher = state.kennzahlenFuer('R');
                if (v.partner) state.tauscheSchueler(s.id, v.partner.id);
                else state.moveStudent(s.id, v.klasse);
                const nachher = state.kennzahlenFuer('R');
                expect(nachher.erfuellt - vorher.erfuellt, `${s.fullname} nach ${v.klasse}`).toBe(v.wuensche);
                expect(nachher.ohneWunsch - vorher.ohneWunsch).toBe(v.ohneWunsch);
                state.undo();
            }
        }
    });

    it('stimmt auch für ein Kind, das noch in keiner Klasse sitzt', () => {
        const s = kind(5);
        const klasse = state.klassen.find(k => k.name === s.zugewiesenZu)!;
        klasse.mitglieder = klasse.mitglieder.filter(m => m.id !== s.id);
        s.zugewiesenZu = null;

        const vorher = state.kennzahlenFuer('R');
        for (const v of state.vorschlaegeFuer(s)) {
            state.moveStudent(s.id, v.klasse);
            const nachher = state.kennzahlenFuer('R');
            expect([nachher.erfuellt - vorher.erfuellt, nachher.ohneWunsch - vorher.ohneWunsch], v.klasse)
                .toEqual([v.wuensche, v.ohneWunsch]);
            state.undo();
        }
    });
});

describe('Würfe vergleichen', () => {
    it('merkt sich jeden Wurf und holt ihn genau so zurück', () => {
        const erster = plaetze();
        wuerfeln();
        const zweiter = plaetze();
        expect(state.wuerfeVon('R').map(w => w.nr)).toEqual([1, 2]);
        expect(state.aktiverWurf.R).toBe(2);

        state.zeigeWurf('R', 1);
        expect(plaetze()).toEqual(erster);
        expect(state.aktiverWurf.R).toBe(1);
        state.zeigeWurf('R', 2);
        expect(plaetze()).toEqual(zweiter);
    });

    it('nimmt Handarbeit in den Wurf mit, zu dem sie gehört', () => {
        const [quelle, ziel] = state.klassen;
        const id = quelle.mitglieder[0].id;
        state.moveStudent(id, ziel.name);
        const vonHand = plaetze();
        wuerfeln();
        state.zeigeWurf('R', 1);
        expect(plaetze()).toEqual(vonHand);
        expect(kind(id).isLocked).toBe(true);
    });

    it('lässt den anderen Zweig in Ruhe', () => {
        const h = plaetze('H');
        wuerfeln('R');
        state.zeigeWurf('R', 1);
        expect(plaetze('H')).toEqual(h);
        expect(state.wuerfeVon('H').map(w => w.nr)).toEqual([1]);
    });

    it('Rückgängig nimmt auch den angezeigten Wurf mit zurück', () => {
        wuerfeln();
        state.undo();
        expect(state.aktiverWurf.R).toBe(1);
        state.redo();
        expect(state.aktiverWurf.R).toBe(2);
    });

    it('behält die letzten fünf und bietet keine mit anderer Klassenzahl an', () => {
        for (let i = 0; i < 6; i++) wuerfeln();
        expect(state.wuerfeVon('R').map(w => w.nr)).toEqual([3, 4, 5, 6, 7]);

        state.changeClassCount('R', 1);
        vi.runAllTimers();
        expect(state.wuerfeVon('R').map(w => w.nr)).toEqual([8]);
        state.undo();
        expect(state.wuerfeVon('R').map(w => w.nr)).toEqual([4, 5, 6, 7]);
    });

    it('verwirft sie, sobald ein anderer Datenbestand geladen wird', () => {
        // Die Plätze hängen an den laufenden Nummern der Kinder. In einer anderen Liste
        // tragen dieselben Nummern andere Kinder.
        const projekt = { profileId: 'j7', students: JSON.parse(JSON.stringify(state.rawStudentsData)), numR: 3, numH: 2 } as unknown as ProjectData;
        wuerfeln();
        expect(state.wuerfeVon('R')).toHaveLength(2);
        state.importProject(projekt);
        expect(state.wuerfe).toEqual([]);
        expect(state.aktiverWurf).toEqual({ R: 0, H: 0 });

        wuerfeln();
        expect(state.wuerfe).toHaveLength(1);
        state.resetData();
        expect(state.wuerfe).toEqual([]);
    });
});

describe('Auswahl', () => {
    it('gilt im eigenen Zweig und für Kinder, deren Zweig noch offen ist', () => {
        const zeigt = (id: number) => {
            uiState.gewaehltId = id;
            return state.gewaehltesKind?.id ?? null;
        };
        expect(zeigt(5)).toBe(5);
        expect(zeigt(105), 'sitzt im anderen Zweig').toBeNull();

        // Sie stehen in beiden Zweigen unter "Unverteilt" und lassen sich dort anklicken.
        kind(105).schulform = 'schwebend';
        expect(zeigt(105)).toBe(105);
        expect(state.vorschlaegeFuer(kind(105))).toEqual([]);
    });
});

describe('Hervorhebung', () => {
    it('zeigt Wunsch- und Trennungspartner des überfahrenen, sonst des gewählten Kindes', () => {
        kind(1).w1 = 'N2 V2';
        kind(3).w2 = 'N1 V1';
        kind(4).dn1 = 'N1 V1';
        kind(5).w1 = '';
        expect(state.beziehung(kind(2))).toBeNull();

        uiState.gewaehltId = 1;
        expect([1, 2, 3, 4].map(id => state.beziehung(kind(id)))).toEqual(['selbst', 'wunsch', 'wunsch', 'trennung']);
        uiState.hoveredStudent = kind(4);
        expect(state.beziehung(kind(1))).toBe('trennung');
        expect(state.beziehung(kind(4))).toBe('selbst');

        // Auf den Karten gibt es keine Auswahl, dort zählt nur das Überfahren.
        uiState.hoveredStudent = null;
        uiState.boardAnsicht = 'ausfuehrlich';
        expect(state.beziehung(kind(2))).toBeNull();
    });
});
