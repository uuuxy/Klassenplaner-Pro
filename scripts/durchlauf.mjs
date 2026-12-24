/**
 * Fährt die gebaute App einmal komplett durch und macht dabei Screenshots.
 *
 * Prüft das, was Tests nicht abdecken: dass die Einzeldatei im Browser wirklich
 * startet, dass der Import-Assistent eine echte Datei annimmt, dass die Verteilung
 * läuft und dass alle Icons als Symbol und nicht als Klartext ankommen. Genau der
 * letzte Fall ist schon zweimal aufgetreten und in keinem Unit-Test sichtbar.
 * Ebenso unbemerkt war beim Ausgeben der Klassenlisten lange keine Spalte gewählt.
 * Jede Eingabe ist sofort gespeichert, auch die letzte vor dem Schliessen. Jeder Text
 * hebt sich genug von seinem Grund ab, hell wie dunkel.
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
import { bis, starteBrowser } from './browser.mjs';
import { sichereIconVerwendungen } from './icon-namen.mjs';

const WURZEL = path.resolve(import.meta.dirname, '..');
const AUSGABE = path.resolve(process.argv[2] ?? path.join(WURZEL, 'durchlauf'));
const DATEI = path.join(WURZEL, 'dist', 'Klassenplaner-Pro.html');
const CSV = path.join(AUSGABE, 'testdaten.csv');
const CSV7 = path.join(AUSGABE, 'testdaten-j7.csv');

if (!fs.existsSync(DATEI)) {
    console.error('dist/Klassenplaner-Pro.html fehlt — bitte zuerst "npm run build" ausführen.');
    process.exit(1);
}
fs.mkdirSync(AUSGABE, { recursive: true });

// Testdaten frisch erzeugen, damit der Durchlauf ohne Vorbereitung startet.
const erzeuge = (...angaben) => new Promise((fertig, fehler) => {
    const p = spawn(process.execPath, [path.join(WURZEL, 'scripts/testdaten.mjs'), ...angaben], { stdio: 'inherit' });
    p.on('exit', c => (c === 0 ? fertig() : fehler(new Error('testdaten.mjs fehlgeschlagen'))));
});
await Promise.all([erzeuge(CSV), erzeuge(CSV7, '110', 'j7')]);

const browser = await starteBrowser(AUSGABE, 9333);
let fehlgeschlagen = false;
try {
    const { sende, oeffne, werte, klick, zeigt, schuss, insNetz, unbehandelt, unlesbar } = await browser.neueSeite();
    await oeffne('file://' + DATEI);
    // Alten Stand verwerfen, sonst startet die App im Zustand des letzten Laufs.
    await werte('localStorage.clear()');
    await oeffne('file://' + DATEI);

    console.log('1/8 Profil wählen');
    await schuss('jahrgang');
    await klick('Jahrgang 5');
    await schuss('startbildschirm');

    console.log('2/8 Datei einspielen');
    const feld = await werte(`document.querySelector('input[type=file][accept*="csv"]')`, false);
    await sende('DOM.setFileInputFiles', { files: [CSV], objectId: feld });
    await zeigt('Liste einlesen');
    await schuss('import-assistent');

    console.log('3/8 Import bestätigen');
    await klick('Liste einlesen');
    await schuss('board');

    console.log('4/8 Verteilung würfeln');
    await klick('Neu würfeln');
    await schuss('uebersicht');
    await klick('Ausführlich');
    await schuss('karten');
    await klick('Übersicht');
    // Rückgängig brachte einmal nur die alte Einteilung zurück und ließ die neue Einstellung stehen.
    await klick('Einstellungen');
    const gewicht = () => werte(`document.querySelector('[aria-label="Gewicht der Wünsche"] [aria-pressed=true]').textContent`);
    const gewichtVorher = await gewicht();
    await klick('^Absolut$');
    if (gewichtVorher === 'Absolut' || await gewicht() !== 'Absolut') throw new Error('Die Einstellung lässt sich nicht ändern');
    await klick('^undo$');
    if (await gewicht() !== gewichtVorher) throw new Error('Rückgängig lässt die geänderte Einstellung stehen');
    await klick('Einstellungen');

    console.log('5/8 Ein Kind ändern: Jede Angabe ist sofort gespeichert');
    const gespeichert = (text) => werte(`Object.values(localStorage).some(w => w.includes(${JSON.stringify(text)}))`);
    const schreibe = async (feld, text) => {
        await werte(`(f => { f.focus(); f.select(); })([...document.querySelectorAll('.feld')].find(f => f.textContent.trim().startsWith('${feld}')).querySelector('input'))`);
        await sende('Input.insertText', { text });
    };
    const oeffneKind = async () => {
        await werte(`document.querySelector('.zeile').click()`);
        await klick('Bearbeiten');
    };
    await oeffneKind();
    await schreibe('Bisherige Klasse', '4x-erste');
    if (await gespeichert('4x-erste')) throw new Error('Schon beim Tippen gespeichert, jeder Buchstabe wäre ein Schritt zum Zurücknehmen');
    await werte('document.activeElement.blur()');
    if (!await gespeichert('4x-erste')) throw new Error('Nach dem Verlassen des Feldes ist die Angabe nicht gespeichert');
    await schuss('kind');
    await schreibe('Bisherige Klasse', '4x-esc');
    for (const type of ['rawKeyDown', 'keyUp']) await sende('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await bis('Esc schließt das Fenster', () => werte(`!document.querySelector('.dialog')`));
    if (!await gespeichert('4x-esc')) throw new Error('Esc verwirft, was im Feld steht');
    await klick('Bearbeiten');
    // Safari meldet beim Schließen nur `pagehide` und lässt dann kein Feld mehr verlassen.
    await schreibe('Bisherige Klasse', '4x-halb');
    await werte(`window.dispatchEvent(new Event('pagehide'))`);
    if (!await gespeichert('4x-halb') || !await werte(`document.activeElement.matches('input')`)) throw new Error('Halb Getipptes ist erst gespeichert, wenn das Feld verlassen ist');
    await schreibe('Bisherige Klasse', '4x-letzte');
    await oeffne('about:blank#zu');
    await oeffne('file://' + DATEI);
    if (!await gespeichert('4x-letzte')) throw new Error('Was beim Schließen noch im Feld stand, ist verloren');
    await zeigt('Neu würfeln');
    await klick('Kind hinzufügen');
    await schuss('neues-kind');
    await klick('^Abbrechen$');

    console.log('6/8 Auswertung öffnen');
    await klick('Auswertung');
    await schuss('auswertung');

    // Der Schalter trägt nur sein Icon als Text; die Ligatur heißt dark_mode.
    console.log('7/8 Dunkles Schema');
    await klick('dark_mode');
    await schuss('auswertung-dunkel');
    await klick('Klassen$');
    await klick('Einstellungen');
    await schuss('board-dunkel');
    await klick('Einstellungen');
    await oeffneKind();
    await schuss('kind-dunkel');
    await klick('Fertig');
    await klick('light_mode');

    console.log('8/8 Jahrgang 7: Spalten zuordnen, drucken, Listen ausgeben');
    const sieben = await browser.neueSeite();
    await sieben.oeffne('file://' + DATEI);
    await sieben.klick('Jahrgang 7');
    const feld7 = await sieben.werte(`document.querySelector('input[type=file][accept*="csv"]')`, false);
    await sieben.sende('DOM.setFileInputFiles', { files: [CSV7], objectId: feld7 });
    await sieben.zeigt('Liste einlesen');
    const spalten = JSON.parse(await sieben.werte(`JSON.stringify([...document.querySelectorAll('.feld select')].map(s => s.selectedOptions[0].textContent).filter(t => t !== 'nicht vorhanden'))`));
    const doppelt = spalten.filter((s, i) => spalten.indexOf(s) !== i);
    if (doppelt.length > 0) throw new Error(`Zwei Felder zeigen dieselbe Spalte, eines davon bleibt ohne Wirkung: ${doppelt.join(', ')}`);
    await sieben.klick('Liste einlesen');
    // Eine Klasse, ein Blatt: Ohne die Anpassung in PrintView.svelte endete ein Blatt nach 26 Kindern.
    await sieben.zeigt('Neu würfeln');
    const { data } = await sieben.sende('Page.printToPDF', { landscape: true, paperWidth: 8.27, paperHeight: 11.69 });
    const blaetter = Buffer.from(data, 'base64').toString('latin1').match(/\/Type\s*\/Page\b/g).length;
    const groessen = JSON.parse(await sieben.werte(`JSON.stringify([...document.querySelectorAll('.druck-tabelle tbody')].map(t => t.rows.length))`));
    if (Math.max(...groessen) < 27) throw new Error(`Zu kleine Klassen, um den Druck zu prüfen: ${groessen.join('/')}`);
    if (blaetter !== groessen.length) throw new Error(`Gedruckt brauchen ${groessen.length} Klassen (${groessen.join('/')} Kinder) ${blaetter} Blätter`);
    await sieben.sende('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: AUSGABE });
    for (const [liste, name] of [
        ['Klassenlisten für Excel', 'klassenlisten_druckversion_07.xlsx'],
        ['Liste für LUSD und LANIS', 'Klassenliste_Export.csv']
    ]) {
        const datei = path.join(AUSGABE, name);
        fs.rmSync(datei, { force: true });
        await sieben.klick('more_vert');
        await sieben.klick(liste);
        await sieben.zeigt('Neue Klasse');
        const gewaehlt = JSON.parse(await sieben.werte(`JSON.stringify([...document.querySelectorAll('.dialog .haken')].map(k => k.checked))`));
        if (gewaehlt.length < 10 || gewaehlt.includes(false)) throw new Error(`${liste}: Anfangs sind nicht alle Spalten gewählt`);
        await sieben.klick('^Exportieren$');
        await bis(name, () => fs.existsSync(datei) && fs.statSync(datei).size > 1000);
    }
    // Aus der Auswertung heraus druckt dieselbe Stelle im Menü die Zahlen. Auf Papier war dort schon einmal nichts.
    await sieben.klick('Auswertung');
    await sieben.sende('Emulation.setEmulatedMedia', { media: 'print' });
    const papier = await sieben.werte('document.body.innerText');
    if (!papier.includes('Auswertung für Jahrgang 7') || !papier.includes('Hauptschule')) throw new Error('Gedruckt fehlt die Auswertung');
    for (const f of sieben.unbehandelt) unbehandelt.add(f);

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
    if (unlesbar.size > 0) {
        console.error('Zu blass zum Lesen: ' + [...unlesbar].join(' | '));
        fehlgeschlagen = true;
    } else {
        console.log('Jeder Text ist gut zu lesen.');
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
