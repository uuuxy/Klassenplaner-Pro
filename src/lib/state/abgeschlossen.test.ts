import { beforeEach, describe, expect, it } from 'vitest';
import { liesZustand } from '../../gemeinsam/zustand';
import { toastState } from '../toast.svelte';
import { DomainState } from './domain.svelte';

const LISTE = ['Nachname;Vorname;Geschlecht;Schulform;Freund 1', 'Ahorn;Mia;w;R;Birke Tom', 'Birke;Tom;m;R;', 'Linde;Max;m;R;', 'Esche;Pia;w;H;'];
const alsDatei = (zeilen: string[]) => new TextEncoder().encode(zeilen.join('\n')).buffer as ArrayBuffer;

function plan() {
    const ds = new DomainState();
    ds.selectProfile('j7');
    ds.smartSyncCSVFromBuffer(alsDatei(LISTE));
    ds.moveStudent(1, '07R1');
    ds.moveStudent(2, '07R2');
    ds.moveStudent(1, '07R3');
    ds.undo();
    ds.wuerfe = [1, 2].map(nr => ({
        nr, typ: 'R' as const, klassen: ['07R1', '07R2', '07R3'], plaetze: new Map([[1, { klasse: '07R2', fixiert: false }]]), kennzahlen: ds.kennzahlenFuer('R')
    }));
    ds.aktiverWurf = { R: 2, H: 0 };
    return ds;
}

/** Alles, womit sich ein Plan ändern lässt. Wer hier etwas dazuschreibt, denkt auch in domain.svelte.ts an `istZu`. */
const AENDERUNGEN: Record<string, (ds: DomainState) => void> = {
    'Kind verschieben': ds => ds.moveStudent(1, '07R2'),
    'Kinder tauschen': ds => ds.tauscheSchueler(1, 2),
    'Kind fixieren': ds => ds.toggleLock(1),
    'Klasse fixieren': ds => ds.toggleLockClass('07R1'),
    'Förderschwerpunkt': ds => ds.toggleFSP(1),
    'Kind bearbeiten': ds => ds.updateStudent(1, { vorname: 'Mina' }),
    'Kind hinzufügen': ds => ds.addStudent({ nachname: 'Ulme', vorname: 'Jan', schulform: 'R' }),
    'Kind löschen': ds => ds.deleteStudent(1),
    'Klasse umbenennen': ds => ds.benenneKlasse('07R1', '7a'),
    'Plätze einer Klasse': ds => ds.updateClassCapacity('07R1', 12),
    'Plätze je Klasse': ds => ds.updateDefaultClassCapacity('H', 12),
    'Klassenzahl': ds => ds.changeClassCount('R', 1),
    'Einstellung': ds => ds.nachRueckfrage('Einstellung ändern', () => { ds.settingsR.strengesBkuLimit = false; }),
    'Rückgängig': ds => ds.undo(),
    'Wiederherstellen': ds => ds.redo(),
    'früherer Wurf': ds => ds.zeigeWurf('R', 1),
    'Fixierungen aufheben': ds => ds.unlockAllStudents('R'),
    'Liste aktualisieren': ds => ds.smartSyncCSVFromBuffer(alsDatei(LISTE.slice(0, 3))),
    'neue Liste': ds => ds.importCSVFromBuffer(alsDatei(LISTE.slice(0, 3))),
    'Plan aus Datei': ds => ds.importProject({ profileId: 'j7', students: [] }),
    'Plan löschen': ds => ds.resetData()
};

describe('Abgeschlossener Plan', () => {
    beforeEach(() => { toastState.toasts = []; });

    it.each(Object.entries(AENDERUNGEN))('bleibt, wie er ist: %s', (_, aendere) => {
        // Erst am offenen Plan, sonst prüfte der Test vielleicht etwas, das ohnehin nichts bewirkt.
        const offen = plan(), vorher = JSON.stringify(liesZustand(offen));
        aendere(offen);
        expect(JSON.stringify(liesZustand(offen))).not.toBe(vorher);

        const ds = plan();
        ds.setzeAbgeschlossen(true);
        const abgeschlossen = JSON.stringify(liesZustand(ds));
        const schritte = [ds.undoStack.length, ds.redoStack.length];
        toastState.toasts = [];
        aendere(ds);
        expect(JSON.stringify(liesZustand(ds))).toBe(abgeschlossen);
        expect([ds.undoStack.length, ds.redoStack.length]).toEqual(schritte);
        expect(toastState.toasts.map(t => t.message)).toEqual(['Der Plan ist abgeschlossen. Ändern lässt er sich erst, wenn ihn jemand wieder öffnet.']);
    });

    it('würfelt nicht neu', () => {
        const ds = plan();
        ds.setzeAbgeschlossen(true);
        ds.shuffleAndDistribute(true, 'R');
        expect(toastState.toasts.at(-1)?.message).toContain('abgeschlossen');
    });

    it('ist ohne Kinder nie abgeschlossen, sonst ließe sich keine Liste mehr laden', () => {
        const ds = new DomainState();
        ds.selectProfile('j7');
        // So kommt er vom Server, wenn jemand das letzte Kind entfernt, während ein anderer abschließt.
        ds.abgeschlossen = true;
        expect([ds.abgeschlossen, ds.kannEinteilen]).toEqual([false, true]);
        ds.importCSVFromBuffer(alsDatei(LISTE));
        expect([ds.rawStudentsData.length, ds.abgeschlossen]).toEqual([4, false]);
        expect(toastState.toasts.filter(t => t.message.includes('abgeschlossen'))).toEqual([]);
    });

    it('geht nach dem Öffnen weiter wie davor, auch mit Rückgängig', () => {
        const ds = plan();
        ds.setzeAbgeschlossen(true);
        expect([ds.canUndo, ds.canRedo, ds.kannEinteilen]).toEqual([false, false, false]);
        ds.setzeAbgeschlossen(false);
        expect([ds.canUndo, ds.canRedo, ds.kannEinteilen]).toEqual([true, true, true]);
        ds.redo();
        expect(ds.rawStudentsData[0].zugewiesenZu).toBe('07R3');
        expect(ds.abgeschlossen).toBe(false);
    });
});
