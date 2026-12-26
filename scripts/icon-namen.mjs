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
 * Stellen, die zweifelsfrei ein Icon anzeigen:
 * - der Textinhalt eines Elements mit der Klasse `material-symbols-rounded`. Steht dort ein Ausdruck, zählen
 *   dessen Zeichenketten-Literale — `{offen ? 'expand_less' : 'expand_more'}` liefert also beide Namen.
 * - die Angabe `icon` einer Komponente (`icon="print"`) oder eines Eintrags (`icon: 'print'`).
 * - das erste Argument eines Snippets, dessen erster Parameter `icon` heißt.
 *
 * Namen, die auf anderem Weg dorthin gelangen (etwa aus einer Liste), sind so nicht erkennbar. Für den
 * Zuschnitt deckt der weite Wort-Scan sie ab, und im Browser sieht der Durchlauf bei jedem Bild nach, ob
 * ein Symbol als Wort dasteht.
 *
 * @returns Map von Icon-Name auf die Datei, in der er steht.
 */
export function sichereIconVerwendungen(wurzel) {
    const gefunden = new Map();
    for (const datei of quelldateien(wurzel)) {
        const inhalt = fs.readFileSync(datei, 'utf8');
        const merke = (name) => { if (!gefunden.has(name)) gefunden.set(name, path.relative(wurzel, datei)); };
        for (const [, stelle] of inhalt.matchAll(/material-symbols-rounded[^>]*>([^<]*)</g)) {
            const text = stelle.trim();
            if (/^[a-z][a-z0-9_]*$/.test(text)) merke(text);
            else for (const literal of text.matchAll(/(['"])([a-z][a-z0-9_]*)\1/g)) merke(literal[2]);
        }
        for (const angabe of inhalt.matchAll(/\bicon(?:=|: )(['"])([a-z][a-z0-9_]*)\1/g)) merke(angabe[2]);
        for (const [, snippet] of inhalt.matchAll(/#snippet (\w+)\(icon\b/g)) {
            for (const [, name] of inhalt.matchAll(new RegExp(`@render ${snippet}\\('([a-z][a-z0-9_]*)'`, 'g'))) merke(name);
        }
    }
    return gefunden;
}
