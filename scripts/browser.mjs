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

/**
 * Läuft in der Seite und nennt jeden Text, der sich zu wenig von seinem Grund abhebt: unter 4,5 zu 1,
 * bei großer Schrift und Zeichen unter 3 zu 1 (WCAG AA). Abgeblendetes zählt nicht, etwa was die Suche
 * ausblendet oder gerade nicht zu bedienen ist.
 */
const UNLESBARES = `(() => {
    const stift = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
    const bekannt = new Map();
    // Der Browser rechnet jede Schreibweise um, auch color-mix.
    const farbe = f => {
        if (!bekannt.has(f)) {
            stift.clearRect(0, 0, 1, 1);
            stift.fillStyle = f;
            stift.fillRect(0, 0, 1, 1);
            const [r, g, b, a] = stift.getImageData(0, 0, 1, 1).data;
            bekannt.set(f, [r, g, b, a / 255]);
        }
        return bekannt.get(f);
    };
    const ueber = ([r, g, b, a], grund) => [r, g, b].map((x, i) => x * a + grund[i] * (1 - a));
    const dahinter = e => {
        if (!e) return [255, 255, 255];
        const f = farbe(getComputedStyle(e).backgroundColor);
        return f[3] === 1 ? f.slice(0, 3) : ueber(f, dahinter(e.parentElement));
    };
    const hell = rgb => rgb.map(x => x / 255).map(x => x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)
        .reduce((summe, x, i) => summe + x * [0.2126, 0.7152, 0.0722][i], 0);
    const abgeblendet = e => !!e && (getComputedStyle(e).opacity < 1 || abgeblendet(e.parentElement));
    const funde = new Set();
    const texte = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (texte.nextNode()) {
        const e = texte.currentNode.parentElement, text = texte.currentNode.data.trim();
        if (!text || !e.checkVisibility({ visibilityProperty: true }) || e.closest(':disabled, [aria-disabled=true], option') || abgeblendet(e)) continue;
        const { color, fontSize } = getComputedStyle(e);
        const grund = dahinter(e);
        const [a, b] = [hell(grund), hell(ueber(farbe(color), grund))];
        const kontrast = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        const noetig = parseFloat(fontSize) >= 24 || e.matches('.material-symbols-rounded') ? 3 : 4.5;
        if (kontrast < noetig) funde.add(text.slice(0, 40) + ' (' + kontrast.toFixed(1) + ')');
    }
    return JSON.stringify([...funde]);
})()`;

/**
 * Läuft in der Seite und nennt, was missverständlich ankommt: ein Symbol, das als Wort dasteht, weil es in
 * der Schrift fehlt; eines, das ein Vorleseprogramm mit seinem englischen Namen vorläse („print Drucken“);
 * ein Bedienteil, das gar keinen Namen hat.
 */
const MISSVERSTAENDLICHES = `(() => {
    const symbole = [...document.querySelectorAll('.material-symbols-rounded')];
    const breite = e => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect().width; };
    const stumm = '[aria-hidden=true]';
    const text = e => [...e.childNodes].map(k => k.nodeType === 3 ? k.data : k.nodeType !== 1 || k.matches(stumm) ? ''
        : k.matches('[role=img]') ? k.ariaLabel ?? k.title : text(k)).join('').trim();
    const name = e => e.ariaLabel || text(e) || e.title || e.placeholder || [...e.labels ?? []].map(text).join('');
    return JSON.stringify([
        ...symbole.filter(e => breite(e) > 1.5 * parseFloat(getComputedStyle(e).fontSize)).map(e => 'als Wort statt als Symbol: ' + e.textContent),
        ...symbole.filter(e => !e.closest(stumm + ', [role=img]')).map(e => 'wird vorgelesen: ' + e.textContent),
        ...[...document.querySelectorAll('button, a, input, select')].filter(e => e.checkVisibility() && !name(e)).map(e => 'ohne Namen: ' + e.outerHTML.slice(0, 80))
    ]);
})()`;

const TASTEN = { Tab: 9, Enter: 13, Escape: 27, ' ': 32, End: 35, Home: 36, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40 };

async function seite({ sende, bei, zu }, speichere) {
    /** Unbehandelte Fehler, alles, was die Seite aus dem Netz holt, und was auf den Bildern kaum zu lesen oder missverständlich ist. */
    const unbehandelt = new Set();
    const insNetz = new Set();
    const unlesbar = new Set();
    bei('Runtime.exceptionThrown', ({ exceptionDetails: f }) => unbehandelt.add((f.exception?.description ?? f.text).split('\n')[0]));
    // Auch Svelte meldet sich dort, etwa wenn ein geschlossenes Fenster noch einmal nachrechnen soll.
    bei('Runtime.consoleAPICalled', ({ type, args }) => {
        if (type === 'warning' || type === 'error') unbehandelt.add(`Konsole: ${args.map(a => a.value ?? a.description).join(' ').split('\n')[0]}`);
    });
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
    /** Zum Abwarten: Lädt die Seite gerade neu, ist es eben noch nicht so weit. */
    const schon = (ausdruck) => werte(ausdruck).catch(e => {
        if (!/navigated or closed|Cannot find context/.test(e.message)) throw e;
    });
    /** Fertig gerechnet und fertig eingeblendet. Feste Pausen wären mal zu kurz und meistens zu lang. */
    const ruhe = () => bis('Die Seite kommt zur Ruhe', () => schon(`(async () => {
        await document.fonts.ready;
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        const laeuft = a => a.playState === 'running' && a.effect.getComputedTiming().activeDuration < 1000;
        return !document.querySelector('.animate-spin') && !document.getAnimations().some(laeuft);
    })()`), 20000);
    return {
        sende, bei, zu, werte, ruhe, unbehandelt, insNetz, unlesbar,
        async oeffne(url) {
            await sende('Page.navigate', { url });
            await bis('Die Seite ist geladen', () => werte('document.readyState === "complete" && location.href !== "about:blank"'));
        },
        async schuss(name) {
            await ruhe();
            await speichere((await sende('Page.captureScreenshot', { format: 'png' })).data, name);
            for (const fund of JSON.parse(await werte(UNLESBARES))) unlesbar.add(`${name}: ${fund}`);
            for (const fund of JSON.parse(await werte(MISSVERSTAENDLICHES))) unlesbar.add(`${name}: ${fund}`);
        },
        /** Drückt eine Taste, wie eine Hand es täte: Der Browser tut dabei selbst, was er sonst auch täte. */
        async taste(key) {
            const angaben = { key, code: key, windowsVirtualKeyCode: TASTEN[key] ?? key.toUpperCase().charCodeAt(0) };
            await sende('Input.dispatchKeyEvent', { type: 'keyDown', ...angaben, ...(key === 'Enter' && { text: '\r' }) });
            await sende('Input.dispatchKeyEvent', { type: 'keyUp', ...angaben });
            await ruhe();
        },
        /** Klickt mit der Maus auf die Mitte eines Elements, anders als `klick`, das den Klick nur meldet. */
        async mausklick(auswahl) {
            const [x, y] = JSON.parse(await werte(`(r => JSON.stringify([r.x + r.width / 2, r.y + r.height / 2]))(document.querySelector(${JSON.stringify(auswahl)}).getBoundingClientRect())`));
            for (const type of ['mousePressed', 'mouseReleased']) await sende('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
            await ruhe();
        },
        /** Wartet, bis der Text irgendwo zu sehen ist. */
        zeigt: (muster) => bis(`„${muster}“ ist zu sehen`, () => schon(`new RegExp(${JSON.stringify(muster)}).test(document.body.innerText)`)),
        /** Klickt das sichtbare Element mit dem kürzesten passenden Text, sobald es da ist. */
        async klick(muster) {
            await bis(`Knopf „${muster}“`, () => werte(`(() => {
                const treffer = [...document.querySelectorAll('button, a')]
                    .filter(e => e.offsetParent !== null && !e.disabled && e.ariaDisabled !== 'true' && new RegExp(${JSON.stringify(muster)}).test(e.textContent));
                treffer.sort((a, b) => a.textContent.length - b.textContent.length)[0]?.click();
                return treffer.length > 0;
            })()`));
            await ruhe();
        }
    };
}
