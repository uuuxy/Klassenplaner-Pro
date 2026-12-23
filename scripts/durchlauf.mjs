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
 * Braucht Chrome (oder Chromium) auf dem Rechner; der Pfad lässt sich über die
 * Umgebungsvariable CHROME_PFAD setzen. Es wird nichts installiert und nichts
 * nach aussen gesendet — der Browser läuft ohne Fenster gegen die lokale Datei.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { sichereIconVerwendungen } from './icon-namen.mjs';

const WURZEL = path.resolve(import.meta.dirname, '..');
const AUSGABE = path.resolve(process.argv[2] ?? path.join(WURZEL, 'durchlauf'));
const DATEI = path.join(WURZEL, 'dist', 'Klassenplaner-Pro.html');
const CSV = path.join(AUSGABE, 'testdaten.csv');
const PORT = 9333;

const CHROME_KANDIDATEN = [
    process.env.CHROME_PFAD,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser'
].filter(Boolean);

if (!fs.existsSync(DATEI)) {
    console.error('dist/Klassenplaner-Pro.html fehlt — bitte zuerst "npm run build" ausführen.');
    process.exit(1);
}
const chrome = CHROME_KANDIDATEN.find(p => fs.existsSync(p));
if (!chrome) {
    console.error('Kein Chrome gefunden. Pfad über CHROME_PFAD setzen.');
    process.exit(1);
}

fs.mkdirSync(AUSGABE, { recursive: true });
const profil = path.join(AUSGABE, '.chrome-profil');

// Testdaten frisch erzeugen, damit der Durchlauf ohne Vorbereitung startet.
await new Promise((fertig, fehler) => {
    const p = spawn(process.execPath, [path.join(WURZEL, 'scripts/testdaten.mjs'), CSV], { stdio: 'inherit' });
    p.on('exit', c => (c === 0 ? fertig() : fehler(new Error('testdaten.mjs fehlgeschlagen'))));
});

const browser = spawn(chrome, [
    '--headless', '--disable-gpu', '--hide-scrollbars', '--window-size=1600,1100',
    `--remote-debugging-port=${PORT}`, `--user-data-dir=${profil}`, 'about:blank'
], { stdio: 'ignore' });

const warte = (ms) => new Promise(ok => setTimeout(ok, ms));

/** Wartet, bis das Debug-Protokoll des Browsers antwortet. */
async function verbinde() {
    for (let versuch = 0; versuch < 60; versuch++) {
        try {
            const liste = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
            const seite = liste.find(t => t.type === 'page');
            if (seite) return seite.webSocketDebuggerUrl;
        } catch { /* noch nicht bereit */ }
        await warte(250);
    }
    throw new Error('Browser antwortet nicht.');
}

let fehlgeschlagen = false;
try {
    const ws = new WebSocket(await verbinde());
    await new Promise(ok => (ws.onopen = ok));
    let id = 0;
    const offen = new Map();
    const insNetz = new Set();
    const unbehandelt = new Set();
    ws.onmessage = e => {
        const n = JSON.parse(e.data);
        if (n.id && offen.has(n.id)) { offen.get(n.id)(n); offen.delete(n.id); }
        const ziel = { 'Network.requestWillBeSent': n.params?.request?.url, 'Network.webSocketCreated': n.params?.url }[n.method];
        if (ziel && !/^(file|data|blob):/.test(ziel)) insNetz.add(ziel);
        if (n.method === 'Runtime.exceptionThrown') {
            const f = n.params.exceptionDetails;
            unbehandelt.add((f.exception?.description ?? f.text).split('\n')[0]);
        }
    };
    const sende = (methode, params = {}) => new Promise(ok => {
        const eigene = ++id;
        offen.set(eigene, ok);
        ws.send(JSON.stringify({ id: eigene, method: methode, params }));
    });
    const werte = async (ausdruck, alsWert = true) => {
        const r = await sende('Runtime.evaluate', { expression: ausdruck, awaitPromise: true, returnByValue: alsWert });
        if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description ?? 'Auswertung fehlgeschlagen');
        return alsWert ? r.result.result.value : r.result.result.objectId;
    };

    let nr = 0;
    const schuss = async (name) => {
        const b = await sende('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(AUSGABE, `${String(++nr).padStart(2, '0')}-${name}.png`), Buffer.from(b.result.data, 'base64'));
    };
    /** Klickt das sichtbare Element mit dem kürzesten passenden Text. */
    const klick = async (muster) => {
        const r = await werte(`(() => {
            const treffer = [...document.querySelectorAll('button')]
                .filter(e => e.offsetParent !== null && new RegExp(${JSON.stringify(muster)}).test(e.textContent));
            if (!treffer.length) return 'nicht gefunden: ' + ${JSON.stringify(muster)};
            treffer.sort((a, b) => a.textContent.length - b.textContent.length)[0].click();
            return 'ok';
        })()`);
        if (r !== 'ok') throw new Error(r);
        await warte(600);
    };

    await sende('Page.enable');
    await sende('Runtime.enable');
    await sende('DOM.enable');
    await sende('Network.enable');
    // Die App übernimmt beim ersten Start das Farbschema des Rechners. Ohne Festlegung
    // hinge der Ablauf davon ab, ob es gerade Abend ist.
    await sende('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
    await sende('Page.navigate', { url: 'file://' + DATEI });
    await warte(1500);
    // Alten Stand verwerfen, sonst startet die App im Zustand des letzten Laufs.
    await werte('localStorage.clear()');
    await sende('Page.reload');
    await warte(2000);

    console.log('1/6 Profil wählen');
    await klick('Jahrgang 5 Planer');
    await schuss('startbildschirm');

    console.log('2/6 Datei einspielen');
    const feld = await werte(`document.querySelector('input[type=file][accept*="csv"]')`, false);
    await sende('DOM.setFileInputFiles', { files: [CSV], objectId: feld });
    await warte(1500);
    await schuss('import-assistent');

    console.log('3/6 Import bestätigen');
    await klick('Import starten');
    await warte(2500);
    await schuss('board');

    console.log('4/6 Verteilung würfeln');
    await klick('Neu würfeln');
    await warte(4000);
    await schuss('uebersicht');
    await klick('Ausführlich');
    await schuss('karten');
    await klick('Übersicht');

    console.log('5/6 Auswertung öffnen');
    await klick('Analyse');
    await warte(1500);
    await schuss('auswertung');

    // Der Schalter trägt nur sein Icon als Text; die Ligatur heißt dark_mode.
    console.log('6/6 Dunkles Schema');
    await klick('dark_mode');
    await schuss('auswertung-dunkel');
    await klick('Board');
    await warte(800);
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
    ws.close();
} catch (e) {
    console.error('Durchlauf abgebrochen:', e.message);
    fehlgeschlagen = true;
} finally {
    browser.kill();
    // Chrome schreibt nach dem Signal noch in sein Profil; erst warten, dann räumen.
    await new Promise(ok => { browser.once('exit', ok); setTimeout(ok, 3000); });
    try {
        fs.rmSync(profil, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
        // Übrig gebliebenes Profil ist kein Grund, den Durchlauf als gescheitert zu melden.
    }
}

process.exit(fehlgeschlagen ? 1 : 0);
