/**
 * Macht aus der Bedienungsanleitung, dem Blatt zum Datenschutz und den Sortierprinzipien je eine PDF zum
 * Weitergeben. Die Bilder entstehen dabei frisch aus dem gebauten Programm, mit erfundenen Kindern aus
 * testdaten.mjs.
 *
 *   npm run build && npm run anleitungen
 *
 * Nötig, sobald sich einer der Texte oder die Oberfläche sichtbar ändert. Braucht Chrome, siehe browser.mjs.
 *
 * Hält der Git-Haken die Bedienungsanleitung für eine Schülerliste, waren es zufällige Zeichen in den
 * gepackten Bildern. Der Haken bleibt, wie er ist: Noch einmal erzeugen genügt.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { starteBrowser } from './browser.mjs';

const WURZEL = path.resolve(import.meta.dirname, '..');
const AUSGABE = path.join(WURZEL, 'durchlauf', 'anleitungen');
const DATEI = path.join(WURZEL, 'dist', 'Klassenplaner-Pro.html');
if (!fs.existsSync(DATEI)) {
    console.error('dist/Klassenplaner-Pro.html fehlt — bitte zuerst "npm run build" ausführen.');
    process.exit(1);
}

const fein = (text) => text
    .replace(/&/g, '&amp;').replace(/<(https:[^>]+)>/g, '[$1]($1)').replace(/</g, '&lt;')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/`(.+?)`/g, '<kbd>$1</kbd>')
    // Verweise auf andere Dateien des Projekts führen aus einer weitergegebenen PDF nirgendwohin.
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, t, ziel) => (ziel.startsWith('https:') ? `<a href="${ziel}">${t}</a>` : t));

/** Versteht, was in den Texten vorkommt: Überschriften, Tabellen, Absätze und Listen ohne Unterpunkte. */
function alsHtml(text, bilder) {
    const zeilen = text.split('\n');
    const teile = [];
    let i = 0;
    const weiter = (passt) => {
        let t = '';
        while (zeilen[i]?.trim() && passt(zeilen[i])) t += ' ' + zeilen[i++].trim();
        return t;
    };
    while (i < zeilen.length) {
        const zeile = zeilen[i];
        const titel = zeile.match(/^(#+) (.*)/);
        const punkt = zeile.match(/^(-|\d+\.) /);
        if (!zeile.trim()) i++;
        else if (titel) {
            i++;
            const bild = bilder[titel[2]];
            teile.push(`<h${titel[1].length}>${fein(titel[2])}</h${titel[1].length}>`);
            if (bild) teile.push(`<figure><img src="${bild.daten}" style="width:${bild.breite ?? '100%'}"><figcaption>${bild.text}</figcaption></figure>`);
        } else if (zeile.startsWith('|')) {
            const reihen = [];
            while (zeilen[i]?.startsWith('|')) reihen.push(zeilen[i++].slice(1, -1).split('|').map(z => fein(z.trim())));
            const [kopf, , ...rest] = reihen;
            const reihe = (r, art) => `<tr>${r.map(z => `<${art}>${z}</${art}>`).join('')}</tr>`;
            // Leere Antworten füllt jemand mit dem Stift aus.
            const zumAusfuellen = rest.every(r => r.at(-1) === '');
            teile.push(`<table class="${zumAusfuellen ? 'ausfuellen' : ''}">${reihe(kopf, 'th')}${rest.map(r => reihe(r, 'td')).join('')}</table>`);
        } else if (punkt) {
            const art = punkt[1] === '-' ? 'ul' : 'ol';
            const punkte = [];
            while (zeilen[i]?.match(/^(-|\d+\.) /)) {
                const anfang = zeilen[i++].replace(/^(-|\d+\.) /, '');
                punkte.push(`<li>${fein(anfang + weiter(z => /^ +\S/.test(z)))}</li>`);
            }
            teile.push(`<${art}>${punkte.join('')}</${art}>`);
        } else teile.push(`<p>${fein(weiter(z => !/^(#|\||- |\d+\. )/.test(z)))}</p>`);
    }
    return teile.join('');
}

const schrift = (staerke) => {
    const datei = path.join(WURZEL, `node_modules/@fontsource/google-sans/files/google-sans-latin-${staerke}-normal.woff2`);
    return `@font-face { font-family: G; font-weight: ${staerke}; src: url(data:font/woff2;base64,${fs.readFileSync(datei).toString('base64')}) }`;
};
const GESTALTUNG = `${schrift(400)}${schrift(500)}
@page { size: A4; margin: 16mm 18mm 18mm }
body { font: 10.3pt/1.5 G, sans-serif; color: #1f1f1f; margin: 0 }
h1 { font-weight: 400; font-size: 23pt; line-height: 1.25; margin: 0 0 4mm }
h2 { font-weight: 400; font-size: 16pt; color: #0b57d0; margin: 7mm 0 2mm; break-after: avoid }
h3 { font-weight: 500; font-size: 11.5pt; margin: 5mm 0 1.5mm; break-after: avoid }
p { margin: 0 0 2.5mm }
ul, ol { margin: 0 0 3mm; padding-left: 6mm }
li { margin-bottom: 1.2mm; break-inside: avoid }
strong, th { font-weight: 500 }
a { color: #0b57d0; text-decoration: none }
table { border-collapse: collapse; width: 100%; margin: 1mm 0 4mm }
th { text-align: left; color: #444746 }
td, th { padding: 1.6mm 3mm 1.6mm 0; border-bottom: .3mm solid #c4c7c5; vertical-align: top }
td:first-child, th:first-child { min-width: 42mm }
tr { break-inside: avoid }
.ausfuellen td { height: 11mm }
.ausfuellen td:first-child { width: 58% }
.ausfuellen td:last-child { border-left: .3mm solid #c4c7c5 }
kbd { font: inherit; padding: 0 1.2mm; border: .3mm solid #c4c7c5; border-radius: 1mm }
figure { margin: 2mm 0 5mm; break-inside: avoid; text-align: center }
img { box-sizing: border-box; border: .3mm solid #c4c7c5; border-radius: 3mm }
figcaption { font-size: 9pt; color: #444746; margin-top: 1.5mm }`;

const browser = await starteBrowser(AUSGABE, 9336);
try {
    const liste = path.join(AUSGABE, 'testdaten-j7.csv');
    execFileSync(process.execPath, [path.join(WURZEL, 'scripts/testdaten.mjs'), liste, '110', 'j7']);
    const { sende, oeffne, werte, klick, zeigt, ruhe } = await browser.neueSeite();
    const fenster = (width, height) => sende('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1.25, mobile: false });
    // Kleiner Ausschnitt, mäßige Güte: Der Git-Haken lässt keine Datei über 512 KB durch.
    const knipse = async (clip) => {
        await ruhe();
        const { data } = await sende('Page.captureScreenshot', { format: 'jpeg', quality: 58, ...(clip && { clip: { ...clip, scale: 1 } }) });
        return 'data:image/jpeg;base64,' + data;
    };

    await fenster(1280, 800);
    await oeffne('file://' + DATEI);
    await klick('Jahrgang 7');
    const feld = await werte(`document.querySelector('input[type=file][accept*="csv"]')`, false);
    await sende('DOM.setFileInputFiles', { files: [liste], objectId: feld });
    await zeigt('Liste einlesen');
    await klick('Liste einlesen');
    await zeigt('Neu würfeln');
    // Das Kind mit den meisten Zeichen, damit rechts etwas zu sehen ist.
    await werte(`[...document.querySelectorAll('.zeile')].sort((a, b) => b.querySelectorAll('*').length - a.querySelectorAll('*').length)[0].click()`);
    const klassen = await knipse();
    await fenster(1280, 960);
    await klick('Bearbeiten');
    const rahmen = JSON.parse(await werte(`JSON.stringify((r => ({ x: r.x - 16, y: r.y - 16, width: r.width + 32, height: r.height + 32 }))(document.querySelector('.dialog').getBoundingClientRect()))`));
    const kind = await knipse(rahmen);
    await klick('^Fertig$');
    await klick('Auswertung');
    const auswertung = await knipse({ x: 0, y: 0, width: 1280, height: 610 });

    // Nach der Überschrift, unter der das Bild steht.
    const bilder = {
        'Die Klassen ansehen': { daten: klassen, text: 'Die Übersicht. Rechts stehen die Einzelheiten zum angeklickten Kind. Alle Namen sind erfunden.' },
        'Ein Kind': { daten: kind, text: '„Bearbeiten“: Jede Angabe gilt sofort.', breite: '62%' },
        'Hinweise': { daten: auswertung, text: 'Die Auswertung mit den Zahlen beider Zweige' }
    };
    for (const [name, pdf = name] of [['bedienungsanleitung_icons'], ['datenschutz'], ['Sortierprinzipien', 'Prinzipien der Klasseneinteilung']]) {
        const text = fs.readFileSync(path.join(WURZEL, 'docs', name + '.md'), 'utf8');
        const seite = path.join(AUSGABE, name + '.html');
        const titel = text.match(/^# (.*)/m)[1];
        fs.writeFileSync(seite, `<!DOCTYPE html><html lang="de"><meta charset="utf-8"><title>Klassenplaner Pro: ${titel}</title><style>${GESTALTUNG}</style>${alsHtml(text, bilder)}</html>`);
        await oeffne('file://' + seite);
        await werte('document.fonts.ready.then(() => 1)');
        const { data } = await sende('Page.printToPDF', {
            preferCSSPageSize: true, printBackground: true, displayHeaderFooter: true, headerTemplate: '<span></span>',
            footerTemplate: '<div style="width:100%;font:8px sans-serif;color:#444746;text-align:center">Klassenplaner Pro · Seite <span class="pageNumber"></span> von <span class="totalPages"></span></div>'
        });
        fs.writeFileSync(path.join(WURZEL, 'docs', pdf + '.pdf'), Buffer.from(data, 'base64'));
        console.log(`docs/${pdf}.pdf, ${Math.round(data.length * 0.75 / 1024)} KB`);
    }
} finally {
    await browser.beende();
}
