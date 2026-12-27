import type { Student } from '../types';
import { domainState } from './domain.svelte';
import { uiState } from './ui.svelte';

/**
 * Kinder per Maus in eine Klasse ziehen – für Karten und Übersicht dieselben Regeln.
 *
 * Eigener Datentyp statt 'text/plain': Für fremde Seiten und Fenster ist er nicht lesbar,
 * sie können also weder etwas hineinziehen noch etwas auslesen.
 */
const DATENTYP = 'application/x-klassenplaner-student';

export function beginneZiehen(e: DragEvent, student: Student) {
    uiState.hoveredStudent = null;
    if (!e.dataTransfer) return;
    const { anschluss } = domainState;
    if (anschluss) {
        if (!anschluss.greife(student)) return e.preventDefault();
        e.target?.addEventListener('dragend', () => anschluss.lassLos(), { once: true });
    }
    e.dataTransfer.setData(DATENTYP, student.id.toString());
    e.dataTransfer.effectAllowed = 'move';
}

/**
 * Ereignisse für eine Klasse als Ablageziel, zum Ausbreiten auf ihrem Element.
 *
 * Fremdes wird gar nicht erst als Ziel angenommen: Ohne preventDefault() im dragover lehnt
 * der Browser den Drop von selbst ab, und eine Datei aus dem Dateimanager zeigt keine
 * Markierung, die dann doch nichts bewirkt.
 */
export function ablageziel(klasse: () => string, markiere: (an: boolean) => void) {
    const istEigenes = (e: DragEvent) => !!e.dataTransfer?.types.includes(DATENTYP);
    const nimmAn = (e: DragEvent) => {
        e.preventDefault();
        e.dataTransfer!.dropEffect = 'move';
    };
    return {
        // Kommt eine andere Zeile unter den Zeiger, meldet der Browser zuerst nur das Betreten. Bliebe es
        // unbeantwortet, spränge ein Kind zurück, das genau dann losgelassen wird: nach einem schnellen Wurf oder
        // wenn jemand anders gerade eins verschoben hat und die Zeilen nachrücken.
        ondragenter(e: DragEvent) {
            if (istEigenes(e)) nimmAn(e);
        },
        ondragover(e: DragEvent) {
            if (!istEigenes(e)) return;
            nimmAn(e);
            markiere(true);
        },
        ondragleave(e: DragEvent) {
            // Der Wechsel zwischen zwei Zeilen derselben Klasse ist kein Verlassen.
            if (!(e.currentTarget as Element).contains(e.relatedTarget as Node | null)) markiere(false);
        },
        ondrop(e: DragEvent) {
            if (!istEigenes(e)) return;
            e.preventDefault();
            markiere(false);
            const id = parseInt(e.dataTransfer!.getData(DATENTYP), 10);
            if (!isNaN(id)) domainState.moveStudent(id, klasse());
            // Die Zeile ist mit dem Kind umgezogen, ihr dragend bliebe aus.
            domainState.anschluss?.lassLos();
        }
    };
}
