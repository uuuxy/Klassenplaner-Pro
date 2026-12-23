/**
 * Schreibt einen erfundenen Jahrgang als CSV, zum Ausprobieren der App von Hand und für den
 * Durchlauf in scripts/durchlauf.mjs. Was darin vorkommt, steht in erfundeneKinder.ts.
 *
 * Aufruf:  node scripts/testdaten.mjs [zieldatei.csv] [anzahl] [j5|j7]
 */
import fs from 'node:fs';
import { erfundeneListe } from '../src/gemeinsam/erfundeneKinder.ts';

const [ziel = 'testdaten-jahrgang5.csv', anzahl = '78', jahrgang = 'j5'] = process.argv.slice(2);
if (jahrgang !== 'j5' && jahrgang !== 'j7') throw new Error(`Jahrgang ${jahrgang} gibt es nicht, nur j5 und j7.`);

const liste = erfundeneListe(jahrgang, Number(anzahl));
fs.writeFileSync(ziel, liste, 'utf8');

const [kopf, ...zeilen] = liste.split('\r\n').map(z => z.split(';'));
const zaehle = (spalte, wert) => zeilen.filter(z => z[kopf.indexOf(spalte)] === wert).length;
const teile = jahrgang === 'j5'
    ? [['Gym', 'Schulform', 'Gym'], ['Fö', 'Schulform', 'Fö'], ['FSP', 'FSP', 'x'], ['Bläser', 'Bläserklasse', 'x'], ['Sing', 'Singklasse', 'x']]
    : [['R', 'Schulform', 'R'], ['H', 'Schulform', 'H'], ['FSP', 'FSP', 'x'], ['BKU', 'BKU', 'x'], ['Spanisch', 'Spanisch', 'x']];
console.log(`${ziel}: ${zeilen.length} Schüler — ${teile.map(([name, spalte, wert]) => `${name} ${zaehle(spalte, wert)}`).join(', ')}`);
