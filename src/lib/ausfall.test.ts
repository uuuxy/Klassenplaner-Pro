import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { liesProjektdatei, liesSchuelerliste } from './dateien';
import { importProjectData, loadStateFromLocalStorage, pruefeAnderesFenster, saveStateToLocalStorage } from './persistence';
import { DomainState } from './state/domain.svelte';
import { uiState } from './state/ui.svelte';
import { toastState } from './toast.svelte';

/**
 * Was geschieht, wenn etwas schiefgeht: zwei Fenster, gesperrter Speicher, beschädigte Stände,
 * unlesbare Dateien, ein Fehler beim Rechnen. Die Regel dahinter ist immer dieselbe – kein
 * Plan geht verloren, ohne dass jemand gefragt wurde, und kein Kind verschwindet lautlos.
 */
const SCHLUESSEL = 'klassenplaner_state';
let speicher: Map<string, string>;
let gesperrt = false;

const kind = (id: number, zugewiesenZu: string | null, mehr: object = {}) => ({
    id, nachname: `Nach${id}`, vorname: `Vor${id}`, fullname: `Nach${id} Vor${id}`, geschlecht: id % 2 ? 'M' : 'W',
    schulform: 'R', zugewiesenZu, isLocked: false, ...mehr
});
const klasse = (name: string, typ: unknown = 'R') => ({ name, typ, max: 30, targetSpan: 0 });
const stand = (mehr: object = {}) => ({
    rawStudentsData: [kind(1, '07R1'), kind(2, '07R2'), kind(3, '07R2')],
    klassen: [klasse('07R1'), klasse('07R2'), klasse('07H1', 'H')],
    selectedProfile: { id: 'j7', tags: ['BKU', 'Spanisch'] }, numR: 2, numH: 1, ...mehr
});
const legeAb = (inhalt: unknown) => speicher.set(SCHLUESSEL, typeof inhalt === 'string' ? inhalt : JSON.stringify(inhalt));
const gespeichert = () => JSON.parse(speicher.get(SCHLUESSEL)!);
const meldungen = () => toastState.toasts.map(t => t.message).join(' | ');
const lade = (inhalt?: unknown) => {
    if (inhalt !== undefined) legeAb(inhalt);
    const state = new DomainState();
    return { state, geklappt: loadStateFromLocalStorage(state, uiState) };
};
/** Jedes Kind steht in genau einer Spalte: in seiner Klasse oder unter "Unverteilt". */
const sichtbar = (state: DomainState) => {
    const inKlassen = state.klassen.filter(k => ['R', 'H'].includes(k.typ)).flatMap(k => k.mitglieder.map(s => s.id));
    return [...inKlassen, ...state.rawStudentsData.filter(s => s.zugewiesenZu === null).map(s => s.id)].sort((a, b) => a - b);
};

beforeEach(() => {
    speicher = new Map();
    gesperrt = false;
    toastState.toasts = [];
    uiState.angehalten = false;
    uiState.speicherGestoert = false;
    uiState.activeTab = 'R';
    uiState.currentView = 'board';
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('window', {
        // Wie im Browser: Bei gesperrtem Speicher wirft schon das Lesen der Eigenschaft.
        get localStorage() {
            if (gesperrt) throw new Error('SecurityError');
            return {
                getItem: (k: string) => speicher.get(k) ?? null,
                setItem: (k: string, v: string) => void speicher.set(k, v),
                removeItem: (k: string) => void speicher.delete(k)
            };
        }
    });
});
afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe('Zwei offene Fenster', () => {
    it('überschreibt nicht, was ein anderes Fenster gespeichert hat', () => {
        const { state } = lade(stand());
        legeAb(stand({ numR: 9 })); // das andere Fenster arbeitet weiter

        state.toggleLock(1);

        expect(gespeichert().numR).toBe(9);
        expect(uiState.angehalten).toBe(true);
    });

    it('speichert auch danach nichts mehr, bis das Fenster neu geladen ist', () => {
        const { state } = lade(stand());
        legeAb(stand({ numR: 9 }));
        pruefeAnderesFenster(uiState);
        expect(uiState.angehalten).toBe(true);

        state.toggleLock(1);
        state.toggleLock(2);
        expect(gespeichert().numR).toBe(9);

        uiState.angehalten = false; // neu geladen: neue Seite, neuester Stand
        const neu = lade().state;
        neu.toggleLock(1);
        expect(gespeichert()).toMatchObject({ numR: 9 });
        expect(gespeichert().rawStudentsData[0].isLocked).toBe(true);
    });

    it('hält nicht schon an, weil jemand die Datei ein zweites Mal öffnet', () => {
        // Der Stand hier ist unvollständig, das Laden ergänzt ihn. Schriebe es ihn gleich
        // zurück, sähe das erste Fenster eine Änderung, die niemand gemacht hat.
        legeAb(stand());
        const vorher = speicher.get(SCHLUESSEL);
        expect(lade().geklappt).toBe(true);
        expect(speicher.get(SCHLUESSEL)).toBe(vorher);
    });

    it('löscht beim Zurücksetzen nicht den Plan des anderen Fensters', () => {
        const { state } = lade(stand());
        legeAb(stand({ numR: 9 }));
        state.resetData();
        expect(gespeichert().numR).toBe(9);
        expect(state.rawStudentsData).toHaveLength(3);
        expect(uiState.angehalten).toBe(true);
    });

    it('stört sich nicht an einem leeren oder unbrauchbaren fremden Stand', () => {
        for (const fremd of [stand({ rawStudentsData: [], klassen: [] }), 'kaputt{', 'null']) {
            const { state } = lade(stand());
            legeAb(fremd);
            state.toggleLock(1);
            expect(uiState.angehalten).toBe(false);
            expect(gespeichert().rawStudentsData).toHaveLength(3);
        }
    });

    it('speichert wieder, nachdem das andere Fenster alles zurückgesetzt hat', () => {
        const { state } = lade(stand());
        speicher.delete(SCHLUESSEL);
        state.toggleLock(1);
        expect(uiState.angehalten).toBe(false);
        expect(gespeichert().rawStudentsData).toHaveLength(3);
    });
});

describe('Gesperrter Speicher', () => {
    it('startet trotzdem und sagt einmal, dass nichts gespeichert wird', () => {
        gesperrt = true;
        const { state, geklappt } = lade();
        expect(geklappt).toBe(false);

        state.selectProfile('j7');
        state.selectProfile('j5');
        expect(uiState.speicherGestoert).toBe(true);
        expect(toastState.toasts).toHaveLength(1);
        expect(toastState.toasts[0].duration).toBe(0); // bleibt stehen
        expect(meldungen()).toMatch(/Plan als Datei sichern/);

        expect(() => state.resetData()).not.toThrow();
    });

    it('merkt, wenn das Speichern wieder klappt', () => {
        gesperrt = true;
        const state = new DomainState();
        state.selectProfile('j7');
        gesperrt = false;
        state.selectProfile('j5');
        expect(uiState.speicherGestoert).toBe(false);
        expect(gespeichert().selectedProfile.id).toBe('j5');
    });
});

describe('Beschädigter Stand', () => {
    it('zeigt Kinder ohne gültige Klasse unter "Unverteilt" und sagt es', () => {
        const { state } = lade(stand({ rawStudentsData: [kind(1, '07R1'), kind(2, '07X9', { isLocked: true })] }));
        const [, zweites] = state.rawStudentsData;
        expect(zweites.zugewiesenZu).toBeNull();
        // Fixiert bliebe es beim Würfeln für immer ohne Klasse.
        expect(zweites.isLocked).toBe(false);
        expect(sichtbar(state)).toEqual([1, 2]);
        expect(meldungen()).toMatch(/Für 1 Kind .*Unverteilt/);
        expect(gespeichert().rawStudentsData[1].zugewiesenZu).toBeNull();
    });

    it('verliert kein Kind, wenn die Klassenliste fehlt, leer ist oder Lücken hat', () => {
        for (const klassen of [undefined, null, 'xyz', [], [null], [klasse('07R1', 'xyz')], [klasse('07R1'), null, klasse('07R2', null)]]) {
            const { state, geklappt } = lade(stand({ klassen }));
            expect(geklappt, JSON.stringify(klassen)).toBe(true);
            expect(sichtbar(state), JSON.stringify(klassen)).toEqual([1, 2, 3]);
        }
    });

    it('gibt Kindern ohne eigene Nummer eine neue – sonst bliebe die Seite für immer leer', () => {
        const faelle = [
            [kind(1, '07R1'), kind(1, '07R1'), kind(5, '07R2')],
            [kind(1, '07R1'), kind(2, '07R1'), kind(3, '07R1')].map(({ id, ...ohne }) => ohne)
        ];
        for (const rawStudentsData of faelle) {
            const { state } = lade(stand({ rawStudentsData }));
            const nummern = state.rawStudentsData.map(s => s.id);
            expect(nummern.every(Number.isFinite)).toBe(true);
            expect(new Set(nummern).size).toBe(3);
        }
    });

    it('bleibt bei Board und erstem Reiter, wenn der Stand andere nennt', () => {
        lade(stand({ activeTab: 'xyz', currentView: 'xyz' }));
        expect([uiState.activeTab, uiState.currentView]).toEqual(['R', 'board']);
    });

    it('sagt es, wenn sich ein Stand gar nicht öffnen lässt', () => {
        for (const unlesbar of ['{"rawStudentsData":[{"id":1', '{}', '5']) {
            toastState.toasts = [];
            expect(lade(unlesbar).geklappt).toBe(false);
            expect(meldungen()).toMatch(/beschädigt/);
        }
    });
});

describe('Projekt laden', () => {
    const projekt = (mehr: object = {}) => ({ profileId: 'j7', students: [kind(1, '07R1'), kind(2, '07R1')], klassen: [klasse('07R1')], numR: 1, numH: 0, ...mehr }) as any;

    it('lässt sich mit einem Schritt rückgängig machen', () => {
        const { state } = lade(stand());
        const vorher = JSON.stringify(state.rawStudentsData);
        importProjectData(state, uiState, projekt());
        expect(state.rawStudentsData).toHaveLength(2);

        state.undo();
        expect(JSON.stringify(state.rawStudentsData)).toBe(vorher);
        expect(state.klassen.map(k => k.name)).toEqual(['07R1', '07R2', '07H1']);
        state.redo();
        expect(state.rawStudentsData).toHaveLength(2);
    });

    it('legt keinen leeren Schritt an, wenn noch kein Plan offen war', () => {
        const state = new DomainState();
        importProjectData(state, uiState, projekt());
        expect(state.canUndo).toBe(false);
    });

    it('nimmt die Würfe des geladenen Projekts nicht mit zurück', () => {
        // Dieselben Nummern tragen dort andere Kinder: Ein Klick auf so einen Wurf setzte
        // die Kinder des alten Plans auf Plätze, die für andere bestimmt waren.
        vi.useFakeTimers();
        const { state } = lade(stand());
        state.importProject(projekt());
        state.shuffleAndDistribute();
        vi.runAllTimers();
        expect(state.wuerfeVon('R')).toHaveLength(1);

        state.undo(); // das Würfeln
        expect(state.wuerfeVon('R')).toHaveLength(1);
        state.undo(); // das Laden
        expect(state.rawStudentsData).toHaveLength(3);
        expect(state.wuerfe).toEqual([]);
        expect(state.aktiverWurf).toEqual({ R: 0, H: 0 });
    });
});

describe('Fehler beim Rechnen', () => {
    it('lässt die Einteilung stehen, sagt Bescheid und legt keinen leeren Schritt an', () => {
        vi.useFakeTimers();
        const { state } = lade(stand());
        const vorher = JSON.stringify(state.rawStudentsData);
        const einstellungen = state.settingsR;
        (state as any).settingsR = null; // lässt die Berechnung scheitern

        state.shuffleAndDistribute();
        vi.runAllTimers();
        expect(meldungen()).toMatch(/konnten nicht neu berechnet werden/);
        expect(JSON.stringify(state.rawStudentsData)).toBe(vorher);
        expect(state.canUndo).toBe(false);
        expect(uiState.isLoading).toBe(false);

        state.settingsR = einstellungen;
        state.shuffleAndDistribute();
        vi.runAllTimers();
        expect(state.canUndo).toBe(true);
    });
});

describe('Dateien einlesen', () => {
    const datei = (inhalt: string, name = 'plan.json') => new File([inhalt], name);
    const unlesbar = (name: string) => Object.assign(datei('x', name), { arrayBuffer: () => Promise.reject(new Error('NotReadableError')) });
    const gueltig = JSON.stringify({ profileId: 'j7', students: [kind(1, '07R1')] });

    it('erklärt in verständlichen Worten, warum eine Projektdatei nicht geht', async () => {
        const faelle: [File, RegExp][] = [
            [datei(''), /ist leer/],
            [unlesbar('plan.json'), /lässt sich nicht öffnen/],
            [datei('hallo'), /kein Plan des Klassenplaners/],
            [datei(gueltig.slice(0, 40)), /beschädigt/],
            [datei('[]'), /kein Plan des Klassenplaners/],
            [datei('{"name":"etwas anderes"}'), /kein Plan des Klassenplaners/],
            [datei(JSON.stringify({ profileId: 'j5', students: [] })), /Jahrgang 5/]
        ];
        for (const [d, erwartet] of faelle) {
            toastState.toasts = [];
            expect(await liesProjektdatei(d, 'j7')).toBeNull();
            expect(meldungen()).toMatch(erwartet);
            // Weder englische Fehlertexte noch Programminterna.
            expect(meldungen()).not.toMatch(/token|invalid|expected|\[\s*\{/i);
        }
    });

    it('liest eine gültige Projektdatei ohne Meldung', async () => {
        const projekt = await liesProjektdatei(datei('\uFEFF' + gueltig), 'j7');
        expect(projekt?.students).toHaveLength(1);
        expect(toastState.toasts).toEqual([]);
    });

    it('meldet leere und unlesbare Schülerlisten', async () => {
        expect(await liesSchuelerliste(datei('', 'liste.csv'))).toBeNull();
        expect(meldungen()).toMatch(/„liste.csv“ ist leer/);
        expect(await liesSchuelerliste(unlesbar('liste.xlsx'))).toBeNull();
        expect(meldungen()).toMatch(/„liste.xlsx“ lässt sich nicht öffnen/);
        expect((await liesSchuelerliste(datei('Name;Vorname', 'liste.csv')))?.byteLength).toBe(12);
    });
});
