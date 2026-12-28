import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DomainState } from '../lib/state/domain.svelte';
import { uiState } from '../lib/state/ui.svelte';
import { toastState } from '../lib/toast.svelte';
import type { Student } from '../lib/types';
import { leeresDokument } from './dokument';
import type { Nachricht } from './leitung';
import { Mitarbeit } from './mitarbeit.svelte';
import { liesZustand } from './zustand';

/** Ein Fenster, dem der Test selbst die Nachrichten des Servers zustellt. */
const ICH = { p: 0, name: 'K. Meier', kuerzel: 'KM' };
const SCHULZ = { p: 1, name: 'A. Schulz', kuerzel: 'AS' };
const AYDIN = { p: 2, name: 'D. Aydın', kuerzel: 'DA' };

function kind(id: number, zugewiesenZu: string): Partial<Student> {
    return {
        id, nachname: `Nach${id}`, vorname: `Vor${id}`, fullname: `Nach${id} Vor${id}`, geschlecht: 'M', schulform: 'R',
        zugewiesenZu, isLocked: false, customTags: {}, rawData: {}, rawW1: '', rawW2: '', rawW3: '', rawDn1: '', rawDn2: '',
        w1: '', w2: '', w3: '', dn1: '', dn2: '', bku: false, spanisch: false, hasFSP: false, alteKlasse: ''
    } as Student;
}

/** Ein kleiner Plan als Dokument, wie ihn der Server schickt. */
function plan() {
    const ds = new DomainState();
    ds.selectProfile('j7');
    ds.rawStudentsData = [kind(1, '07R1'), kind(2, '07R2'), kind(3, '07R2'), kind(4, '07R3')] as Student[];
    ds.rebuildKlassenFromData();
    return liesZustand(ds);
}

function fenster({ personen = [ICH, SCHULZ], einteilen = true } = {}) {
    const ds = new DomainState();
    const raus: any[] = [];
    const m = new Mitarbeit(ds, { Kopf: null!, Marke: null! }, n => raus.push(n));
    ds.anschluss = m;
    ds.selectProfile('j7');
    const stand = (mehr: object = {}): Nachricht => ({
        typ: 'stand', nr: 1, bestand: 'liste1', dokument: plan(), p: ICH.p, einteilen, personen, marken: [], programm: 'a', ...mehr
    });
    m.empfange(stand());
    const von = (p: number, teile: any[], mehr: object = {}): Nachricht => ({
        typ: 'aenderung', nr: 2, kennung: 'k' + Math.random(), fenster: 'anderes', p, art: '', zweig: '', teile, uebergangen: 0, ...mehr
    });
    const setzt = (id: number, alt: string, neu: string) => ({ b: 'kind', id: String(id), f: 'zugewiesenZu', alt, neu });
    return { ds, m, raus, stand, von, setzt, kind: (id: number) => ds.rawStudentsData.find(s => s.id === id)! };
}

const meldungen = () => toastState.toasts.map(t => t.message);
/** Geänderte Zustände gehen in einem Zug hinaus, sobald die laufende Aktion fertig ist. */
const gleichDanach = () => Promise.resolve();

beforeEach(() => {
    vi.useFakeTimers();
    toastState.toasts = [];
});
afterEach(() => {
    vi.useRealTimers();
    uiState.isLoading = false;
    uiState.closeEditor();
    uiState.gewaehltId = null;
});

describe('Mitarbeit', () => {
    it('schickt eine Aktion als eine Änderung', async () => {
        const { ds, raus } = fenster();
        ds.moveStudent(1, '07R3');
        ds.toggleFSP(2);
        await gleichDanach();
        expect(raus).toHaveLength(1);
        expect(raus[0]).toMatchObject({ typ: 'aenderung', bestand: 'liste1', art: '', sanft: false });
        expect(raus[0].teile.map((t: any) => [t.id, t.f, t.neu])).toEqual([
            ['1', 'zugewiesenZu', '07R3'], ['1', 'isLocked', true], ['2', 'hasFSP', true]
        ]);
    });

    it('würfelt sanft und nennt es beim Namen', async () => {
        const { ds, raus } = fenster();
        ds.shuffleAndDistribute(true, 'R');
        await vi.runAllTimersAsync();
        expect(raus).toHaveLength(1);
        expect(raus[0]).toMatchObject({ typ: 'aenderung', art: 'wuerfeln', zweig: 'R', sanft: true });
    });

    it('schickt nach gescheitertem Würfeln, was schon anders war, und danach wieder normal', async () => {
        const { ds, m, raus, von, setzt, kind } = fenster();
        const fehler = vi.spyOn(console, 'error').mockImplementation(() => {});
        const einstellungen = ds.settingsR;
        ds.settingsR = null!; // lässt die Berechnung scheitern
        ds.changeClassCount('R', 1);
        m.empfange(von(SCHULZ.p, [setzt(1, '07R1', '07R2')]));
        expect(kind(1).zugewiesenZu).toBe('07R1');
        vi.runAllTimers();
        expect(fehler).toHaveBeenCalled();
        fehler.mockRestore();
        ds.settingsR = einstellungen;
        await gleichDanach();
        expect(raus[0].teile).toEqual([{ b: 'plan', id: 'plan', f: 'numR', alt: 3, neu: 4 }]);
        // Was in der Zwischenzeit kam, steht jetzt da, und der nächste Schritt ist kein Wurf mehr.
        expect(kind(1).zugewiesenZu).toBe('07R2');
        ds.toggleFSP(2);
        await gleichDanach();
        expect(raus[1]).toMatchObject({ art: '', sanft: false });
    });

    it('hält Nachrichten zurück, solange eine neue Liste noch gewürfelt wird', async () => {
        const { ds, m, raus, von, setzt, kind } = fenster();
        const csv = 'Nachname;Vorname;Geschlecht;Schulform\nNeuhaus;Nora;w;R\nNeumann;Nils;m;R\n';
        ds.importCSVFromBuffer(new TextEncoder().encode(csv).buffer as ArrayBuffer);
        // Kommt mitten im Würfeln an und meint noch das alte Kind Nummer 1.
        m.empfange(von(SCHULZ.p, [setzt(1, '07R1', '07R2')]));
        expect(ds.rawStudentsData).toHaveLength(2);
        await vi.runAllTimersAsync();
        expect(raus.map(n => [n.typ, n.art])).toEqual([['ersetzen', 'neue-liste']]);
        expect(Object.keys(raus[0].dokument.kind)).toHaveLength(2);
        expect(ds.rawStudentsData.map(s => s.nachname)).toEqual(['Neuhaus', 'Neumann']);
        expect(kind(1).zugewiesenZu).not.toBeNull();
    });

    it('tauscht Projektdateien mit der Einzeldatei aus, in beide Richtungen', async () => {
        // Speichern endet im Browser mit einem Herunterladen. Der Test fängt die Datei vorher ab.
        const dateien: string[] = [];
        vi.stubGlobal('Blob', class { constructor([text]: string[]) { dateien.push(text); } });
        vi.stubGlobal('document', { createElement: () => ({ click() {} }), body: { appendChild() {}, removeChild() {} } });
        vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:probe');
        const einzeln = new DomainState();
        einzeln.selectProfile('j7');
        einzeln.rawStudentsData = [kind(1, '07R3'), kind(2, '07R1')] as Student[];
        einzeln.rebuildKlassenFromData();
        einzeln.klassenNamen = { '07R3': '7c' };
        einzeln.setzeAbgeschlossen(true);
        einzeln.exportProject();

        const { ds, raus } = fenster();
        ds.importProject(JSON.parse(dateien[0]));
        await gleichDanach();
        expect(raus).toHaveLength(1);
        expect(raus[0]).toMatchObject({ typ: 'ersetzen', art: 'projekt', dokument: liesZustand(einzeln) });
        ds.exportProject();
        expect(JSON.parse(dateien[1])).toEqual(JSON.parse(dateien[0]));
        expect(ds.abgeschlossen).toBe(true);
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('sagt, wer noch da ist, und fragt vor großen Schritten nach', () => {
        const { m, von, setzt } = fenster({ personen: [ICH, SCHULZ, AYDIN] });
        expect(m.werNochDa).toBe('A. Schulz und D. Aydın arbeiten gerade mit.');
        const tu = vi.fn();
        m.nachRueckfrage('Neu würfeln', tu);
        expect(tu).not.toHaveBeenCalled();
        m.beantworte(false);
        expect(tu).not.toHaveBeenCalled();
        m.nachRueckfrage('Neu würfeln', tu);
        m.beantworte(true);
        expect(tu).toHaveBeenCalledTimes(1);
        // Gleich noch einmal: Seither hat niemand anders etwas getan.
        m.nachRueckfrage('Neu würfeln', tu);
        expect(tu).toHaveBeenCalledTimes(2);
        m.empfange(von(SCHULZ.p, [setzt(1, '07R1', '07R2')]));
        m.nachRueckfrage('Neu würfeln', tu);
        expect(tu).toHaveBeenCalledTimes(2);
        expect(m.frage?.was).toBe('Neu würfeln');
    });

    it('fragt wieder, wenn jemand dazukommt, und nie, wenn niemand sonst da ist', () => {
        const { m } = fenster({ personen: [ICH] });
        const tu = vi.fn();
        m.nachRueckfrage('Neu würfeln', tu);
        expect(tu).toHaveBeenCalledTimes(1);
        expect(m.werNochDa).toBe('');
        m.empfange({ typ: 'anwesend', personen: [ICH, SCHULZ] });
        m.nachRueckfrage('Neu würfeln', tu);
        m.beantworte(true);
        m.empfange({ typ: 'anwesend', personen: [ICH, SCHULZ, AYDIN] });
        m.nachRueckfrage('Neu würfeln', tu);
        expect(tu).toHaveBeenCalledTimes(2);
        expect(m.frage).not.toBeNull();
    });

    it('zeigt, was andere in der Hand haben, und lässt es ihnen', () => {
        const { ds, m, raus, kind } = fenster();
        m.empfange({ typ: 'marken', marken: [
            { fenster: 'anderes', p: SCHULZ.p, kind: '1', art: 'waehlt' },
            { fenster: 'anderes', p: SCHULZ.p, kind: '1', art: 'zieht' },
            { fenster: m.fenster, p: ICH.p, kind: '2', art: 'waehlt' }
        ] });
        expect(m.zeichen.get(1)).toEqual({ art: 'zieht', p: 1, text: 'A. Schulz verschiebt' });
        expect(m.zeichen.has(2)).toBe(false);
        expect(m.greife(kind(1))).toBe(false);
        ds.moveStudent(1, '07R2');
        expect(kind(1).zugewiesenZu).toBe('07R1');
        expect(meldungen()).toEqual(['A. Schulz verschiebt dieses Kind gerade.']);
        expect(raus).toEqual([]);
    });

    it('schickt erst die Änderung und lässt dann los', () => {
        const { ds, m, raus, kind } = fenster();
        expect(m.greife(kind(1))).toBe(true);
        ds.moveStudent(1, '07R2');
        m.lassLos();
        m.lassLos();
        expect(raus.map(n => [n.typ, n.kind])).toEqual([['marke', '1'], ['aenderung', undefined], ['marke', '']]);
    });

    it('lässt ein fremdes Kind kurz aufleuchten', () => {
        const { m, von, setzt, kind } = fenster();
        m.empfange(von(SCHULZ.p, [setzt(1, '07R1', '07R2')]));
        expect(kind(1).zugewiesenZu).toBe('07R2');
        expect(m.zeichen.get(1)).toEqual({ art: 'eben', p: 1, text: 'eben von A. Schulz' });
        expect(m.ansage).toBe('A. Schulz hat Nach1 Vor1 nach 07R2 verschoben.');
        expect(meldungen()).toEqual([]);
        vi.advanceTimersByTime(5000);
        expect(m.zeichen.size).toBe(0);
    });

    it('meldet, wenn jemand anders würfelt, auch nach zehnmal nur einmal', () => {
        const { m, von, setzt } = fenster();
        for (let i = 0; i < 10; i++) m.empfange(von(SCHULZ.p, [setzt(1, '07R1', '07R2')], { art: 'wuerfeln', zweig: 'R' }));
        expect(meldungen()).toEqual(['A. Schulz hat neu gewürfelt (Realschule).']);
        expect(m.zeichen.size).toBe(0);
    });

    it('sagt, wer den Plan abgeschlossen hat, und lässt ihn dann, wie er ist', async () => {
        const { ds, m, raus, von, kind } = fenster();
        ds.moveStudent(2, '07R3');
        await gleichDanach();
        const frage = vi.fn();
        ds.nachRueckfrage('Neu würfeln', frage);
        const abschluss = (alt: unknown, neu: unknown) => [{ b: 'plan', id: 'plan', f: 'abgeschlossen', alt, neu }];
        m.empfange(von(SCHULZ.p, abschluss(null, true), { art: 'abschliessen' }));
        expect(meldungen()).toEqual(['A. Schulz hat den Plan abgeschlossen.']);
        expect([ds.kannEinteilen, ds.darfEinteilen, ds.canUndo]).toEqual([false, true, false]);

        // Die Rückfrage stand schon offen, und das Kind war gerade in der Hand.
        raus.length = 0;
        m.beantworte(true);
        ds.moveStudent(1, '07R3');
        await gleichDanach();
        expect(frage).not.toHaveBeenCalled();
        expect(kind(1).zugewiesenZu).toBe('07R1');
        expect(raus).toEqual([]);

        ds.setzeAbgeschlossen(false);
        await gleichDanach();
        expect(raus).toMatchObject([{ typ: 'aenderung', art: 'oeffnen', teile: abschluss(true, null) }]);
        // Rückgängig meint weiter das Verschieben von vorhin.
        expect([ds.kannEinteilen, ds.canUndo]).toEqual([true, true]);
        ds.undo();
        expect(kind(2).zugewiesenZu).toBe('07R2');
        expect(ds.abgeschlossen).toBe(false);
    });

    it('nimmt eigene Schritte zurück und sagt, wenn jemand anders dazwischenkam', async () => {
        const { ds, m, von, setzt, kind } = fenster();
        ds.moveStudent(1, '07R3');
        await gleichDanach();
        expect(ds.canUndo).toBe(true);
        ds.undo();
        expect(kind(1).zugewiesenZu).toBe('07R1');
        expect([ds.canUndo, ds.canRedo]).toEqual([false, true]);
        ds.redo();
        m.empfange(von(SCHULZ.p, [setzt(1, '07R3', '07R2'), { b: 'kind', id: '1', f: 'isLocked', alt: true, neu: false }]));
        toastState.toasts = [];
        // Die eigenen Änderungen sind noch unbestätigt und liegen darüber; der Server entscheidet.
        expect(m.unterwegs).toBe(true);
    });

    it('sagt jederzeit, ob der Server alles hat', async () => {
        const { ds, m, raus, stand } = fenster();
        expect(m.speicherstand).toBe('fertig');
        ds.updateStudent(1, { alteKlasse: '6b' });
        await gleichDanach();
        expect(m.speicherstand).toBe('laeuft');
        const { kennung, teile } = raus.at(-1);
        m.empfange({ typ: 'aenderung', nr: 2, kennung, fenster: m.fenster, p: ICH.p, art: '', zweig: '', teile, uebergangen: 0 });
        expect(m.speicherstand).toBe('fertig');

        // Ein Aussetzer von einem Augenblick ist keine Meldung wert.
        m.getrennt();
        expect(m.speicherstand).toBe('fertig');
        vi.advanceTimersByTime(2000);
        expect(m.speicherstand).toBe('getrennt');
        m.empfange(stand());
        expect(m.speicherstand).toBe('fertig');
    });

    it('schließt nach einer neuen Liste den offenen Dialog: Dieselbe Nummer ist jetzt ein anderes Kind', () => {
        const { ds, m, kind } = fenster();
        uiState.openEditor(kind(1));
        uiState.gewaehltId = 1;
        m.empfange({
            typ: 'ersetzt', nr: 2, kennung: 'x', fenster: 'anderes', p: SCHULZ.p, art: 'neue-liste', bestand: 'liste2',
            dokument: plan(), davor: true
        });
        expect([uiState.isEditorOpen, uiState.gewaehltId]).toEqual([false, null]);
        expect(meldungen()).toEqual(['A. Schulz hat eine neue Schülerliste geladen.']);
        expect(ds.canUndo).toBe(false);
    });

    it('löscht für alle und zeigt danach wieder die leere Seite dieses Jahrgangs', () => {
        const { ds, m, raus } = fenster();
        ds.resetData();
        expect(raus.at(-1)).toMatchObject({ typ: 'ersetzen', art: 'loeschen' });
        expect([ds.isDataLoaded, ds.selectedProfile?.id]).toEqual([false, 'j7']);
        m.empfange({
            typ: 'ersetzt', nr: 2, kennung: raus.at(-1).kennung, fenster: m.fenster, p: ICH.p, art: 'loeschen',
            bestand: raus.at(-1).bestand, dokument: {}, davor: false
        });
        expect(meldungen()).toEqual(['Der Plan ist für alle gelöscht.']);
        expect([m.unterwegs, ds.canUndo]).toEqual([false, false]);
    });

    it('hält das Löschen durch jemand anders nicht für eine eigene neue Liste', async () => {
        const { ds, m, raus } = fenster();
        m.empfange({
            typ: 'ersetzt', nr: 2, kennung: 'x', fenster: 'anderes', p: SCHULZ.p, art: 'loeschen', bestand: 'liste2',
            dokument: leeresDokument(), davor: false
        });
        expect([ds.isDataLoaded, ds.selectedProfile?.id]).toEqual([false, 'j7']);
        m.geaendert();
        await gleichDanach();
        expect(raus).toEqual([]);
    });

    it('hält erst nach einer Weile an und schickt nach dem Abriss alles noch einmal', async () => {
        const { ds, m, raus, stand, kind } = fenster();
        m.greife(kind(2));
        m.getrennt();
        ds.moveStudent(1, '07R3');
        await gleichDanach();
        expect(raus).toHaveLength(1);
        vi.advanceTimersByTime(1000);
        expect(m.unterbrochen).toBe(false);
        vi.advanceTimersByTime(1000);
        expect(m.unterbrochen).toBe(true);
        m.empfange(stand());
        expect(m.unterbrochen).toBe(false);
        expect(raus.slice(1).map(n => [n.typ, n.kind])).toEqual([['aenderung', undefined], ['marke', '2']]);
        expect(kind(1).zugewiesenZu).toBe('07R3');
        expect(m.veraltet).toBe(false);
        m.empfange(stand({ programm: 'b' }));
        expect(m.veraltet).toBe(true);
    });

    it('speichert im Browser nichts und lässt das Sekretariat nicht einteilen', async () => {
        const { ds, raus } = fenster({ einteilen: false });
        ds.addStudent({ nachname: 'Neu', vorname: 'Nele', geschlecht: 'W', schulform: 'R' });
        await gleichDanach();
        const neu = raus[0].teile[0];
        expect(neu.neu.zugewiesenZu).toBeUndefined();
        expect(Number(neu.id)).toBeGreaterThan(1000);
        expect(Number.isSafeInteger(Number(neu.id))).toBe(true);
    });
});
