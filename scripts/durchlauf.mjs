/**
 * Fährt die gebaute App einmal komplett durch und macht dabei Screenshots.
 *
 * Prüft das, was Tests nicht abdecken: dass die Einzeldatei im Browser wirklich
 * startet, dass der Import-Assistent eine echte Datei annimmt, dass die Verteilung
 * läuft und dass alle Icons als Symbol und nicht als Klartext ankommen. Genau der
 * letzte Fall ist schon zweimal aufgetreten und in keinem Unit-Test sichtbar.
 * Dazu zwei Dinge, die ein Paketwechsel still brechen könnte: Die App greift nie
 * auf das Netz zu, und kein Fehler bleibt unbehandelt. Und ohne Urhebervermerk und
 * Lizenztexte darf die Datei nicht weitergegeben werden.
 *
 *   npm run build && node scripts/durchlauf.mjs [ausgabeordner]
 *
 * Braucht Chrome, siehe browser.mjs. Nichts geht nach aussen — der Browser läuft
 * ohne Fenster gegen die lokale Datei.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { starteBrowser } from './browser.mjs';
import { sichereIconVerwendungen } from './icon-namen.mjs';

const WURZEL = path.resolve(import.meta.dirname, '..');
const AUSGABE = path.resolve(process.argv[2] ?? path.join(WURZEL, 'durchlauf'));
const DATEI = path.join(WURZEL, 'dist', 'Klassenplaner-Pro.html');
const CSV = path.join(AUSGABE, 'testdaten.csv');

if (!fs.existsSync(DATEI)) {
    console.error('dist/Klassenplaner-Pro.html fehlt — bitte zuerst "npm run build" ausführen.');
    process.exit(1);
}
fs.mkdirSync(AUSGABE, { recursive: true });

// Testdaten frisch erzeugen, damit der Durchlauf ohne Vorbereitung startet.
await new Promise((fertig, fehler) => {
    const p = spawn(process.execPath, [path.join(WURZEL, 'scripts/testdaten.mjs'), CSV], { stdio: 'inherit' });
    p.on('exit', c => (c === 0 ? fertig() : fehler(new Error('testdaten.mjs fehlgeschlagen'))));
});

const browser = await starteBrowser(AUSGABE, 9333);
let fehlgeschlagen = false;
try {
    const { sende, oeffne, werte, klick, zeigt, schuss, insNetz, unbehandelt } = await browser.neueSeite();
    await oeffne('file://' + DATEI);
    // Alten Stand verwerfen, sonst startet die App im Zustand des letzten Laufs.
    await werte('localStorage.clear()');
    await oeffne('file://' + DATEI);

    console.log('1/6 Profil wählen');
    await klick('Jahrgang 5 Planer');
    await schuss('startbildschirm');

    console.log('2/6 Datei einspielen');
    const feld = await werte(`document.querySelector('input[type=file][accept*="csv"]')`, false);
    await sende('DOM.setFileInputFiles', { files: [CSV], objectId: feld });
    await zeigt('Import starten');
    await schuss('import-assistent');

    console.log('3/6 Import bestätigen');
    await klick('Import starten');
    await schuss('board');

    console.log('4/6 Verteilung würfeln');
    await klick('Neu würfeln');
    await schuss('uebersicht');
    await klick('Ausführlich');
    await schuss('karten');
    await klick('Übersicht');

    console.log('5/6 Auswertung öffnen');
    await klick('Analyse');
    await schuss('auswertung');

    // Der Schalter trägt nur sein Icon als Text; die Ligatur heißt dark_mode.
    console.log('6/6 Dunkles Schema');
    await klick('dark_mode');
    await schuss('auswertung-dunkel');
    await klick('Board');
    await schuss('board-dunkel');
    await klick('light_mode');

    // Die eigentliche Kontrolle: ein Icon, das die Schrift nicht kennt, wird als
    // Wort gerendert und ist dann viel breiter als hoch.
    //
    // Bewusst NICHT nur die gerade sichtbaren Icons: am Ende des Durchlaufs steht
    // gut ein Fünftel von ihnen im Dokument, der Rest steckt in Startbild, Dialogen
    // und Zuständen, die dieser Lauf nicht erreicht. Geprüft wird deshalb jeder im
    // Quelltext gefundene Name, gerendert in einer eigenen Leiste.
    const namen = [...sichereIconVerwendungen(WURZEL).keys()];
    const bericht = JSON.parse(await werte(`(async () => {
        await document.fonts.ready;
        const blatt = document.createElement('div');
        blatt.style.cssText = 'position:fixed;left:-9999px;top:0;display:flex;flex-wrap:wrap';
        for (const n of ${JSON.stringify(namen)}) {
            const i = document.createElement('span');
            i.className = 'material-symbols-rounded';
            i.textContent = n;
            i.dataset.name = n;
            blatt.append(i);
        }
        document.body.append(blatt);
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        const alsText = [...blatt.children]
            .map(e => ({ name: e.dataset.name, r: e.getBoundingClientRect() }))
            .filter(x => x.r.height > 0 && x.r.width > x.r.height * 1.6)
            .map(x => x.name);
        // Setzt eine Größenklasse am Icon sich durch? Sie verlor einmal still gegen die
        // Grundregel in app.css, und alle Icons standen bei 24 Pixeln.
        blatt.firstChild.classList.add('text-[12px]');
        const groesse = getComputedStyle(blatt.firstChild).fontSize;
        blatt.remove();
        return JSON.stringify({ geprueft: ${namen.length}, alsTextGerendert: alsText, groesse });
    })()`));

    console.log(`\nGeprüfte Icons: ${bericht.geprueft}`);
    if (bericht.alsTextGerendert.length > 0) {
        console.error('Als Klartext gerendert statt als Symbol: ' + bericht.alsTextGerendert.join(', '));
        fehlgeschlagen = true;
    } else {
        console.log('Alle als Symbol gerendert.');
    }
    if (bericht.groesse !== '12px') {
        console.error(`Icon mit text-[12px] erscheint in ${bericht.groesse} – die Grundregel in app.css überstimmt die Größenklassen.`);
        fehlgeschlagen = true;
    }
    if (insNetz.size > 0) {
        console.error('Zugriff auf das Netz, die App hält aber Daten von Kindern: ' + [...insNetz].join(', '));
        fehlgeschlagen = true;
    } else {
        console.log('Kein Zugriff auf das Netz.');
    }
    if (unbehandelt.size > 0) {
        console.error('Unbehandelte Fehler: ' + [...unbehandelt].join(' | '));
        fehlgeschlagen = true;
    }
    const fertig = fs.readFileSync(DATEI, 'utf8');
    const ohneLizenz = ['Licensed under the EUPL', 'SIL OPEN FONT LICENSE', 'Apache License', 'Svelte Contributors']
        .filter(t => !fertig.includes(t));
    if (ohneLizenz.length > 0) {
        console.error('In der fertigen Datei fehlt: ' + ohneLizenz.join(', '));
        fehlgeschlagen = true;
    } else {
        console.log('Urhebervermerk und Lizenztexte sind enthalten.');
    }
    console.log(`Screenshots in ${AUSGABE}`);
} catch (e) {
    console.error('Durchlauf abgebrochen:', e.message);
    fehlgeschlagen = true;
} finally {
    await browser.beende();
}

process.exit(fehlgeschlagen ? 1 : 0);
