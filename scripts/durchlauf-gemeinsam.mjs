/**
 * Fährt die Serverfassung mit mehreren Fenstern durch, als säßen verschiedene Personen davor.
 *
 * Startet den echten Server im Probebetrieb mit eigenem, leerem Datenordner und prüft, was erst im
 * Zusammenspiel zu sehen ist: Alle Fenster zeigen dasselbe, ein gezogenes Kind gehört einer Person,
 * vor dem Würfeln wird gefragt, Rückgängig nimmt nur Eigenes zurück, nach einem Absturz des
 * Servers geht es ohne Verlust weiter, auch zu zehnt, und wer sich abmeldet, lässt nichts
 * Ungespeichertes zurück.
 * Dazu Bildschirmfotos, hell und dunkel, auf denen jeder Text gut zu lesen sein muss.
 *
 *   npm run build:server && npm run durchlauf:gemeinsam [-- ausgabeordner]
 *   docker build -t klassenplaner . && IMAGE=klassenplaner npm run durchlauf:gemeinsam
 *
 * Braucht Go und Chrome, siehe browser.mjs. Alle Personen und Kinder sind erfunden.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { bis, starteBrowser, warte } from './browser.mjs';

const WURZEL = path.resolve(import.meta.dirname, '..');
const AUSGABE = path.resolve(process.argv[2] ?? path.join(WURZEL, 'durchlauf', 'gemeinsam'));
const PROGRAMM = path.join(AUSGABE, process.platform === 'win32' ? 'server.exe' : 'server');

fs.mkdirSync(AUSGABE, { recursive: true });
// Bilder eines früheren, vielleicht abgebrochenen Laufs sähen aus, als gehörten sie zu diesem.
for (const name of fs.readdirSync(AUSGABE)) if (/^[abc]\d\d-.*\.png$/.test(name)) fs.rmSync(path.join(AUSGABE, name));
// Mit IMAGE steht statt des Programms von hier ein Docker-Image auf dem Prüfstand.
const IMAGE = process.env.IMAGE;
if (!IMAGE) execFileSync('go', ['build', '-o', PROGRAMM, '.'], { cwd: path.join(WURZEL, 'server'), stdio: 'inherit' });

function pruefe(was, stimmt) {
    if (!stimmt) throw new Error(`Stimmt nicht: ${was}`);
}

/** Was ein Fenster gerade zeigt: je Klasse die Kinder mit allen Merkmalen. */
const brett = (f) => f.werte(`JSON.stringify([...document.querySelectorAll('[role=region][aria-label^="Klasse"]')]
    .map(k => [k.ariaLabel, [...k.querySelectorAll('.zeile')].map(z => z.id + ' ' + z.ariaLabel + (z.textContent.includes('lock') ? ' fixiert' : ''))]))`);
const gleich = (was, ...alle) => bis(`${was}: alle Fenster zeigen dasselbe`, async () => {
    const [erstes, ...andere] = await Promise.all(alle.map(brett));
    return erstes.length > 50 && andere.every(b => b === erstes) && erstes;
});

/** Die Klasse eines Kindes, wie sie dort steht. */
const klasseVon = (f, id) => f.werte(`document.getElementById('student-card-${id}')?.closest('[role=region]')?.ariaLabel.slice(7)`);
const zeichenAn = (f, id) => f.werte(`document.querySelector('#student-card-${id} .marke')?.textContent.trim() ?? ''`);
const mitte = (f, auswahl) => f.werte(`(() => {
    const r = document.querySelector(${JSON.stringify(auswahl)}).getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + Math.min(r.height / 2, 200) };
})()`);

/** Zieht ein Kind mit der Maus wie von Hand; `unterwegs` läuft, solange es in der Luft hängt. */
async function ziehe(f, id, klasse, unterwegs = async () => {}) {
    const von = await mitte(f, `#student-card-${id}`), nach = await mitte(f, `[aria-label="Klasse ${klasse}"]`);
    let daten;
    f.bei('Input.dragIntercepted', p => (daten = p.data));
    await f.sende('Input.setInterceptDrags', { enabled: true });
    const maus = (type, { x, y }, mehr) => f.sende('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1, ...mehr });
    await maus('mouseMoved', von, { button: 'none' });
    await maus('mousePressed', von);
    for (const weit of [4, 12, 24]) await maus('mouseMoved', { x: von.x + weit, y: von.y }, { buttons: 1 });
    const greift = await bis('Ziehen', () => daten, 700).catch(() => null);
    if (greift) {
        for (const type of ['dragEnter', 'dragOver']) await f.sende('Input.dispatchDragEvent', { type, ...nach, data: daten });
        await unterwegs();
        await f.sende('Input.dispatchDragEvent', { type: 'drop', ...nach, data: daten });
    }
    await maus('mouseReleased', greift ? nach : von);
    await f.sende('Input.setInterceptDrags', { enabled: false });
    return !!greift;
}

/** Ein Server mit eigenem Anschluss und Ordner, dazu die Fenster, die an ihm hängen. */
class Buehne {
    fenster = [];

    constructor(reihe, port) {
        this.reihe = reihe;
        this.port = port;
        this.hier = `http://localhost:${port}`;
        this.daten = path.join(AUSGABE, `probedaten-${reihe}`);
        fs.rmSync(this.daten, { recursive: true, force: true });
    }

    async starte() {
        if (IMAGE) {
            // Unter dem eigenen Konto, weil der Datenordner hier keiner aus dem Image ist. Sonst so
            // eingesperrt wie in docker-compose.yml.
            fs.mkdirSync(this.daten, { recursive: true });
            this.server = spawn('docker', ['run', '--rm', '--read-only', '--cap-drop=ALL', '--security-opt=no-new-privileges:true',
                `--user=${process.getuid()}:${process.getgid()}`, `--volume=${this.daten}:/daten`, '--env=HOST=0.0.0.0', '--env=TAGESSTAENDE=14',
                `--publish=127.0.0.1:${this.port}:8095`, IMAGE, '-probe'], { stdio: 'ignore' });
        } else {
            this.server = spawn(PROGRAMM, ['-probe'], { env: { ...process.env, PORT: this.port, DATEN: this.daten, TAGESSTAENDE: '14' }, stdio: 'ignore' });
        }
        await bis('Der Server antwortet', () => fetch(this.hier + '/healthz', { signal: AbortSignal.timeout(1000) }).then(a => a.ok, () => false));
    }

    async halte() {
        const zu = new Promise(ok => this.server.once('exit', ok));
        this.beende();
        await zu;
    }

    /** Mitten aus der Arbeit, ohne Abschied. Einen Container kann man von hier aus nur beenden. */
    async stuerzAb() {
        const zu = new Promise(ok => this.server.once('exit', ok));
        this.server.kill(IMAGE ? 'SIGTERM' : 'SIGKILL');
        await zu;
    }

    /** Anmeldungen stehen nur im Speicher des Servers. Alle melden sich dort neu an, wo sie gerade waren. */
    async alleMeldenSichNeuAn() {
        await Promise.all(this.fenster.map(async f => {
            await f.zeigt('Deine Anmeldung ist abgelaufen');
            await this.meldeAn(f);
        }));
    }

    /** Ein angehaltener Server nähme das Ende sonst nicht wahr und hielte den Anschluss für immer besetzt. */
    beende() {
        this.server?.kill('SIGCONT');
        this.server?.kill();
    }

    async oeffne(pfad) {
        const f = await browser.neueSeite(this.reihe);
        this.fenster.push(f);
        await f.oeffne(this.hier + pfad);
        return f;
    }

    /** Öffnet die Seite in einem eigenen Browser und meldet dort diese Person an. */
    async als(person, pfad = '/?plan=j7') {
        const f = await this.oeffne(pfad);
        f.person = person;
        await this.meldeAn(f);
        return f;
    }

    async meldeAn(f) {
        for (const [feld, text] of [['username', f.person], ['current-password', 'probe']]) {
            await bis('Die Anmeldung ist da', () => f.werte(`(document.querySelector('[autocomplete=${feld}]')?.focus(), document.activeElement.autocomplete === '${feld}')`));
            await f.sende('Input.insertText', { text });
        }
        await f.klick('^Anmelden$');
    }

    /** Zwei Personen vor einem Plan mit erfundenen Kindern. */
    async zuZweit() {
        await this.starte();
        const paar = await Promise.all([this.als('k.meier'), this.als('a.schulz')]);
        await Promise.all(paar.map(f => f.zeigt('2 arbeiten mit')));
        return paar;
    }

    pruefeRuhe() {
        const fehler = this.fenster.flatMap(f => [...f.unbehandelt]);
        pruefe(`Kein Fehler blieb unbehandelt (${fehler.join(' | ')})`, fehler.length === 0);
        const fremd = this.fenster.flatMap(f => [...f.insNetz]).filter(z => new URL(z).host !== new URL(this.hier).host);
        pruefe(`Kein Zugriff auf andere Rechner (${fremd.join(', ')})`, fremd.length === 0);
        const blass = this.fenster.flatMap(f => [...f.unlesbar]);
        pruefe(`Alles ist gut zu lesen und unmissverständlich (${blass.join(' | ')})`, blass.length === 0);
    }
}

const kinderIn = async (f) => JSON.parse(await f.werte(`JSON.stringify([...document.querySelectorAll('.zeile')].map(z => +z.id.split('-').pop()))`));
const KLASSEN = ['07R1', '07R2', '07R3'];
const wohin = (jetzt) => KLASSEN.find(k => k !== jetzt);

async function zusammen(buehne, melde) {
    melde('Zwei Personen öffnen denselben leeren Plan');
    const [meier, schulz] = await buehne.zuZweit();
    await meier.schuss('leerer-plan');

    melde('Eine lädt eine Liste, beide haben sie');
    await meier.klick('Mit erfundenen Kindern');
    await gleich('Nach dem Hochladen', meier, schulz);
    await schulz.zeigt('K. Meier hat eine neue Schülerliste geladen');

    melde('Ein Kind ziehen: Solange es in der Luft hängt, gehört es einer Person');
    const kinder = await kinderIn(meier);
    const [kind, anderes, drittes] = [kinder[3], kinder[5], kinder.at(-2)];
    const vorher = await klasseVon(meier, kind);
    const ziel = wohin(vorher);
    pruefe('Das Ziehen beginnt', await ziehe(meier, kind, ziel, async () => {
        await bis('Der andere sieht den Rahmen', async () => (await zeichenAn(schulz, kind)) === 'K. Meier verschiebt');
        await schulz.schuss('meier-verschiebt');
        pruefe('Niemand sonst kann das Kind nehmen', !(await ziehe(schulz, kind, KLASSEN.at(-1))));
        await schulz.zeigt('K. Meier verschiebt dieses Kind gerade');
    }));
    await bis('Das Kind sitzt auch beim anderen in der neuen Klasse', async () => (await klasseVon(schulz, kind)) === ziel);
    await bis('Es leuchtet kurz auf', async () => (await zeichenAn(schulz, kind)) === 'eben von K. Meier');
    await schulz.schuss('eben-von-meier');
    await gleich('Nach dem Verschieben', meier, schulz);

    melde('Würfeln fragt nach und lässt von Hand Gesetztes stehen');
    const vorDemWurf = await brett(schulz);
    await schulz.klick('Neu würfeln');
    await schulz.zeigt('K. Meier arbeitet gerade mit');
    await schulz.schuss('rueckfrage');
    await schulz.klick('^Abbrechen$');
    pruefe('Abbrechen ändert nichts', (await brett(schulz)) === vorDemWurf);
    await schulz.klick('Neu würfeln');
    await schulz.klick('^Fortfahren$');
    await meier.zeigt('A. Schulz hat neu gewürfelt \\(Realschule\\)');
    const nachDemWurf = await gleich('Nach dem Würfeln', meier, schulz);
    pruefe('Der Wurf ist ein anderer', nachDemWurf !== vorDemWurf);
    pruefe('Das von Hand gesetzte Kind bleibt', (await klasseVon(meier, kind)) === ziel);

    melde('Rückgängig nimmt nur den eigenen Schritt zurück');
    await meier.werte(`document.querySelector('[title^="Rückgängig"]').click()`);
    await bis('Das Kind ist zurück', async () => (await klasseVon(schulz, kind)) === vorher);
    const zurueck = JSON.parse(await gleich('Nach Rückgängig', meier, schulz)), gewuerfelt = JSON.parse(nachDemWurf);
    const ohneKind = (b) => JSON.stringify(b.map(([k, z]) => [k, z.filter(x => !x.startsWith(`student-card-${kind} `)).map(x => x.split('.')[0])]));
    pruefe('Der Wurf der anderen Person bleibt', ohneKind(zurueck) === ohneKind(gewuerfelt));

    melde('Gleichzeitig an verschiedenen Kindern');
    const [zielA, zielB] = [wohin(await klasseVon(meier, anderes)), wohin(await klasseVon(schulz, drittes))];
    await Promise.all([ziehe(meier, anderes, zielA), ziehe(schulz, drittes, zielB)]);
    await gleich('Nach gleichzeitigem Verschieben', meier, schulz);
    pruefe('Beide Züge gelten', (await klasseVon(schulz, anderes)) === zielA && (await klasseVon(meier, drittes)) === zielB);

    melde('Rücken die Zeilen beim Loslassen nach, zählt es trotzdem');
    const zeilen = JSON.parse(await brett(schulz)).flatMap(([k, z]) => z.map(x => ({ klasse: k.slice(7), id: +/\d+/.exec(x)[0], name: x.slice(x.indexOf(' ')) })));
    // Das erste im Alphabet schiebt in seiner neuen Klasse alle anderen eine Zeile weiter.
    const erstes = zeilen.reduce((a, b) => (b.name.localeCompare(a.name, 'de') < 0 ? b : a)), voll = wohin(erstes.klasse);
    const gehalten = zeilen.findLast(z => z.klasse !== voll);
    const { x, y } = await mitte(meier, `[aria-label="Klasse ${voll}"]`);
    const unterDemZeiger = () => meier.werte(`document.elementFromPoint(${x}, ${y}).closest('.zeile').id`);
    await ziehe(meier, gehalten.id, voll, async () => {
        const davor = await unterDemZeiger();
        await ziehe(schulz, erstes.id, voll);
        await bis('Unter dem Zeiger liegt eine andere Zeile', async () => (await unterDemZeiger()) !== davor);
    });
    await bis('Beide Kinder sitzen dort', async () => (await klasseVon(schulz, gehalten.id)) === voll && (await klasseVon(meier, erstes.id)) === voll);

    melde('Verlauf, dunkles Schema und Karten');
    const fokusAuf = (auswahl) => meier.werte(`document.activeElement.matches('${auswahl}')`);
    const oeffneVerlauf = async (bild) => {
        await meier.werte(`document.querySelector('[aria-label*="arbeiten mit"]').focus()`);
        await meier.taste('ArrowDown');
        await meier.schuss(`wer-mitarbeitet${bild}`);
        await meier.taste('Enter');
        await meier.zeigt('hat neu gewürfelt \\(Realschule\\)');
        pruefe('Der Fokus geht vom Menü in den Verlauf', await fokusAuf('[role=dialog]'));
        await meier.schuss(`verlauf${bild}`);
        await meier.taste('Escape');
        pruefe('und danach zurück auf den Knopf', await fokusAuf('[aria-label*="arbeiten mit"]'));
    };
    await oeffneVerlauf('');
    await meier.klick('dark_mode');
    await oeffneVerlauf('-dunkel');
    await ziehe(schulz, anderes, wohin(await klasseVon(schulz, anderes)), () => meier.schuss('dunkel'));
    await meier.klick('light_mode');
    await meier.klick('Ausführlich');
    await ziehe(schulz, drittes, wohin(await klasseVon(schulz, drittes)), async () => {
        await meier.werte(`document.getElementById('student-card-${drittes}').scrollIntoView({ block: 'center' })`);
        await meier.schuss('karten');
    });
    await meier.klick('Übersicht');
    await gleich('Am Ende', meier, schulz);

    const aufDerPlatte = () => JSON.parse(fs.readFileSync(path.join(buehne.daten, 'j7', 'plan.json'), 'utf8')).dokument.kind;
    pruefe('Auf der Platte steht, was zu sehen ist', aufDerPlatte()[anderes].zugewiesenZu === await klasseVon(meier, anderes));

    melde('Ein Kind ändern: Jede Angabe ist sofort beim anderen und auf dem Server');
    await meier.werte(`document.getElementById('student-card-${kind}').click()`);
    await meier.klick('Bearbeiten');
    await bis('Der andere sieht, wer es offen hat', async () => (await zeichenAn(schulz, kind)) === 'K. Meier bearbeitet');
    const feld = `[...document.querySelectorAll('.feld')].find(f => f.textContent.trim().startsWith('Bisherige Klasse')).querySelector('input')`;
    const schreibe = async (text, f = meier) => {
        await f.werte(`(f => { f.focus(); f.select(); })(${feld})`);
        await f.sende('Input.insertText', { text });
    };
    await schreibe('6x-ei');
    // Beide im selben Feld: Der fremde Text darf nicht mitten in den eigenen geraten.
    await schulz.werte(`document.querySelector('#student-card-${kind}[aria-pressed=false]')?.click()`);
    await schulz.klick('Bearbeiten');
    await schreibe('6y', schulz);
    await schulz.klick('^Fertig$');
    await bis('Die fremde Angabe ist angekommen', async () => (await zeichenAn(meier, kind)) === 'eben von A. Schulz');
    await meier.sende('Input.insertText', { text: 'ns' });
    await meier.werte('document.activeElement.blur()');
    await bis('Auf dem Server', () => aufDerPlatte()[kind].alteKlasse === '6x-eins');
    await meier.schuss('kind');
    await schreibe('6x-zwei');
    await meier.klick('^Fertig$');

    melde('Abmelden: sichtbar, sofort, und nichts bleibt ungespeichert');
    if (!IMAGE) {
        // Der Server hängt: Jetzt wäre die letzte Änderung weg, also wird gefragt.
        buehne.server.kill('SIGSTOP');
        await meier.klick('(Fixieren|Lösen)$');
        await meier.zeigt('Speichert …');
        await meier.klick('Abmelden');
        await meier.zeigt('Noch nicht alles gespeichert');
        await meier.schuss('abmelden-ungespeichert');
        await meier.klick('^Angemeldet bleiben$');
        await meier.klick('Abmelden');
        buehne.server.kill('SIGCONT');
    } else await meier.klick('Abmelden');
    // Sobald der Server antwortet, geht es von selbst weiter.
    await meier.zeigt('Du bist abgemeldet. Alles ist gespeichert.');
    await meier.schuss('abgemeldet');
    pruefe('Auch die letzte Angabe steht auf dem Server', aufDerPlatte()[kind].alteKlasse === '6x-zwei');
    await bis('Der andere sieht, dass niemand mehr da ist', () => schulz.werte(`!!document.querySelector('[aria-label^="Nur du arbeitest"]')`));
    await meier.werte('location.reload()');
    await meier.zeigt('Anmeldename');
    pruefe('Der Satz steht nur einmal da', !(await meier.werte(`document.body.innerText.includes('abgemeldet')`)));
    // So steht es in docs/datenschutz.md. Am Rechner im Lehrerzimmer säße sonst der Nächste vor den Namen.
    const reste = await meier.werte(`(async () => JSON.stringify([
        ...Object.keys(localStorage).filter(k => k !== 'klassenplaner_dunkel'), ...Object.keys(sessionStorage),
        ...(await indexedDB.databases()).map(d => d.name), ...(await caches.keys())
    ]))()`);
    pruefe(`Im Browser bleibt nichts zurück ${reste}`, reste === '[]');
}

async function betrieb(buehne, melde) {
    melde('Das Sekretariat lädt die Schülerliste hoch, die anderen haben sie');
    const [meier, schulz] = await buehne.zuZweit();
    const buero = await buehne.als('r.winter');
    const liste = path.join(buehne.daten, 'liste.csv');
    execFileSync(process.execPath, [path.join(WURZEL, 'scripts', 'testdaten.mjs'), liste, '110', 'j7'], { stdio: 'ignore' });
    const feld = await buero.werte(`document.querySelector('input[type=file][accept*="csv"]')`, false);
    await buero.sende('DOM.setFileInputFiles', { files: [liste], objectId: feld });
    await buero.klick('Liste einlesen');
    await meier.zeigt('R. Winter hat eine neue Schülerliste geladen');
    await gleich('Nach dem Hochladen', buero, meier, schulz);

    melde('Der Server stürzt ab: Was gerade noch geschah, wird nachgereicht');
    // Wer sich in diesem Fenster vorhin ab- und wieder angemeldet hat, soll das nicht noch einmal lesen.
    const aydin = await buehne.als('d.aydin', '/?plan=j7&abgemeldet');
    await gleich('Vor dem Absturz', aydin, meier, schulz);
    const kinder = await kinderIn(meier);
    const [kind, getippt, fremdes] = [kinder[3], kinder[5], kinder[7]];
    const aufDerPlatte = (id) => JSON.parse(fs.readFileSync(path.join(buehne.daten, 'j7', 'plan.json'), 'utf8')).dokument.kind[id];
    const waehle = (f, id) => f.werte(`document.getElementById('student-card-${id}').click()`);
    await Promise.all([waehle(meier, kind), waehle(schulz, getippt), waehle(aydin, fremdes)]);
    await schulz.klick('Bearbeiten');
    await schulz.werte(`(f => { f.focus(); f.select(); })([...document.querySelectorAll('.feld')].find(f => f.textContent.trim().startsWith('Bisherige Klasse')).querySelector('input'))`);
    await schulz.sende('Input.insertText', { text: '6x-halb' });
    await buehne.stuerzAb();
    // Die Fenster haben es noch nicht bemerkt.
    await Promise.all([meier, aydin].map(f => f.klick('Fixieren$')));
    await Promise.all(buehne.fenster.map(f => f.zeigt('Keine Verbindung zum Server')));
    await meier.schuss('keine-verbindung');
    await buehne.starte();
    await meier.zeigt('Deine Anmeldung ist abgelaufen');
    await meier.schuss('neu-anmelden');
    await aydin.zeigt('Deine Anmeldung ist abgelaufen');
    pruefe('Dort steht nicht, alles sei gespeichert', !(await aydin.werte(`document.body.innerText.includes('Du bist abgemeldet')`)));
    // Hier meldet sich jemand anders an. Unter diesem Namen darf nichts von vorher erscheinen.
    aydin.person = 'k.meier';
    await buehne.alleMeldenSichNeuAn();
    await gleich('Nach dem Absturz', meier, schulz, aydin);
    await meier.zeigt('3 arbeiten mit');
    await bis('Die Änderung von danach gilt', () => aufDerPlatte(kind).isLocked === true);
    await bis('Halb Getipptes ist da', () => aufDerPlatte(getippt).alteKlasse === '6x-halb');
    await Promise.all(buehne.fenster.map(f => f.zeigt('Gespeichert')));
    pruefe('Nichts gilt unter fremdem Namen', !aufDerPlatte(fremdes).isLocked);
    await schulz.klick('^Fertig$');

    melde('Sekretariat und Schulleitung');
    const leitung = await buehne.als('t.vogel');
    await gleich('Auch die anderen Rollen', meier, buero, leitung);
    pruefe('Das Sekretariat kann nicht ziehen', !(await ziehe(buero, kind, wohin(await klasseVon(buero, kind)))));
    pruefe('Das Sekretariat würfelt nicht', !(await buero.werte(`document.body.innerText.includes('Neu würfeln')`)));
    await buero.schuss('sekretariat');

    melde('Abschließen: Danach ändert niemand mehr etwas, bis jemand wieder öffnet');
    await waehle(leitung, kind);
    await leitung.klick('Bearbeiten');
    const zugIn = wohin(await klasseVon(schulz, getippt));
    await ziehe(schulz, getippt, zugIn, async () => {
        await meier.klick('more_vert');
        await meier.klick('Plan abschließen');
        await meier.zeigt('Danach kann niemand mehr etwas ändern');
        await meier.schuss('abschliessen');
        await meier.klick('^Abschließen$');
        await Promise.all([schulz, buero, leitung].map(f => f.zeigt('K. Meier hat den Plan abgeschlossen')));
    });
    pruefe('Das Kind in der Hand bleibt, wo es war', (await klasseVon(schulz, getippt)) !== zugIn);
    await bis('Der offene Dialog ist zu', () => leitung.werte(`!document.querySelector('.dialog')`));
    for (const f of [meier, schulz, buero, leitung]) {
        const da = await f.werte(`document.querySelector('main').innerText`);
        pruefe(`${f.person} kann nichts mehr ändern`, da.includes('Plan abgeschlossen') && !/Neu würfeln|Kind hinzufügen|Bearbeiten/.test(da));
        pruefe(`${f.person} darf öffnen, wer einteilen darf`, da.includes('Wieder öffnen') === (f !== buero));
    }
    await gleich('Abgeschlossen', meier, schulz, buero, leitung);
    await schulz.klick('^Wieder öffnen$');
    await meier.zeigt('A. Schulz hat den Plan wieder geöffnet');
    await meier.zeigt('Neu würfeln');
    await buero.zeigt('Kind hinzufügen');

    melde('Anmelden und Startseite');
    const neu = await buehne.oeffne('/');
    await neu.zeigt('Anmeldename');
    await neu.schuss('anmelden');
    neu.person = 'm.neu';
    await buehne.meldeAn(neu);
    await neu.zeigt('Dir fehlt noch eine Rolle');
    const admin = await buehne.als('admin', '/');
    await admin.zeigt('Jahrgang 5');
    await admin.schuss('startseite');

    melde('Rollen und Rechte');
    // Auch aus einem Plan führt das Menü dorthin. Die Leertaste öffnet Verweise nicht von selbst, im Menü soll sie es.
    await admin.klick('Jahrgang 7');
    await admin.zeigt('arbeiten mit');
    await admin.werte(`document.querySelector('[aria-label*="arbeiten mit"]').focus()`);
    for (const taste of ['ArrowDown', 'r', ' ']) await admin.taste(taste);
    await admin.zeigt('wartet auf eine Rolle');
    await admin.klick('arrow_back');
    await admin.klick('Rollen und Rechte');
    await admin.zeigt('wartet auf eine Rolle');
    await admin.schuss('rollen');
    const gib = (wem, rolle) => admin.werte(`(w => { w.value = '${rolle}'; w.dispatchEvent(new Event('change', { bubbles: true })); })(document.querySelector('[aria-label="Rolle von ${wem}"]'))`);
    await gib('M Neu', 'klasse6');
    await neu.zeigt('arbeiten mit');
    await gib('Arne Schulz', 'sekretariat');
    await schulz.zeigt('Einteilung nur zum Ansehen');
    await admin.werte(`document.querySelector('[aria-label="Arne Schulz entfernen"]').click()`);
    await admin.klick('^Entfernen$');
    await schulz.zeigt('Du hast für diesen Plan keine Rolle mehr');
    await bis('Er steht nicht mehr da', () => admin.werte(`!document.body.innerText.includes('Arne Schulz')`));
    await admin.klick('Person hinzufügen');
    await admin.sende('Input.insertText', { text: 'a.schulz' });
    await admin.schuss('person-hinzufuegen');
    await admin.klick('^Hinzufügen$');
    await admin.zeigt('noch nicht angemeldet');
    await admin.klick('dark_mode');
    await admin.schuss('rollen-dunkel');
    await schulz.klick('Neu laden');
    await gleich('Wieder dabei', meier, schulz);
    // Endet die Anmeldung, geht es von hier zur Anmeldung und danach wieder hierher.
    await admin.werte(`fetch('/api/abmelden', { method: 'POST', headers: { 'X-Klassenplaner': '1' } }).then(() => { dispatchEvent(new Event('focus')); })`);
    await buehne.meldeAn(admin);
    await admin.zeigt('Person hinzufügen');

    melde('Tagesstand: Zurück zum Plan von gestern Abend');
    const gesternAbend = await gleich('Vor der Nacht', meier, schulz);
    await buehne.halte();
    // Der Server hebt den Stand vor der ersten Änderung eines neuen Tages auf. Also war alles Bisherige gestern.
    const ordner = path.join(buehne.daten, 'j7');
    const schreibeUm = (name, wie) => fs.writeFileSync(path.join(ordner, name), wie(fs.readFileSync(path.join(ordner, name), 'utf8')));
    const gestern = (zeit) => new Date(new Date(zeit) - 24 * 3600 * 1000).toISOString();
    schreibeUm('plan.json', roh => { const p = JSON.parse(roh); return JSON.stringify({ ...p, geaendert: gestern(p.geaendert) }); });
    schreibeUm('verlauf.jsonl', roh => roh.trim().split('\n').map(z => { const e = JSON.parse(z); return JSON.stringify({ ...e, zeit: gestern(e.zeit) }) + '\n'; }).join(''));
    await buehne.starte();
    await Promise.all([meier, schulz].map(async f => { await f.zeigt('Deine Anmeldung ist abgelaufen'); await buehne.meldeAn(f); }));
    await meier.zeigt('arbeiten mit');
    pruefe('Heute wird umgesetzt', await ziehe(schulz, kind, wohin(await klasseVon(schulz, kind))));
    await bis('Heute sieht es anders aus', async () => (await brett(meier)) !== gesternAbend);
    await meier.werte(`document.querySelector('[aria-label*="arbeiten mit"]').focus()`);
    await meier.taste('ArrowDown');
    await meier.taste('Enter');
    await meier.zeigt('Gestern');
    await meier.zeigt('Stand zurückholen');
    await meier.schuss('verlauf-tagesstand');
    await meier.klick('^Stand zurückholen$');
    await meier.zeigt('Er ersetzt für alle, was jetzt zu sehen ist');
    await meier.schuss('tagesstand-zurueckholen');
    await meier.klick('^Zurückholen$');
    await schulz.zeigt('K. Meier hat den früheren Plan zurückgeholt');
    pruefe('Alles ist wieder wie gestern Abend', (await gleich('Nach dem Zurückholen', meier, schulz)) === gesternAbend);

    melde('Scheitert das Abmelden, steht es da');
    await buehne.halte();
    await admin.klick('Abmelden');
    await admin.zeigt('Du bist noch angemeldet');
    await admin.schuss('noch-angemeldet');
    await buehne.starte();
    await admin.klick('^Noch einmal versuchen$');
    await admin.zeigt('Du bist abgemeldet');
}

/** Mehr arbeiten nie zugleich an einem Plan. Zehn Personen, zehn Fenster, und alle greifen auf einmal zu. */
async function zuZehnt(buehne, melde) {
    melde('Zehn Personen öffnen denselben Plan');
    await buehne.starte();
    const admin = await buehne.als('admin');
    await admin.klick('Mit erfundenen Kindern');
    const neue = ['l.sommer', 'o.herbst', 'p.lenz', 'h.frost'];
    for (const konto of neue) {
        const code = await admin.werte(`fetch('/api/rollen', { method: 'POST', headers: { 'X-Klassenplaner': '1' }, body: '${JSON.stringify({ konto, rolle: 'klasse6' })}' }).then(a => a.status)`);
        pruefe(`${konto} darf mitarbeiten (${code})`, code < 300);
    }
    const buero = await buehne.als('r.winter');
    const alle = [admin, ...await Promise.all(['k.meier', 'a.schulz', 'd.aydin', 't.vogel', ...neue].map(wer => buehne.als(wer)))];
    await Promise.all([...alle, buero].map(f => f.zeigt('10 arbeiten mit')));
    await gleich('Am Anfang', ...alle, buero);
    await admin.werte(`document.querySelector('[aria-label*="arbeiten mit"]').focus()`);
    await admin.taste('ArrowDown');
    await admin.schuss('wer-mitarbeitet');
    await admin.taste('Escape');

    melde('Alle verschieben im selben Augenblick ein anderes Kind');
    const kinder = await kinderIn(admin);
    const zuege = await Promise.all(alle.map(async (f, i) => ({ f, kind: kinder[i * 3], ziel: wohin(await klasseVon(f, kinder[i * 3])) })));
    const gezogen = await Promise.all(zuege.map(({ f, kind, ziel }) => ziehe(f, kind, ziel)));
    pruefe('Alle konnten ziehen', gezogen.every(Boolean));
    await gleich('Nach neun Zügen zugleich', ...alle, buero);
    for (const { f, kind, ziel } of zuege) await bis(`Der Zug von ${f.person} gilt`, async () => (await klasseVon(buero, kind)) === ziel);

    melde('Alle würfeln auf einmal, und mittendrin stürzt der Server ab');
    await Promise.all(alle.map(async f => {
        await f.klick('Neu würfeln');
        await f.klick('^Fortfahren$');
    }));
    await gleich('Nach dem Würfeln', ...alle, buero);
    const vorher = await brett(admin);
    await Promise.all(zuege.map(({ f, kind }) => f.werte(`document.getElementById('student-card-${kind}').click()`)));
    await buehne.stuerzAb();
    await Promise.all(alle.map(f => f.klick('(Fixieren|Lösen)$')));
    await buehne.starte();
    await buehne.alleMeldenSichNeuAn();
    await Promise.all([...alle, buero].map(f => f.zeigt('10 arbeiten mit')));
    await bis('Alles ist nachgereicht', async () => {
        const jetzt = JSON.parse(await brett(buero)).flatMap(([, z]) => z), davor = JSON.parse(vorher).flatMap(([, z]) => z);
        const fest = (b, kind) => b.find(z => z.startsWith(`student-card-${kind} `)).endsWith(' fixiert');
        return zuege.every(({ kind }) => fest(jetzt, kind) !== fest(davor, kind));
    });
    await gleich('Nach dem Absturz', ...alle, buero);
    await admin.schuss('zu-zehnt');
}

// Beide Abläufe hängen nicht voneinander ab und laufen gleichzeitig, jeder mit seinem Server.
const browser = await starteBrowser(AUSGABE, 9334);
let gescheitert = false;
const fahre = (...ablaeufe) => Promise.all(ablaeufe.map(async ([reihe, port, ablauf]) => {
    const buehne = new Buehne(reihe, port);
    let schritt = 0;
    try {
        await ablauf(buehne, text => console.log(`${reihe}${++schritt} ${text}`));
        buehne.pruefeRuhe();
    } catch (e) {
        console.error(`Durchlauf ${reihe} abgebrochen: ${e.message}`);
        await Promise.all(buehne.fenster.map(f => f.schuss('abbruch').catch(() => {})));
        gescheitert = true;
    } finally {
        buehne.beende();
    }
}));
await fahre(['a', 8097, zusammen], ['b', 8098, betrieb]);
// Danach, denn zehn Fenster lasten einen Rechner allein schon aus.
await fahre(['c', 8099, zuZehnt]);
await browser.beende();
for (const name of fs.readdirSync(AUSGABE)) {
    if (name.startsWith('probedaten-')) fs.rmSync(path.join(AUSGABE, name), { recursive: true, force: true });
}
fs.rmSync(PROGRAMM, { force: true });
if (!gescheitert) console.log(`\nAlles stimmt. Screenshots in ${AUSGABE}`);
process.exit(gescheitert ? 1 : 0);
