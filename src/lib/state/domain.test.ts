import { describe, it, expect, vi, beforeEach } from 'vitest';
import { DomainState } from './domain.svelte';
import type { Student, Klasse } from '../types';
import { toastState } from '../toast.svelte';

describe('DomainState Smart Sync tests', () => {

    it('nimmt ein Kind aus seiner Klasse, wenn die neue Liste es in den anderen Zweig setzt', () => {
        const zeilen = ['Nachname;Vorname;Geschlecht;Schulform', 'Ahorn;Mia;w;R', 'Birke;Tom;m;R', 'Linde;Max;m;H'];
        const lies = (liste: string[]) => new TextEncoder().encode(liste.join('\n')).buffer as ArrayBuffer;
        const state = new DomainState();
        state.selectProfile('j7');
        state.klassen = (['R', 'H'] as const).map(typ => ({ name: `07${typ}1`, typ, max: 30, targetSpan: 0, mitglieder: [] }));
        state.smartSyncCSVFromBuffer(lies(zeilen));
        const [, tom, max] = state.rawStudentsData;
        expect([tom.zugewiesenZu, max.zugewiesenZu]).toEqual(['07R1', '07H1']);
        max.isLocked = true;

        state.smartSyncCSVFromBuffer(lies([zeilen[0], zeilen[1], 'Birke;Tom;m;', 'Linde;Max;m;R']));
        // Max gehört jetzt nach oben. Bei Tom steht der Zweig nicht mehr fest, also hat er keine Klasse.
        expect([max.schulform, max.zugewiesenZu, max.isLocked]).toEqual(['R', '07R1', false]);
        expect([tom.schulform, tom.zugewiesenZu]).toEqual(['schwebend', null]);
        expect(state.klassen.map(k => k.mitglieder.map(s => s.nachname))).toEqual([['Ahorn', 'Linde'], []]);
    });

    it('successfully merges CSV data into existing state (Smart Sync rules)', () => {
        const state = new DomainState();
        
        // Setup initial classes
        const k1: Klasse = { name: '05G1', typ: 'R', max: 20, targetSpan: 0, mitglieder: [] };
        const k2: Klasse = { name: '05G2', typ: 'R', max: 20, targetSpan: 0, mitglieder: [] };
        state.klassen = [k1, k2];
        state.selectedProfile = { id: 'j5', tags: ['Bläserklasse', 'Singklasse'] };

        // Setup existing students
        const s1: Student = {
            id: 1,
            nachname: 'Müller',
            vorname: 'Max',
            fullname: 'Müller Max',
            geschlecht: 'M',
            alteKlasse: '',
            bku: false,
            spanisch: false,
            schulform: 'R',
            w1: 'Schmidt Anna',
            w2: '',
            dn1: '',
            dn2: '',
            zugewiesenZu: '05G1',
            isLocked: true,
            hasFSP: false,
            grundschule: 'Musterdorf',
            customTags: {},
            rawData: {}
        };
        const s2: Student = {
            id: 2,
            nachname: 'Schmidt',
            vorname: 'Anna',
            fullname: 'Schmidt Anna',
            geschlecht: 'W',
            alteKlasse: '',
            bku: false,
            spanisch: false,
            schulform: 'R',
            w1: 'Müller Max',
            w2: '',
            dn1: '',
            dn2: '',
            zugewiesenZu: '05G2',
            isLocked: false,
            hasFSP: false,
            grundschule: 'Musterdorf',
            customTags: {},
            rawData: {}
        };
        state.rawStudentsData = [s1, s2];
        k1.mitglieder.push(s1);
        k2.mitglieder.push(s2);

        // Prepare new CSV content:
        // - Müller Max: updated w2, updated grundschule, hasFSP = true (Rule 1: Update, retain zugewiesenZu '05G1' & isLocked true)
        // - Schmidt Anna: removed (Rule 3: Delete)
        // - Neubauer Nicole: new student (Rule 2: Add, isLocked = false, wird nach dem Sync automatisch in eine Klasse einsortiert)
        const csvContent = 
            "Nachname;Vorname;Geschlecht;Alte Klasse;Gym;Bläserklasse;Singklasse;sonderpäd. Förderung;Grundschule;Wunsch 1;Wunsch 2\n" +
            "Müller;Max;M;4a;x;;;x;Neu-Musterstadt;Schmidt Anna;Neubauer Nicole\n" +
            "Neubauer;Nicole;W;4b;x;;;;Beispielhausen;;\n";

        // Convert string to ArrayBuffer for importing
        const encoder = new TextEncoder();
        const buffer = encoder.encode(csvContent).buffer;

        state.smartSyncCSVFromBuffer(buffer);

        expect(state.rawStudentsData.length).toBe(2);

        // Find Max Müller
        const max = state.rawStudentsData.find(s => s.nachname === 'Müller')!;
        expect(max).toBeDefined();
        expect(max.id).toBe(1); // retained ID
        expect(max.zugewiesenZu).toBe('05G1'); // retained assignment
        expect(max.isLocked).toBe(true); // retained lock
        expect(max.hasFSP).toBe(true); // updated from CSV (sonderpäd. Förderung)
        expect(max.grundschule).toBe('Neu-Musterstadt'); // updated from CSV
        expect(max.w2).toBe('Neubauer Nicole'); // updated from CSV

        // Find Nicole Neubauer (New)
        const nicole = state.rawStudentsData.find(s => s.nachname === 'Neubauer')!;
        expect(nicole).toBeDefined();
        expect(nicole.id).toBeGreaterThan(2); // assigned new ID
        expect(nicole.zugewiesenZu).not.toBeNull(); // neuer Schüler wird automatisch verteilt
        expect(['05G1', '05G2']).toContain(nicole.zugewiesenZu);
        expect(nicole.isLocked).toBe(false); // new student starts unlocked
        expect(nicole.grundschule).toBe('Beispielhausen');

        // Anna Schmidt should be deleted
        const anna = state.rawStudentsData.find(s => s.nachname === 'Schmidt');
        expect(anna).toBeUndefined();

        // Klassen-Mitglieder: Max bleibt fixiert in 05G1, Nicole wird neu einsortiert, Anna entfernt
        const [g1, g2] = state.klassen;
        expect(g1.mitglieder.some(m => m.fullname === 'Müller Max')).toBe(true);
        const allMembers = g1.mitglieder.concat(g2.mitglieder);
        expect(allMembers.length).toBe(2); // Max + Nicole
        expect(allMembers.some(m => m.fullname === 'Neubauer Nicole')).toBe(true);
    });

    it('nennt vor dem Aktualisieren die fehlenden Kinder und danach, was geschah', () => {
        const state = new DomainState();
        state.selectedProfile = { id: 'j5', tags: [] };
        const liste = (...zeilen: string[]) => new TextEncoder().encode(
            ['Nachname;Vorname;Geschlecht;Alte Klasse;Gym', ...zeilen].join('\n') + '\n').buffer;
        state.importCSVFromBuffer(liste('Müller;Max;M;4a;x', 'Weber;Mia;W;4b;x'));
        const nurNachzuegler = liste('Klein;Ida;W;4c;x');

        expect(state.fehlenAufListe(nurNachzuegler).map(s => s.fullname)).toEqual(['Müller Max', 'Weber Mia']);
        expect(state.rawStudentsData).toHaveLength(2); // Die Frage allein ändert nichts.

        toastState.toasts = [];
        state.smartSyncCSVFromBuffer(nurNachzuegler);
        expect(toastState.toasts.at(-1)!.message).toBe('Liste übernommen.\n1 neu: Klein Ida\n2 entfernt: Müller Max, Weber Mia');
    });

    it('propagates student rename to other students wishes and retains raw wish input', () => {
        const state = new DomainState();
        state.selectedProfile = { id: 'j7', tags: ['BKU', 'Spanisch'] };
        
        // Setup initial classes
        const k1: Klasse = { name: '07R1', typ: 'R', max: 20, targetSpan: 0, mitglieder: [] };
        state.klassen = [k1];

        // Setup students: Max Müller has rawW1 = "Anna Schmidt" (resolves to Anna Schmidt)
        const s1: Student = {
            id: 1,
            nachname: 'Müller',
            vorname: 'Max',
            fullname: 'Müller Max',
            geschlecht: 'M',
            alteKlasse: '',
            bku: false,
            spanisch: false,
            schulform: 'R',
            w1: '',
            w2: '',
            dn1: '',
            dn2: '',
            rawW1: 'Schmidt Anna',
            zugewiesenZu: '07R1',
            isLocked: false,
            hasFSP: false,
            customTags: {},
            rawData: {}
        };
        const s2: Student = {
            id: 2,
            nachname: 'Schmidt',
            vorname: 'Anna',
            fullname: 'Schmidt Anna',
            geschlecht: 'W',
            alteKlasse: '',
            bku: false,
            spanisch: false,
            schulform: 'R',
            w1: '',
            w2: '',
            dn1: '',
            dn2: '',
            rawW1: '',
            zugewiesenZu: '07R1',
            isLocked: false,
            hasFSP: false,
            customTags: {},
            rawData: {}
        };

        state.rawStudentsData = [s1, s2];
        k1.mitglieder = [s1, s2];
        
        // Rebuild name index and recalculate relations
        state.recalculateRelations();

        const [max, anna] = state.rawStudentsData;
        expect(max.w1).toBe('Schmidt Anna'); // successfully resolved
        expect(max.rawW1).toBe('Schmidt Anna');

        // Rename s2 (Schmidt Anna -> Schmidt-Müller Anna)
        state.updateStudent(s2.id, { nachname: 'Schmidt-Müller', vorname: 'Anna' });

        // Verify s2 fullname updated
        expect(anna.fullname).toBe('Schmidt-Müller Anna');

        // Verify s1's wish updated automatically to the new name!
        expect(max.w1).toBe('Schmidt-Müller Anna');
        expect(max.rawW1).toBe('Schmidt Anna');
    });
});

describe('DomainState Undo/Redo tests', () => {
    it('saveUndoState pushes state to undoStack and limits to 20 items', () => {
        const state = new DomainState();
        state.undoStack = [];

        // Push 25 states
        for (let i = 0; i < 25; i++) {
            state.numR = i;
            state.saveUndoState();
        }

        // Should only keep the last 20 states
        expect(state.undoStack.length).toBe(20);
        // The oldest state in the stack should be the one where numR was 5
        expect(state.undoStack[0].numR).toBe(5);
        // The newest state in the stack should be the one where numR was 24
        expect(state.undoStack[19].numR).toBe(24);
    });

    it('undo restores state correctly and removes from undoStack', () => {
        const state = new DomainState();
        state.undoStack = [];

        state.numR = 5;
        state.numH = 3;
        const s1: Student = {
            id: 1,
            nachname: 'A',
            vorname: 'B',
            fullname: 'A B',
            geschlecht: 'M',
            alteKlasse: '',
            bku: false,
            spanisch: false,
            schulform: 'R',
            w1: '',
            w2: '',
            dn1: '',
            dn2: '',
            zugewiesenZu: null,
            isLocked: false,
            hasFSP: false,
            customTags: {},
            rawData: {}
        };
        state.rawStudentsData = [s1];

        const k1: Klasse = { name: '05G1', typ: 'R', max: 20, targetSpan: 0, mitglieder: [] };
        state.klassen = [k1];

        // Save state
        state.saveUndoState();

        // Mutate state
        state.numR = 10;
        state.numH = 10;
        state.rawStudentsData = [];
        state.klassen = [];

        expect(state.undoStack.length).toBe(1);

        // Perform undo
        state.undo();

        expect(state.undoStack.length).toBe(0);
        expect(state.numR).toBe(5);
        expect(state.numH).toBe(3);
        expect(state.rawStudentsData.length).toBe(1);
        expect(state.rawStudentsData[0].fullname).toBe('A B');
        expect(state.klassen.length).toBe(1);
        expect(state.klassen[0].name).toBe('05G1');
    });

    it('undo does nothing when stack is empty', () => {
        const state = new DomainState();
        state.undoStack = [];
        state.numR = 10;

        state.undo(); // Should not throw

        expect(state.undoStack.length).toBe(0);
        expect(state.numR).toBe(10);
    });

    /** Kleiner Stand zum Hin- und Herschalten. */
    function stand(state: DomainState, numR: number) {
        state.numR = numR;
        state.klassen = [{ name: `05G${numR}`, typ: 'R', max: 20, targetSpan: 0, mitglieder: [] }];
    }

    it('redo stellt einen zurückgenommenen Schritt wieder her', () => {
        const state = new DomainState();
        state.undoStack = [];
        state.redoStack = [];

        stand(state, 5);
        state.saveUndoState();
        stand(state, 9);

        state.undo();
        expect(state.numR).toBe(5);
        expect(state.canRedo).toBe(true);

        state.redo();
        expect(state.numR).toBe(9);
        expect(state.klassen[0].name).toBe('05G9');
        expect(state.canRedo).toBe(false);
        expect(state.canUndo).toBe(true);
    });

    it('trägt mehrere Schritte in beide Richtungen', () => {
        const state = new DomainState();
        state.undoStack = [];
        state.redoStack = [];

        stand(state, 1);
        state.saveUndoState();
        stand(state, 2);
        state.saveUndoState();
        stand(state, 3);

        state.undo();
        state.undo();
        expect(state.numR).toBe(1);

        state.redo();
        expect(state.numR).toBe(2);
        state.redo();
        expect(state.numR).toBe(3);
        expect(state.canRedo).toBe(false);
    });

    it('verwirft den Wiederherstellen-Zweig, sobald etwas Neues geschieht', () => {
        // Der klassische Fall: zurückgenommen, dann anders weitergearbeitet. Von dort
        // führt kein Weg mehr zum verworfenen Stand – ihn anzubieten wäre eine Falle.
        const state = new DomainState();
        state.undoStack = [];
        state.redoStack = [];

        stand(state, 1);
        state.saveUndoState();
        stand(state, 2);
        state.undo();
        expect(state.canRedo).toBe(true);

        state.saveUndoState();  // neue Aktion
        stand(state, 7);

        expect(state.canRedo).toBe(false);
    });

    it('redo tut nichts, wenn nichts zurückgenommen wurde', () => {
        const state = new DomainState();
        state.undoStack = [];
        state.redoStack = [];
        stand(state, 4);

        state.redo(); // darf nicht werfen

        expect(state.numR).toBe(4);
        expect(state.canRedo).toBe(false);
    });

    it('begrenzt auch den Wiederherstellen-Stapel auf 20 Schritte', () => {
        const state = new DomainState();
        state.undoStack = [];
        state.redoStack = [];

        for (let i = 0; i < 25; i++) {
            stand(state, i);
            state.saveUndoState();
        }
        for (let i = 0; i < 25; i++) state.undo();

        expect(state.redoStack.length).toBe(20);
    });

    // Übernommen aus PR #103: der catch-Zweig in undo() war bisher ungetestet.
    describe('Fehlerbehandlung in undo()', () => {
        beforeEach(() => {
            toastState.toasts = [];
            vi.restoreAllMocks();
        });

        it('protokolliert den Fehler und zeigt einen Fehler-Toast', () => {
            const state = new DomainState();
            state.saveUndoState(); // damit die Leerprüfung nicht greift

            const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            vi.spyOn(state, 'updateStatus').mockImplementation(() => {
                throw new Error('Testfehler');
            });

            state.undo();

            expect(consoleSpy).toHaveBeenCalledWith('Error restoring undo state:', expect.any(Error));
            expect(toastState.toasts.length).toBe(1);
            expect(toastState.toasts[0].message).toBe('Fehler beim Rückgängigmachen.');
            expect(toastState.toasts[0].type).toBe('error');

            vi.restoreAllMocks();
        });
    });
});

// Übernommen aus PR #85: sichert den M2-Fix ab.
describe('DomainState Klassenkapazitäten', () => {
    it('überschreibt manuell gesetzte Kapazitäten nicht mit dem neuen Standardwert', () => {
        const state = new DomainState();

        const k1: Klasse = { name: '05G1', typ: 'R', max: 20, targetSpan: 0, mitglieder: [] };
        const k2: Klasse = { name: '05G2', typ: 'R', max: 20, targetSpan: 0, mitglieder: [] };
        const k3: Klasse = { name: '05F1', typ: 'H', max: 15, targetSpan: 0, mitglieder: [] };
        const k4: Klasse = { name: '05F2', typ: 'H', max: 15, targetSpan: 0, mitglieder: [] };
        state.klassen = [k1, k2, k3, k4];

        // 05G1 und 05F1 wurden von Hand angepasst
        state.customCapacities = { '05G1': 35, '05F1': 25 };
        k1.max = 35;
        k3.max = 25;

        state.updateDefaultClassCapacity('R', 30);
        state.updateDefaultClassCapacity('H', 22);

        expect(state.klassen[0].max).toBe(35); // manuell gesetzt, bleibt
        expect(state.klassen[1].max).toBe(30); // Standard, wird angepasst
        expect(state.klassen[2].max).toBe(25); // manuell gesetzt, bleibt
        expect(state.klassen[3].max).toBe(22); // Standard, wird angepasst
    });

    it('nimmt geänderte Plätze einzeln zurück', () => {
        const state = new DomainState();
        state.defaultMaxGym = 30;
        state.klassen = ['05G1', '05G2'].map(name => ({ name, typ: 'R', max: 30, targetSpan: 0, mitglieder: [] }));
        const plaetze = () => state.klassen.map(k => k.max);

        state.updateClassCapacity('05G1', 34);
        state.updateDefaultClassCapacity('R', 31);
        expect(plaetze()).toEqual([34, 31]);

        state.undo();
        expect(plaetze()).toEqual([34, 30]);
        expect(state.defaultMaxGym).toBe(30);
        state.undo();
        expect(plaetze()).toEqual([30, 30]);
        // Von Hand gesetzt gilt nicht mehr, sonst bliebe die Klasse beim nächsten Standardwert stehen.
        expect(state.customCapacities).toEqual({});

        state.redo();
        expect(plaetze()).toEqual([34, 30]);
    });
});
