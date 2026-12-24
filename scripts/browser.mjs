/**
 * Steuert ein Chrome ohne Fenster über sein Debug-Protokoll, für die beiden Durchläufe
 * (durchlauf.mjs und durchlauf-gemeinsam.mjs).
 *
 * Braucht Chrome (oder Chromium) auf dem Rechner; der Pfad lässt sich über die
 * Umgebungsvariable CHROME_PFAD setzen. Es wird nichts installiert.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const CHROME_KANDIDATEN = [
    process.env.CHROME_PFAD,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser'
].filter(Boolean);

export const warte = (ms) => new Promise(ok => setTimeout(ok, ms));

/** Wartet, bis `pruefe` etwas Wahres liefert, höchstens `frist` Millisekunden. */
export async function bis(was, pruefe, frist = 8000) {
    const ende = Date.now() + frist;
    for (;;) {
        const ergebnis = await pruefe();
        if (ergebnis) return ergebnis;
        if (Date.now() > ende) throw new Error(`Wartet vergeblich: ${was}`);
        await warte(50);
    }
}

/** Startet den Browser. Bildschirmfotos landen in `ausgabe`, nummeriert je Reihe. */
export async function starteBrowser(ausgabe, port) {
    const chrome = CHROME_KANDIDATEN.find(p => fs.existsSync(p));
    if (!chrome) throw new Error('Kein Chrome gefunden. Pfad über CHROME_PFAD setzen.');
    fs.mkdirSync(ausgabe, { recursive: true });
    const profil = path.join(ausgabe, '.chrome-profil');
    const browser = spawn(chrome, [
        '--headless', '--disable-gpu', '--hide-scrollbars', '--window-size=1600,1100',
        `--remote-debugging-port=${port}`, `--user-data-dir=${profil}`, 'about:blank'
    ], { stdio: 'ignore' });

    const haupt = await bis('Der Browser antwortet', async () => {
        try {
            return (await (await fetch(`http://127.0.0.1:${port}/json/version`)).json()).webSocketDebuggerUrl;
        } catch { return null; /* noch nicht bereit */ }
    }, 15000);
    const leitung = await verbinde(haupt);
    const nummern = new Map();

    return {
        /** Ein eigenes Fenster, nicht nur ein Reiter: Was verdeckt ist, bremst der Browser aus. */
        async neueSeite(reihe = '') {
            // Mit eigenen Cookies: So kann in jedem Fenster jemand anders angemeldet sein.
            const { browserContextId } = await leitung.sende('Target.createBrowserContext');
            const { targetId } = await leitung.sende('Target.createTarget', { url: 'about:blank', newWindow: true, browserContextId });
            const kanal = await verbinde(`ws://127.0.0.1:${port}/devtools/page/${targetId}`);
            await kanal.sende('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1013, deviceScaleFactor: 1, mobile: false });
            return seite(kanal, async (bild, name) => {
                const nr = (nummern.get(reihe) ?? 0) + 1;
                nummern.set(reihe, nr);
                fs.writeFileSync(path.join(ausgabe, `${reihe}${String(nr).padStart(2, '0')}-${name}.png`), Buffer.from(bild, 'base64'));
            });
        },
        async beende() {
            leitung.zu();
            browser.kill();
            // Chrome schreibt nach dem Signal noch in sein Profil; erst warten, dann räumen.
            await Promise.race([new Promise(ok => browser.once('exit', ok)), warte(3000)]);
            try {
                fs.rmSync(profil, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
            } catch {
                // Übrig gebliebenes Profil ist kein Grund, den Durchlauf als gescheitert zu melden.
            }
        }
    };
}

async function verbinde(adresse) {
    const ws = new WebSocket(adresse);
    await new Promise((ok, fehler) => { ws.onopen = ok; ws.onerror = fehler; });
    let id = 0;
    const offen = new Map();
    const horcher = new Map();
    ws.onmessage = e => {
        const n = JSON.parse(e.data);
        if (n.id) {
            const { ok, fehler, methode } = offen.get(n.id);
            offen.delete(n.id);
            if (n.error) fehler(new Error(`${methode}: ${n.error.message}`));
            else ok(n.result);
        } else horcher.get(n.method)?.forEach(tu => tu(n.params));
    };
    return {
        sende: (methode, params = {}) => new Promise((ok, fehler) => {
            offen.set(++id, { ok, fehler, methode });
            ws.send(JSON.stringify({ id, method: methode, params }));
        }),
        bei: (methode, tu) => horcher.set(methode, [...(horcher.get(methode) ?? []), tu]),
        zu: () => ws.close()
    };
}

async function seite({ sende, bei, zu }, speichere) {
    /** Unbehandelte Fehler und alles, was die Seite aus dem Netz holt. */
    const unbehandelt = new Set();
    const insNetz = new Set();
    bei('Runtime.exceptionThrown', ({ exceptionDetails: f }) => unbehandelt.add((f.exception?.description ?? f.text).split('\n')[0]));
    const merke = (ziel) => { if (!/^(file|data|blob|about):/.test(ziel)) insNetz.add(ziel); };
    bei('Network.requestWillBeSent', p => merke(p.request.url));
    bei('Network.webSocketCreated', p => merke(p.url));
    for (const bereich of ['Page', 'Runtime', 'DOM', 'Network']) await sende(`${bereich}.enable`);
    // Die App übernimmt beim ersten Start das Farbschema des Rechners. Ohne Festlegung
    // hinge der Ablauf davon ab, ob es gerade Abend ist.
    await sende('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
    // Jedes Fenster hält sich für das vorderste, sonst stünden in den anderen die Uhren fast still.
    await sende('Emulation.setFocusEmulationEnabled', { enabled: true });

    const werte = async (ausdruck, alsWert = true) => {
        const r = await sende('Runtime.evaluate', { expression: ausdruck, awaitPromise: true, returnByValue: alsWert });
        if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? 'Auswertung fehlgeschlagen');
        return alsWert ? r.result.value : r.result.objectId;
    };
    /** Fertig gerechnet und fertig eingeblendet. Feste Pausen wären mal zu kurz und meistens zu lang. */
    const ruhe = () => bis('Die Seite kommt zur Ruhe', () => werte(`(async () => {
        await document.fonts.ready;
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        const laeuft = a => a.playState === 'running' && a.effect.getComputedTiming().activeDuration < 1000;
        return !document.querySelector('.animate-spin') && !document.getAnimations().some(laeuft);
    })()`), 20000);
    return {
        sende, bei, zu, werte, ruhe, unbehandelt, insNetz,
        async oeffne(url) {
            await sende('Page.navigate', { url });
            await bis('Die Seite ist geladen', () => werte('document.readyState === "complete" && location.href !== "about:blank"'));
        },
        async schuss(name) {
            await ruhe();
            await speichere((await sende('Page.captureScreenshot', { format: 'png' })).data, name);
        },
        /** Wartet, bis der Text irgendwo zu sehen ist. */
        zeigt: (muster) => bis(`„${muster}“ ist zu sehen`, () => werte(`new RegExp(${JSON.stringify(muster)}).test(document.body.innerText)`)),
        /** Klickt das sichtbare Element mit dem kürzesten passenden Text, sobald es da ist. */
        async klick(muster) {
            await bis(`Knopf „${muster}“`, () => werte(`(() => {
                const treffer = [...document.querySelectorAll('button, a')]
                    .filter(e => e.offsetParent !== null && !e.disabled && new RegExp(${JSON.stringify(muster)}).test(e.textContent));
                treffer.sort((a, b) => a.textContent.length - b.textContent.length)[0]?.click();
                return treffer.length > 0;
            })()`));
            await ruhe();
        }
    };
}
