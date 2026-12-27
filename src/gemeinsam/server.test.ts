/// <reference types="node" />
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { DomainState } from '../lib/state/domain.svelte';
import { Abgleich, neueKennung } from './abgleich';
import { alsDokument } from './dokument';
import { Leitung } from './leitung';
import { kind, wuerfel, zufallsschritt, type Testfenster } from './testhilfe';
import { liesZustand, zeigeZustand } from './zustand';

/**
 * Dasselbe Durcheinander wie in abgleich.test.ts, aber gegen den echten Server: Dort ist er
 * nachgebaut, und eine Regel, die nur auf einer Seite anders ist, fiele nicht auf. Ohne Go auf dem
 * Rechner wird der Test übersprungen; auf GitHub läuft er immer.
 */
const mitGo = !!process.env.CI || spawnSync('go', ['version']).status === 0;
let port = 0;

/** Ein Anschluss, der gerade frei ist. */
const freierPort = () => new Promise<number>(ok => {
    const s = createServer().listen(0, '127.0.0.1', () => {
        const { port } = s.address() as AddressInfo;
        s.close(() => ok(port));
    });
});

const pause = (ms: number) => new Promise(ok => setTimeout(ok, ms));
async function bis(was: string, stimmt: () => boolean | Promise<boolean>) {
    for (const ende = Date.now() + 8000; !(await stimmt()); await pause(10)) {
        if (Date.now() > ende) throw new Error(`Wartet vergeblich: ${was}`);
    }
}

/** Die Anmeldung schickt ein Browser von selbst mit, Node nicht. */
const cookies = new Map<string | null, string>();
class MitCookie extends WebSocket {
    constructor(adresse: string) {
        super(adresse, { headers: { Cookie: cookies.get(new URL(adresse).searchParams.get('fenster')) } } as never);
    }
}

class Fenster implements Testfenster {
    kennung = neueKennung();
    ds = new DomainState();
    abgleich: Abgleich;
    leitung: Leitung;
    verbunden = false;

    constructor(private person: string) {
        this.ds.selectProfile('j7');
        this.abgleich = new Abgleich(
            { lies: () => liesZustand(this.ds), zeige: (dok, teile) => zeigeZustand(this.ds, dok, teile) },
            o => { if (this.verbunden) this.leitung.schicke(o); }
        );
        this.leitung = new Leitung(`ws://127.0.0.1:${port}/api/plan/j7/verbindung?fenster=${this.kennung}`, {
            nachricht: n => {
                switch (n.typ) {
                    case 'stand':
                        this.verbunden = true;
                        this.abgleich.empfangeStand(n);
                        break;
                    case 'aenderung': this.abgleich.empfangeAenderung(n); break;
                    case 'ersetzt': this.abgleich.empfangeErsatz(n); break;
                    case 'schon': this.abgleich.empfangeSchon(n.kennung); break;
                    case 'abgelehnt': this.abgleich.empfangeAblehnung(n.kennung); break;
                }
            },
            getrennt: () => (this.verbunden = false),
            abgewiesen: grund => { throw new Error(grund); },
            frageGrund: async () => ''
        });
    }

    async meldeAn() {
        const antwort = await fetch(`http://127.0.0.1:${port}/api/anmelden`, {
            method: 'POST', headers: { 'X-Klassenplaner': '1' }, body: JSON.stringify({ kennung: this.person, passwort: 'probe' })
        });
        cookies.set(this.kennung, antwort.headers.getSetCookie()[0].split(';')[0]);
        this.leitung.verbinde();
    }

    tu(aktion: (ds: DomainState) => void, art = '', sanft = false) {
        aktion(this.ds);
        this.abgleich.aendere(art, '', sanft);
    }

    get ws() { return (this.leitung as unknown as { ws?: WebSocket }).ws; }

    verbinde() {
        this.ws?.close();
    }
}

describe.skipIf(!mitGo)('Mit dem echten Server', () => {
    let ordner: string, server: ChildProcess | undefined;
    const alle: Fenster[] = [];

    async function starte() {
        server = spawn(path.join(ordner, 'server'), ['-probe'], { env: { ...process.env, PORT: String(port), DATEN: path.join(ordner, 'daten') }, stdio: 'ignore' });
        await bis('Der Server antwortet', () => fetch(`http://127.0.0.1:${port}/healthz`).then(a => a.ok, () => false));
    }
    async function halte(womit?: NodeJS.Signals) {
        const s = server;
        server = undefined;
        // Kam der Bau schon nicht zustande, gibt es nichts zu beenden.
        if (s?.kill(womit)) await new Promise(ok => s.once('exit', ok));
    }
    /** Der neue Server kennt niemanden mehr, also melden sich alle noch einmal an. */
    async function starteNeu() {
        const alte = alle.map(f => f.ws);
        await starte();
        // Ein ausgelasteter Mac verschweigt einem Programm manchmal, dass die Gegenseite weg ist, gemessen bei einer von
        // tausend Leitungen. Im Programm deckt das die nächste Änderung auf, spätestens die Stille, siehe
        // leitung.test.ts. Hier meldet es der Test, statt so lange zu warten.
        for (const [i, f] of alle.entries()) if (f.ws === alte[i]) f.ws?.onclose?.({ code: 1006, reason: '' } as CloseEvent);
        await Promise.all(alle.map(f => f.meldeAn()));
    }
    const platte = () => JSON.parse(readFileSync(path.join(ordner, 'daten', 'j7', 'plan.json'), 'utf8'));
    async function erwarteGleichstand() {
        await bis('Alles ist bestätigt', () => alle.every(f => f.verbunden && f.abgleich.offen.length === 0 && f.abgleich.nr === alle[0].abgleich.nr));
        const plan = alsDokument(platte().dokument);
        expect(Object.keys(plan.kind).length).toBeGreaterThan(0);
        for (const f of alle) expect(liesZustand(f.ds)).toEqual(plan);
    }

    beforeAll(async () => {
        ordner = mkdtempSync(path.join(tmpdir(), 'klassenplaner-'));
        const bau = spawnSync('go', ['build', '-o', path.join(ordner, 'server'), '.'], { cwd: 'server', encoding: 'utf8' });
        if (bau.status !== 0) throw new Error(bau.stderr);
        port = await freierPort();
        await starte();
        // Mehr als zehn arbeiten nie zugleich an einem Plan, manche davon mit zwei Geräten. Das Sekretariat darf
        // nicht einteilen: Seine Züge lehnt der Server ab, und auch danach stimmt alles.
        for (const wer of ['k.meier', 'a.schulz', 't.vogel', 'd.aydin', 'admin', 'k.meier', 'a.schulz', 't.vogel', 'd.aydin', 'r.winter']) alle.push(new Fenster(wer));
        vi.stubGlobal('WebSocket', MitCookie);
        await Promise.all(alle.map(f => f.meldeAn()));
        await bis('Alle sind verbunden', () => alle.every(f => f.verbunden));
        const [erstes] = alle;
        erstes.ds.rawStudentsData = Array.from({ length: 12 }, (_, i) => kind(i + 1));
        erstes.ds.rebuildKlassenFromData();
        erstes.abgleich.ersetze('neue-liste');
        await erwarteGleichstand();
    }, 60_000);

    afterAll(async () => {
        for (const f of alle) f.leitung.schliesse();
        vi.unstubAllGlobals();
        await halte();
        rmSync(ordner, { recursive: true, force: true });
    });

    /** Alle durcheinander, manchmal schneller, als der Server antwortet. */
    async function arbeite(runden: number, zufall: (bis: number) => number) {
        for (let runde = 0; runde < runden; runde++) {
            zufallsschritt(alle[zufall(alle.length)], zufall);
            if (zufall(3) === 0) await pause(zufall(4));
        }
    }

    it('führt zehn Fenster zum selben Plan, der auch auf der Platte steht', async () => {
        await arbeite(600, wuerfel(20261223));
        await erwarteGleichstand();
    });

    it('verliert auch dann nichts, wenn der Server mitten in der Arbeit abstürzt', async () => {
        const zufall = wuerfel(1227);
        for (let absturz = 0; absturz < 5; absturz++) {
            await arbeite(60, zufall);
            const bestaetigt = Math.max(...alle.map(f => f.abgleich.nr));
            await halte('SIGKILL');
            expect(platte().nr).toBeGreaterThanOrEqual(bestaetigt);
            // Bis ein Fenster den Abriss bemerkt, geht die Arbeit darin weiter.
            for (let runde = 0; runde < 20; runde++) zufallsschritt(alle[zufall(alle.length)], zufall);
            await starteNeu();
            await erwarteGleichstand();
        }
    });

    it('macht nach einem Neustart des Servers ohne Verlust weiter', async () => {
        const zufall = wuerfel(7);
        const aus = halte();
        // Was jetzt noch geschieht, ist erst einmal nur im eigenen Fenster.
        for (let runde = 0; runde < 40; runde++) zufallsschritt(alle[zufall(3)], zufall);
        await aus;
        await starteNeu();
        await erwarteGleichstand();
    });
});
