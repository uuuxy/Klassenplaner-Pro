/**
 * Fährt die gebaute App einmal komplett durch und macht dabei Screenshots.
 *
 * Prüft das, was Tests nicht abdecken: dass die Einzeldatei im Browser wirklich
 * startet, dass der Import-Assistent eine echte Datei annimmt, dass die Verteilung
 * läuft und dass alle Icons als Symbol und nicht als Klartext ankommen. Genau der
 * letzte Fall ist schon zweimal aufgetreten und in keinem Unit-Test sichtbar.
 * Ebenso unbemerkt war beim Ausgeben der Klassenlisten lange keine Spalte gewählt.
 * Jede Eingabe ist sofort gespeichert, auch die letzte vor dem Schliessen. Jeder Text
 * hebt sich genug von seinem Grund ab, hell wie dunkel, und was ein Vorleseprogramm vorläse,
 * ergibt Sinn. Das Menü lässt sich mit Maus und Tastatur bedienen, wie Material es vorgibt.
 * An einem abgeschlossenen Plan lässt sich nichts ändern, auch nicht nach dem Neuladen.
 * Listen kommen auch aus altem Excel an: Vom Excel-Paket fehlt in der fertigen Datei ein Teil.
 * Auf dem Tablet rollt Wischen die Liste, und wer hält und zieht, setzt ein Kind um.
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
import XLSX from 'xlsx-js-style';
import { bis, starteBrowser, warte } from './browser.mjs';
import { sichereIconVerwendungen } from './icon-namen.mjs';

const WURZEL = path.resolve(import.meta.dirname, '..');
const AUSGABE = path.resolve(process.argv[2] ?? path.join(WURZEL, 'durchlauf'));
const DATEI = path.join(WURZEL, 'dist', 'Klassenplaner-Pro.html');
const CSV = path.join(AUSGABE, 'testdaten.csv');
const CSV7 = path.join(AUSGABE, 'testdaten-j7.csv');
const XLS7 = path.join(AUSGABE, 'testdaten-j7.xls');
const EXCEL95 = path.join(AUSGABE, 'excel95.xls');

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
const liste7 = fs.readFileSync(CSV7, 'utf8').replace(/^\uFEFF/, '');
XLSX.writeFile(XLSX.read(liste7, { type: 'string', raw: true }), XLS7);

/** Wie Excel 95 sie in Mitteleuropa schrieb: ein Byte je Zeichen, und erst die Codepage 1250 macht aus 0xE8 ein č. */
function excel95() {
    const mappe = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(mappe, XLSX.utils.aoa_to_sheet([['Nachname', 'Vorname', 'Schulform'], ['Kova~', 'Mia', 'R']]), 'Liste');
    // Das Paket schreibt nur Codepage 1252 und jenseits von ASCII gar nichts, beides kommt deshalb danach hinein.
    const datei = Buffer.from(XLSX.write(mappe, { bookType: 'biff5', type: 'buffer' }));
    const ersetze = (statt, neu) => Buffer.from(neu).copy(datei, datei.indexOf(Buffer.from(statt)));
    ersetze([0x42, 0, 2, 0, 0xe4, 4], [0x42, 0, 2, 0, 0xe2, 4]);
    ersetze('Kova~', [...Buffer.from('Kova'), 0xe8]);
    return datei;
}
fs.writeFileSync(EXCEL95, excel95());

const browser = await starteBrowser(AUSGABE, 9333);
let fehlgeschlagen = false;
try {
    const { sende, oeffne, werte, klick, mausklick, taste, zeigt, schuss, insNetz, unbehandelt, unlesbar } = await browser.neueSeite();
    await oeffne('file://' + DATEI);
    // Alten Stand verwerfen, sonst startet die App im Zustand des letzten Laufs.
    await werte('localStorage.clear()');
    await oeffne('file://' + DATEI);

    console.log('1/11 Profil wählen');
    await schuss('jahrgang');
    await klick('Jahrgang 5');
    await schuss('startbildschirm');

    console.log('2/11 Datei einspielen');
    const feld = await werte(`document.querySelector('input[type=file][accept*="csv"]')`, false);
    await sende('DOM.setFileInputFiles', { files: [CSV], objectId: feld });
    await zeigt('Liste einlesen');
    await schuss('import-assistent');

    console.log('3/11 Import bestätigen');
    await klick('Liste einlesen');
    await schuss('board');

    console.log('4/11 Verteilung würfeln');
    await klick('Neu würfeln');
    await schuss('uebersicht');
    await klick('Ausführlich');
    await schuss('karten');
    if (!await werte(`!!document.querySelector('[role=article] [role=img][aria-label="Wunsch erfüllt"]')`)) throw new Error('Ob ein Wunsch erfüllt ist, zeigt nur das Symbol, vorgelesen wird es nicht');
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

    console.log('5/11 Ein Kind ändern: Jede Angabe ist sofort gespeichert');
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
    await taste('Escape');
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

    console.log('6/11 Menü mit Maus und Tastatur');
    const MENUE = '[aria-label="Menü"]';
    const fokusAuf = async (erwartet, nach) => {
        const ist = await werte(`(e => e.matches('[role=menuitem]') ? e.lastElementChild.textContent : e.ariaLabel)(document.activeElement)`);
        if (!ist?.startsWith(erwartet)) throw new Error(`${nach}: Der Fokus steht auf „${ist}“ statt auf „${erwartet}“`);
    };
    await mausklick(MENUE);
    await fokusAuf('Schülerliste laden', 'Menü geöffnet');
    if (await werte(`document.activeElement.matches(':focus-visible')`)) throw new Error('Mit der Maus geöffnet zeigt das Menü den Rahmen für die Tastatur');
    await schuss('menue');
    await taste('Escape');
    await fokusAuf('Menü', 'Esc');
    await taste('ArrowUp');
    await fokusAuf('Plan löschen', 'Pfeil nach oben auf dem Knopf');
    await taste('ArrowDown');
    await fokusAuf('Schülerliste laden', 'Pfeil nach unten auf dem letzten Eintrag');
    await taste('a');
    await fokusAuf('Alle Fixierungen aufheben', 'Anfangsbuchstabe');
    // Nichts ist fixiert. Der Eintrag bleibt trotzdem stehen und lässt sich ansteuern, er tut nur nichts.
    await taste('Enter');
    await fokusAuf('Alle Fixierungen aufheben', 'Eingabetaste auf einem abgeblendeten Eintrag');
    await taste('l');
    await taste('Enter');
    await zeigt('Neue Klasse');
    await taste('Escape');
    await fokusAuf('Menü', 'Fenster geschlossen, das aus dem Menü kam');
    // In einem niedrigen Fenster ragte das Menü einmal unten hinaus. Gemessen wird vor dem Sprung ans Ende, denn
    // der rollte notfalls die ganze Seite.
    const fenster = (width, height) => sende('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await fenster(700, 360);
    await taste('ArrowDown');
    const ueber = await werte(`document.querySelector('.menue').getBoundingClientRect().bottom - innerHeight`);
    if (ueber > 0) throw new Error(`In einem niedrigen Fenster ragt das Menü ${ueber} Pixel unten hinaus`);
    await taste('End');
    await fokusAuf('Plan löschen', 'Ende');
    const menueOffen = () => werte(`!!document.querySelector('[role=menu]')`);
    await taste('Tab');
    if (await menueOffen()) throw new Error('Tab lässt das Menü offen');
    await werte(`document.querySelector('${MENUE}').focus()`);
    await taste('ArrowUp');
    await fokusAuf('Plan löschen', 'Pfeil nach oben in einem niedrigen Fenster');
    if (await werte(`document.activeElement.getBoundingClientRect().bottom > innerHeight || scrollY > 0`)) throw new Error('In einem niedrigen Fenster ist der letzte Eintrag nicht zu sehen');
    await taste('Escape');
    await fenster(1600, 1013);
    // Wer auf den Vermerk darunter klickt, wählt nichts. Die Tasten gelten danach weiter dem Menü.
    for (const [pfeil, eintrag] of [['ArrowUp', 'Plan löschen'], ['ArrowDown', 'Schülerliste laden']]) {
        await mausklick(MENUE);
        await mausklick('.menue p');
        if (!await menueOffen()) throw new Error('Ein Klick auf den Vermerk schließt das Menü');
        await taste(pfeil);
        await fokusAuf(eintrag, `Klick auf den Vermerk, dann ${pfeil}`);
        await mausklick('.menue p');
        await taste('Escape');
        if (await menueOffen()) throw new Error('Nach einem Klick auf den Vermerk schließt Esc das Menü nicht mehr');
    }

    console.log('7/11 Plan abschließen und wieder öffnen');
    // Ein fixiertes Kind, damit es im offenen Plan auch etwas aufzuheben gäbe.
    await werte(`document.querySelector('.zeile').click()`);
    await klick('Fixieren$');
    await mausklick(MENUE);
    await klick('Plan abschließen');
    await zeigt('Plan abgeschlossen');
    // Nach dem Neuladen erst recht: Sonst wäre der Schutz weg, sobald jemand den Rechner neu startet.
    await oeffne('file://' + DATEI);
    await zeigt('Plan abgeschlossen');
    const aenderbar = () => werte(`[...document.querySelectorAll('main button, main input, main [draggable=true]')]
        .filter(e => !e.disabled && /casino|person_add|tune|lock|Fixier|Plätze in|umbenennen/.test(e.textContent + e.title + e.ariaLabel) || e.draggable).length`);
    if (await aenderbar() > 0) throw new Error('Am abgeschlossenen Plan lässt sich noch etwas ändern');
    await werte(`document.querySelector('.zeile').click()`);
    await schuss('abgeschlossen');
    if (await werte(`/Bearbeiten|Wohin verschieben/.test(document.querySelector('aside').innerText)`)) throw new Error('Ein Kind im abgeschlossenen Plan lässt sich noch bearbeiten');
    const vorher7 = await werte('localStorage.klassenplaner_state');
    await mausklick(MENUE);
    await schuss('menue-abgeschlossen');
    for (const eintrag of ['Schülerliste laden', 'Plan aus Datei öffnen', 'Alle Fixierungen aufheben', 'Plan löschen']) {
        if (!await werte(`[...document.querySelectorAll('[role=menuitem]')].find(e => e.textContent.includes('${eintrag}')).ariaDisabled`)) throw new Error(`„${eintrag}“ ist nicht abgeblendet`);
    }
    await taste('Escape');
    if (await werte('localStorage.klassenplaner_state') !== vorher7) throw new Error('Der abgeschlossene Plan hat sich geändert');
    await klick('^Wieder öffnen$');
    await zeigt('Neu würfeln');
    if (await aenderbar() === 0) throw new Error('Nach dem Öffnen lässt sich nichts ändern');
    await klick('Lösen$');
    await werte(`document.querySelector('.zeile[aria-pressed=true]').click()`);

    console.log('8/11 Auswertung öffnen, mit den Pfeiltasten');
    await werte(`document.querySelector('[aria-label="Seite"] button').focus()`);
    await taste('ArrowRight');
    await taste('Enter');
    if (await werte(`document.querySelector('[aria-label="Seite"] [aria-pressed=true]').lastChild.data.trim()`) !== 'Auswertung') throw new Error('Mit Pfeil und Eingabetaste kommt man nicht zur Auswertung');
    await schuss('auswertung');

    // Der Schalter trägt nur sein Icon als Text; die Ligatur heißt dark_mode.
    console.log('9/11 Dunkles Schema');
    await klick('dark_mode');
    await schuss('auswertung-dunkel');
    await mausklick(MENUE);
    await schuss('menue-dunkel');
    await taste('Escape');
    await klick('Klassen$');
    await klick('Einstellungen');
    await schuss('board-dunkel');
    await klick('Einstellungen');
    await oeffneKind();
    await schuss('kind-dunkel');
    await klick('Fertig');
    await klick('light_mode');

    console.log('10/11 Jahrgang 7: Excel lesen, Spalten zuordnen, drucken, Listen ausgeben');
    const sieben = await browser.neueSeite();
    await sieben.oeffne('file://' + DATEI);
    await sieben.klick('Jahrgang 7');
    const waehle7 = async (datei) => {
        const feld7 = await sieben.werte(`document.querySelector('input[type=file][accept*="csv"]')`, false);
        await sieben.sende('DOM.setFileInputFiles', { files: [datei], objectId: feld7 });
        await sieben.zeigt('Liste einlesen');
    };
    await waehle7(EXCEL95);
    await sieben.zeigt('Kovač');
    await sieben.klick('^Abbrechen$');
    await waehle7(XLS7);
    const spalten = JSON.parse(await sieben.werte(`JSON.stringify([...document.querySelectorAll('.feld select')].map(s => s.selectedOptions[0].textContent).filter(t => t !== 'nicht vorhanden'))`));
    const doppelt = spalten.filter((s, i) => spalten.indexOf(s) !== i);
    if (doppelt.length > 0) throw new Error(`Zwei Felder zeigen dieselbe Spalte, eines davon bleibt ohne Wirkung: ${doppelt.join(', ')}`);
    await sieben.klick('Liste einlesen');
    await sieben.zeigt(liste7.match(/^[^;\n]*[ćčđğışĐŞ][^;\n]*/m)[0]);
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

    console.log('11/11 Auf dem Tablet, mit dem Finger');
    // Das Ziehen übernimmt dort eine Bibliothek. Lange kam kein Kind an, und jedes Wischen griff eines, statt zu rollen.
    const tablet = await browser.neueSeite('tablet-');
    await tablet.sende('Emulation.setDeviceMetricsOverride', { width: 1180, height: 700, deviceScaleFactor: 1, mobile: true });
    await tablet.sende('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await tablet.oeffne('file://' + DATEI);
    await tablet.klick('Jahrgang 5');
    await tablet.sende('DOM.setFileInputFiles', {
        files: [CSV], objectId: await tablet.werte(`document.querySelector('input[type=file][accept*="csv"]')`, false)
    });
    await tablet.klick('Liste einlesen');
    await tablet.zeigt('Neu würfeln');
    await tablet.schuss('uebersicht');
    const finger = (type, ...wo) => tablet.sende('Input.dispatchTouchEvent', { type, touchPoints: wo.map(([x, y]) => ({ x, y })) });
    const klasseVon = id => tablet.werte(`document.getElementById('${id}').closest('[role=region]').ariaLabel`);
    /** Ein Kind im unteren Teil des Bildes und ein Punkt in einer anderen Klasse, der gerade zu sehen ist. */
    const griff = async () => JSON.parse(await tablet.werte(`JSON.stringify((() => {
        const mitte = e => {
            const r = e.getBoundingClientRect(), x = [Math.max(r.left, 0), Math.min(r.right, innerWidth)], y = [Math.max(r.top, 0), Math.min(r.bottom, innerHeight)];
            return [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2];
        };
        const liegtOben = e => e.contains(document.elementFromPoint(...mitte(e)));
        const zeile = [...document.querySelectorAll('.zeile')].find(z => liegtOben(z) && mitte(z)[1] > innerHeight * 0.6);
        const ziel = [...document.querySelectorAll('[role=region][aria-label^=Klasse]')].find(k => !k.contains(zeile) && liegtOben(k));
        return { id: zeile.id, von: mitte(zeile), nach: mitte(ziel), ziel: ziel.ariaLabel };
    })())`));

    const wisch = await griff();
    const hoehe = () => tablet.werte(`document.getElementById('${wisch.id}').getBoundingClientRect().y`);
    const [vorher, sass] = [await hoehe(), await klasseVon(wisch.id)];
    await finger('touchStart', wisch.von);
    for (let i = 1; i <= 12; i++) {
        await finger('touchMove', [wisch.von[0], wisch.von[1] - 20 * i]);
        await warte(16);
    }
    await finger('touchEnd');
    await bis('Wischen rollt die Liste', async () => await hoehe() < vorher - 50);
    if (await klasseVon(wisch.id) !== sass) throw new Error('Wischen über die Liste verschiebt ein Kind');

    await tablet.werte('scrollTo(0, 0)');
    const zug = await griff();
    await finger('touchStart', zug.von);
    await warte(650); // länger als `holdToDrag` in grundlagen.ts
    for (let i = 1; i <= 8; i++) {
        await finger('touchMove', [0, 1].map(k => zug.von[k] + (zug.nach[k] - zug.von[k]) * i / 8));
        await warte(50);
    }
    await warte(400); // Die Bibliothek sieht nur alle 150 Millisekunden nach, was unter dem Finger liegt.
    await finger('touchEnd');
    await bis('Halten und ziehen setzt das Kind um', async () => await klasseVon(zug.id) === zug.ziel);
    for (const fund of tablet.unbehandelt) unbehandelt.add(fund);
    for (const fund of tablet.unlesbar) unlesbar.add(fund);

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
        console.error('Zu blass zum Lesen oder missverständlich: ' + [...unlesbar].join(' | '));
        fehlgeschlagen = true;
    } else {
        console.log('Jeder Text ist gut zu lesen, und jedes Bedienteil hat einen Namen.');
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
