import type { ProjectData } from './types';
import { jahrgangsKonflikt, validateProjectData } from './projectValidation';
import { toastState } from './toast.svelte';
import { xlsxBufferToCSV } from './utils/excelUtils';

/** Bietet eine fertige Datei zum Speichern an. Safari klickt nur Verweise, die wirklich auf der Seite stehen. */
export function ladeHerunter(inhalt: BlobPart, name: string, typ: string) {
    const url = URL.createObjectURL(new Blob([inhalt], { type: typ }));
    const verweis = document.createElement('a');
    verweis.href = url;
    verweis.download = name;
    document.body.appendChild(verweis);
    verweis.click();
    document.body.removeChild(verweis);
    URL.revokeObjectURL(url);
}

/**
 * Dateien einlesen, die jemand ausgewählt hat: Schülerlisten und Projektdateien.
 *
 * Klappt etwas nicht, erscheint eine Meldung, mit der eine Lehrkraft etwas anfangen kann, und das
 * Ergebnis ist null. Die technische Ursache steht in der Konsole.
 */
function melde(text: string): null {
    toastState.add(text, 'error', 12000);
    return null;
}

async function liesInhalt(datei: File): Promise<ArrayBuffer | null> {
    try {
        const inhalt = await datei.arrayBuffer();
        return inhalt.byteLength > 0 ? inhalt : melde(`„${datei.name}“ ist leer.`);
    } catch (e) {
        // Verschoben, gelöscht – oder nur in der Cloud vorhanden, und das Netz fehlt gerade.
        console.error('Datei nicht lesbar:', e);
        return melde(`„${datei.name}“ lässt sich nicht öffnen. Liegt die Datei noch dort und ist sie vollständig auf diesem Gerät?`);
    }
}

/** Eine Schülerliste als CSV; Excel wird dabei umgewandelt. */
export async function liesSchuelerliste(datei: File): Promise<ArrayBuffer | null> {
    const inhalt = await liesInhalt(datei);
    if (!inhalt || !/\.(xlsx|xls)$/i.test(datei.name)) return inhalt;
    try {
        return new TextEncoder().encode(xlsxBufferToCSV(inhalt)).buffer as ArrayBuffer;
    } catch (e) {
        console.error('Excel-Datei nicht lesbar:', e);
        return melde('Fehler beim Lesen der Excel-Datei. Bitte prüfe das Format.');
    }
}

/** `profilId` ist der gewählte Jahrgang; eine Datei des anderen wird abgelehnt. */
export async function liesProjektdatei(datei: File, profilId: string | undefined): Promise<ProjectData | null> {
    const inhalt = await liesInhalt(datei);
    if (!inhalt) return null;
    let projekt: ProjectData;
    try {
        // __proto__ und constructor fallen heraus, bevor irgendetwas die Daten anfasst.
        projekt = validateProjectData(JSON.parse(
            new TextDecoder().decode(inhalt),
            (k, v) => (k === '__proto__' || k === 'constructor' ? undefined : v)
        ));
    } catch (e) {
        console.error('Projektdatei unbrauchbar:', e);
        return melde(`„${datei.name}“ ist beschädigt oder kein Plan des Klassenplaners. Solche Dateien entstehen über „Plan als Datei sichern“ und enden auf .json.`);
    }
    const konflikt = jahrgangsKonflikt(projekt, profilId);
    return konflikt ? melde(konflikt) : projekt;
}
