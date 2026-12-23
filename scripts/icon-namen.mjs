/**
 * Findet die Icon-Namen im Quelltext.
 *
 * Gemeinsam genutzt von subset-icons.mjs (was muss in die zugeschnittene Schrift?)
 * und durchlauf.mjs (kommt im Browser jedes davon als Symbol an?). Beide müssen
 * denselben Begriff von "hier wird ein Icon angezeigt" haben, sonst prüft der
 * Durchlauf etwas anderes, als der Zuschnitt aufgenommen hat.
 */
import fs from 'node:fs';
import path from 'node:path';

/** Alle Quelldateien unter src/, ohne Tests. */
export function quelldateien(wurzel) {
    const sammle = (ordner) =>
        fs.readdirSync(ordner, { withFileTypes: true }).flatMap((eintrag) => {
            const p = path.join(ordner, eintrag.name);
            if (eintrag.isDirectory()) return sammle(p);
            return /\.(svelte|ts)$/.test(eintrag.name) && !/\.test\.ts$/.test(eintrag.name) ? [p] : [];
        });
    return sammle(path.join(wurzel, 'src'));
}

/**
 * Stellen, die zweifelsfrei ein Icon anzeigen: der Textinhalt eines Elements mit
 * der Klasse `material-symbols-rounded`. Steht dort ein Ausdruck, zählen dessen
 * Zeichenketten-Literale — `{offen ? 'expand_less' : 'expand_more'}` liefert also
 * beide Namen.
 *
 * Namen, die erst über Umwege dorthin gelangen (etwa als Snippet-Parameter), sind
 * so nicht erkennbar. Für den Zuschnitt deckt der weite Wort-Scan sie ab; für die
 * Browser-Prüfung bleiben sie eine bekannte Lücke.
 *
 * @returns Map von Icon-Name auf die Datei, in der er steht.
 */
export function sichereIconVerwendungen(wurzel) {
    const gefunden = new Map();
    for (const datei of quelldateien(wurzel)) {
        const inhalt = fs.readFileSync(datei, 'utf8');
        const kurz = path.relative(wurzel, datei);
        for (const stelle of inhalt.matchAll(/material-symbols-rounded[^>]*>([^<]*)</g)) {
            const text = stelle[1].trim();
            if (!text) continue;
            if (/^[a-z][a-z0-9_]*$/.test(text)) {
                if (!gefunden.has(text)) gefunden.set(text, kurz);
                continue;
            }
            for (const literal of text.matchAll(/'([a-z][a-z0-9_]*)'|"([a-z][a-z0-9_]*)"/g)) {
                const name = literal[1] ?? literal[2];
                if (!gefunden.has(name)) gefunden.set(name, kurz);
            }
        }
    }
    return gefunden;
}
