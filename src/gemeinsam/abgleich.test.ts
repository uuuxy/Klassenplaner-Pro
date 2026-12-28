import { describe, expect, it } from 'vitest';
import { DomainState } from '../lib/state/domain.svelte';
import { Abgleich, type Offen } from './abgleich';
import { gleich, kopie, leeresDokument, unterschied, wasNochGilt, wendeAn, type Dokument, type Teil } from './dokument';
import { beispiel, kind, wuerfel, zufallsschritt } from './testhilfe';
import { liesZustand, zeigeZustand } from './zustand';

/** Vereinfachtes Gegenstück zu server/plan.go: eine Reihenfolge für alle, Änderungen je Feld. */
class Server {
    dok: Dokument;
    bestand = 'erste-liste';
    nr = 0;
    fenster: Fenster[] = [];
    davor = new Map<number, Dokument>();
    verlauf: { nr: number; von: Fenster }[] = [];
    verbucht = new Set<string>();

    constructor(dok: Dokument) {
        this.dok = kopie(dok);
    }

    nimm(von: Fenster, o: Offen) {
        if (this.verbucht.has(o.kennung)) return von.post.push({ typ: 'schon', kennung: o.kennung });
        this.verbucht.add(o.kennung);
        const nurAbschluss = o.typ === 'aenderung' && o.teile.length === 1 && o.teile[0].f === 'abgeschlossen';
        if (this.dok.plan.plan?.abgeschlossen && !nurAbschluss) return von.post.push({ typ: 'abgelehnt', kennung: o.kennung });
        if (o.typ === 'aenderung') {
            if (o.bestand !== this.bestand) return von.post.push({ typ: 'abgelehnt', kennung: o.kennung });
            const teile: Teil[] = [];
            for (const t of o.sanft ? wasNochGilt(this.dok, o.teile) : o.teile) {
                const eintrag = this.dok[t.b][t.id];
                if (t.f !== undefined && !eintrag && t.b !== 'plan') continue;
                const alt = (t.f === undefined ? eintrag : eintrag?.[t.f]) ?? null;
                if (gleich(alt, t.neu)) continue;
                teile.push({ ...t, alt });
                wendeAn(this.dok, [t]);
            }
            if (teile.length) this.verlauf.push({ nr: ++this.nr, von });
            const an = teile.length ? this.fenster : [von];
            for (const f of an) f.post.push({ typ: 'aenderung', kennung: o.kennung, nr: this.nr, teile: structuredClone(teile) });
            return;
        }
        if (o.typ === 'davor' && o.nurEigene && this.verlauf.some(v => v.nr > o.nr && v.von !== von)) {
            return von.post.push({ typ: 'abgelehnt', kennung: o.kennung });
        }
        const alt = this.dok;
        this.dok = kopie(o.typ === 'ersetzen' ? structuredClone(o.dokument) : this.davor.get(o.nr)!);
        this.bestand = o.typ === 'ersetzen' ? o.bestand : `davor-${this.nr}`;
        this.davor.set(++this.nr, alt);
        this.verlauf.push({ nr: this.nr, von });
        for (const f of this.fenster) {
            f.post.push({ typ: 'ersetzt', kennung: o.kennung, nr: this.nr, bestand: this.bestand, dokument: structuredClone(this.dok), davor: true });
        }
    }
}

type Post = { typ: string; kennung: string; nr?: number; teile?: Teil[]; bestand?: string; dokument?: Dokument; davor?: boolean };

class Fenster {
    ds = new DomainState();
    post: Post[] = [];
    unterwegs: Offen[] = [];
    abgleich = new Abgleich(
        { lies: () => liesZustand(this.ds), zeige: (dok, teile) => zeigeZustand(this.ds, dok, teile) },
        o => this.unterwegs.push(structuredClone(o))
    );

    constructor(public server: Server) {
        this.ds.selectProfile('j7');
        server.fenster.push(this);
        this.verbinde();
    }

    /** Neue Leitung: Was unterwegs war, ist verloren, der Server schickt den ganzen Stand. */
    verbinde() {
        this.unterwegs = [];
        this.post = [];
        this.abgleich.empfangeStand({ nr: this.server.nr, bestand: this.server.bestand, dokument: structuredClone(this.server.dok) });
    }

    tu(aktion: (ds: DomainState) => void, art = '', sanft = false) {
        aktion(this.ds);
        this.abgleich.aendere(art, '', sanft);
    }

    sende() {
        const o = this.unterwegs.shift();
        if (o) this.server.nimm(this, o);
    }

    empfange() {
        const n = this.post.shift();
        if (!n) return;
        if (n.typ === 'aenderung') this.abgleich.empfangeAenderung({ nr: n.nr!, kennung: n.kennung, teile: n.teile! });
        else if (n.typ === 'ersetzt') this.abgleich.empfangeErsatz({ ...n, nr: n.nr!, bestand: n.bestand! });
        else if (n.typ === 'schon') this.abgleich.empfangeSchon(n.kennung);
        else this.abgleich.empfangeAblehnung(n.kennung);
    }

    kind(id: number) {
        return this.ds.rawStudentsData.find(s => s.id === id)!;
    }
}

function zustellen(server: Server) {
    while (server.fenster.some(f => f.unterwegs.length || f.post.length)) {
        for (const f of server.fenster) {
            f.sende();
            f.empfange();
        }
    }
}

function erwarteGleichstand(server: Server) {
    for (const [i, f] of server.fenster.entries()) {
        expect(unterschied(server.dok, liesZustand(f.ds)), `Fenster ${i} zeigt etwas anderes`).toEqual([]);
        expect(f.abgleich.offen).toEqual([]);
        // Wer in welcher Klasse sitzt, steht zweimal im Zustand: beim Kind und in der Klasse.
        for (const k of f.ds.klassen) {
            expect(k.mitglieder.map(m => m.id).sort()).toEqual(
                f.ds.rawStudentsData.filter(s => s.zugewiesenZu === k.name).map(s => s.id).sort());
        }
    }
}

function zwei() {
    const server = new Server(beispiel());
    return { server, a: new Fenster(server), b: new Fenster(server) };
}

/** Eine andere Klasse desselben Zweigs. */
const anderswo = (f: Fenster, id: number, welche = 0) =>
    f.ds.klassen.filter(k => k.typ === f.kind(id).schulform && k.name !== f.kind(id).zugewiesenZu)[welche].name;

describe('Zustand und Dokument', () => {
    it('überträgt den ganzen Plan verlustfrei in ein anderes Fenster', () => {
        const dok = beispiel();
        dok.kind[1] = { ...dok.kind[1], 'merkmal:VM': true, 'merkmal:THA': false, grundschule: 'Schule am Berg', bku: true, geschlechtGeraten: true };
        dok.plan.plan = { ...dok.plan.plan, 'platz:07R1': 25, 'name:07R1': '7a', 'settingsR:prioritaetWuensche': 'hoch', 'aktiverWurf:R': 2 };
        dok.wurf.R2 = { typ: 'R', nr: 2, klassen: ['07R1'], plaetze: { 1: ['07R1', true], 2: [null, false] }, kennzahlen: { quote: 80 } };
        const ds = new DomainState();
        ds.selectProfile('j7');
        zeigeZustand(ds, dok, unterschied(leeresDokument(), dok));
        expect(liesZustand(ds)).toEqual(dok);
        expect(ds.rawStudentsData[0].fullname).toBe('Kaya Emir1');
        expect(ds.anzeigeName('07R1')).toBe('7a');
        expect(ds.wuerfe[0].plaetze.get(1)).toEqual({ klasse: '07R1', fixiert: true });
    });

    it('löst Wünsche neu auf, wenn jemand anders einen Namen berichtigt', () => {
        const { server, a, b } = zwei();
        a.tu(ds => ds.updateStudent(1, { w1: 'Demir, Elif3' }));
        zustellen(server);
        expect(b.kind(1).w1).toBe(b.kind(3).fullname);
        a.tu(ds => ds.updateStudent(3, { nachname: 'Demirci' }));
        zustellen(server);
        expect(b.kind(3).fullname).toBe('Demirci Elif3');
        expect(b.kind(1).w1).toBe(a.kind(1).w1);
    });

    it('lässt unberührte Kinder dieselben Objekte bleiben', () => {
        const { server, a, b } = zwei();
        const vorher = b.kind(5);
        a.tu(ds => ds.moveStudent(1, anderswo(a, 1)));
        zustellen(server);
        expect(b.kind(5)).toBe(vorher);
    });

    it('leert beim Löschen für alle jedes Fenster', () => {
        const { server, a, b } = zwei();
        a.abgleich.loesche();
        zustellen(server);
        for (const f of [a, b]) {
            expect(f.ds.isDataLoaded).toBe(false);
            expect(f.ds.klassen).toEqual([]);
            expect(f.ds.selectedProfile?.id).toBe('j7');
        }
        erwarteGleichstand(server);
    });
});

describe('Gleichzeitig arbeiten', () => {
    it('stört sich nicht, wenn zwei Verschiedenes am selben Kind ändern', () => {
        const { server, a, b } = zwei();
        const ziel = anderswo(a, 1);
        a.tu(ds => ds.moveStudent(1, ziel));
        b.tu(ds => ds.updateStudent(1, { alteKlasse: '6d' }));
        zustellen(server);
        expect(a.kind(1).zugewiesenZu).toBe(ziel);
        expect(a.kind(1).alteKlasse).toBe('6d');
        erwarteGleichstand(server);
    });

    it('lässt beim selben Feld die letzte Änderung gelten, in beiden Fenstern', () => {
        const { server, a, b } = zwei();
        const [eins, zweiteWahl] = [anderswo(a, 1, 0), anderswo(b, 1, 1)];
        a.tu(ds => ds.moveStudent(1, eins));
        b.tu(ds => ds.moveStudent(1, zweiteWahl));
        // Solange die Antwort aussteht, sieht jeder seine eigene Änderung.
        expect([a.kind(1).zugewiesenZu, b.kind(1).zugewiesenZu]).toEqual([eins, zweiteWahl]);
        a.sende();
        b.sende();
        zustellen(server);
        expect([a.kind(1).zugewiesenZu, b.kind(1).zugewiesenZu]).toEqual([zweiteWahl, zweiteWahl]);
        erwarteGleichstand(server);
    });

    it('zeigt die eigene Änderung weiter, wenn vorher noch eine fremde ankommt', () => {
        const { server, a, b } = zwei();
        const ziel = anderswo(b, 1, 1);
        a.tu(ds => ds.moveStudent(1, anderswo(a, 1, 0)));
        a.sende();
        b.tu(ds => ds.moveStudent(1, ziel));
        b.empfange();
        expect(b.kind(1).zugewiesenZu).toBe(ziel);
        zustellen(server);
        erwarteGleichstand(server);
    });

    it('zeigt beim Würfeln sofort, was jemand anders gerade von Hand gesetzt hat', () => {
        const { server, a, b } = zwei();
        const vonHand = anderswo(b, 1, 1);
        a.tu(ds => ds.moveStudent(1, anderswo(a, 1, 0)), 'wuerfeln', true);
        b.tu(ds => ds.moveStudent(1, vonHand));
        b.sende();
        a.empfange();
        // Der eigene Wurf ist noch unterwegs; der Server wird dieses Kind darin auslassen.
        expect(a.kind(1).zugewiesenZu).toBe(vonHand);
        zustellen(server);
        expect(b.kind(1).zugewiesenZu).toBe(vonHand);
        erwarteGleichstand(server);
    });

    it('nimmt eine abgelehnte Änderung vom Bildschirm', () => {
        const { a } = zwei();
        const vorher = a.kind(1).zugewiesenZu;
        a.tu(ds => ds.moveStudent(1, anderswo(a, 1)));
        const [{ kennung }] = a.unterwegs;
        expect(a.abgleich.empfangeAblehnung(kennung).eigene?.kennung).toBe(kennung);
        expect(a.kind(1).zugewiesenZu).toBe(vorher);
        expect(a.kind(1).isLocked).toBe(false);
        expect(a.abgleich.zurueck).toEqual([]);
    });
});

describe('Rückgängig', () => {
    it('nimmt nur eigene Schritte zurück', () => {
        const { server, a, b } = zwei();
        const [vorA, vorB] = [a.kind(1).zugewiesenZu, a.kind(2).zugewiesenZu];
        const nachB = anderswo(b, 2);
        a.tu(ds => ds.moveStudent(1, anderswo(a, 1)));
        zustellen(server);
        b.tu(ds => ds.moveStudent(2, nachB));
        zustellen(server);
        expect(a.abgleich.rueckgaengig()).toBe('getan');
        zustellen(server);
        expect(b.kind(1).zugewiesenZu).toBe(vorA);
        expect(b.kind(1).isLocked).toBe(false);
        expect(b.kind(2).zugewiesenZu).toBe(nachB);
        expect(nachB).not.toBe(vorB);
        expect(a.abgleich.rueckgaengig()).toBe('leer');
        erwarteGleichstand(server);
    });

    it('lässt stehen, was inzwischen jemand anders gesetzt hat', () => {
        const { server, a, b } = zwei();
        const ziel = anderswo(b, 1, 1);
        a.tu(ds => ds.moveStudent(1, anderswo(a, 1, 0)));
        zustellen(server);
        b.tu(ds => { ds.moveStudent(1, ziel); ds.toggleLock(1); });
        zustellen(server);
        expect(a.abgleich.rueckgaengig()).toBe('ueberholt');
        expect(a.kind(1).zugewiesenZu).toBe(ziel);
        erwarteGleichstand(server);
    });

    it('führt zu dem zurück, was wirklich vorher galt, auch wenn das von jemand anders kam', () => {
        const { server, a, b } = zwei();
        const vonB = anderswo(b, 1, 1);
        b.tu(ds => ds.moveStudent(1, vonB));
        b.sende();
        // a hat davon noch nichts gesehen und verschiebt dasselbe Kind.
        a.tu(ds => ds.moveStudent(1, anderswo(a, 1, 0)));
        zustellen(server);
        a.abgleich.rueckgaengig();
        zustellen(server);
        expect(b.kind(1).zugewiesenZu).toBe(vonB);
        expect(b.kind(1).isLocked).toBe(true);
        erwarteGleichstand(server);
    });

    it('holt zurück, was zurückgenommen war', () => {
        const { server, a, b } = zwei();
        const ziel = anderswo(a, 1);
        a.tu(ds => ds.moveStudent(1, ziel));
        a.abgleich.rueckgaengig();
        a.abgleich.wiederherstellen();
        zustellen(server);
        expect(b.kind(1).zugewiesenZu).toBe(ziel);
        expect(b.kind(1).isLocked).toBe(true);
        erwarteGleichstand(server);
    });

    it('bringt ein gelöschtes Kind mit allen Angaben zurück', () => {
        const { server, a, b } = zwei();
        const vorher = liesZustand(a.ds).kind[1];
        a.tu(ds => ds.deleteStudent(1));
        zustellen(server);
        expect(b.kind(1)).toBeUndefined();
        a.abgleich.rueckgaengig();
        zustellen(server);
        expect(liesZustand(b.ds).kind[1]).toEqual(vorher);
        erwarteGleichstand(server);
    });

    /** Lädt eine kleinere Liste und arbeitet darauf weiter, noch bevor der Server geantwortet hat. */
    function mitNeuerListe() {
        const x = zwei();
        const vorher = kopie(x.server.dok);
        x.a.ds.rawStudentsData = [kind(1), kind(2)];
        x.a.ds.rebuildKlassenFromData();
        x.a.abgleich.ersetze('neue-liste');
        x.a.tu(ds => ds.toggleLock(1));
        const neu = liesZustand(x.a.ds);
        zustellen(x.server);
        expect(x.b.kind(1).isLocked).toBe(true);
        erwarteGleichstand(x.server);
        return { ...x, vorher, neu };
    }

    it('nimmt eine neue Liste zurück und stellt sie wieder her', () => {
        const { server, a, b, vorher, neu } = mitNeuerListe();
        // Zweimal schnell hintereinander, ohne auf den Server zu warten.
        expect([a.abgleich.rueckgaengig(), a.abgleich.rueckgaengig()]).toEqual(['getan', 'getan']);
        zustellen(server);
        expect(liesZustand(b.ds)).toEqual(vorher);
        a.abgleich.wiederherstellen();
        zustellen(server);
        expect(b.ds.rawStudentsData).toHaveLength(Object.keys(neu.kind).length);
        erwarteGleichstand(server);
    });

    it('nimmt eine neue Liste nicht zurück, wenn schon jemand anders daran arbeitet', () => {
        const { server, a, b } = mitNeuerListe();
        b.tu(ds => ds.toggleLock(2));
        zustellen(server);
        a.abgleich.rueckgaengig();
        a.abgleich.rueckgaengig();
        zustellen(server);
        expect(a.ds.rawStudentsData).toHaveLength(2);
        expect(a.kind(2).isLocked).toBe(true);
        erwarteGleichstand(server);
    });

    it('verwirft die Schritte der alten Liste, wenn jemand anders eine neue lädt', () => {
        const { server, a, b } = zwei();
        a.tu(ds => ds.moveStudent(1, anderswo(a, 1)));
        zustellen(server);
        b.ds.rawStudentsData = [kind(3)];
        b.ds.rebuildKlassenFromData();
        b.abgleich.ersetze('neue-liste');
        a.tu(ds => ds.toggleLock(1));
        zustellen(server);
        expect(a.abgleich.zurueck).toEqual([]);
        expect(a.ds.rawStudentsData).toHaveLength(1);
        erwarteGleichstand(server);
    });
});

describe('Abgeschlossener Plan', () => {
    it('ist es in jedem Fenster, und Rückgängig schließt ihn nicht wieder ab', () => {
        const { server, a, b } = zwei();
        a.tu(ds => ds.moveStudent(1, anderswo(a, 1)));
        a.abgleich.rueckgaengig();
        zustellen(server);
        a.tu(ds => ds.setzeAbgeschlossen(true), 'abschliessen', true);
        zustellen(server);
        expect([a.ds.abgeschlossen, b.ds.abgeschlossen]).toEqual([true, true]);
        b.tu(ds => ds.setzeAbgeschlossen(false), 'oeffnen', true);
        zustellen(server);
        expect([a.ds.abgeschlossen, b.ds.abgeschlossen]).toEqual([false, false]);
        // Offen steht nicht im Dokument. Ein Plan von früher wiche sonst schon beim Öffnen von sich selbst ab.
        expect(server.dok.plan.plan).not.toHaveProperty('abgeschlossen');
        expect([a.abgleich.zurueck.length, a.abgleich.vor.length, b.abgleich.zurueck.length]).toEqual([0, 1, 0]);
    });

    it('nimmt nicht mehr an, was noch unterwegs war', () => {
        const { server, a, b } = zwei();
        const vorher = b.kind(1).zugewiesenZu;
        b.tu(ds => ds.moveStudent(1, anderswo(b, 1)));
        a.tu(ds => ds.setzeAbgeschlossen(true), 'abschliessen', true);
        a.sende();
        zustellen(server);
        expect(b.kind(1).zugewiesenZu).toBe(vorher);
        expect(b.abgleich.zurueck).toEqual([]);
        erwarteGleichstand(server);
    });
});

describe('Abgerissene Leitung', () => {
    it('schickt Unbestätigtes noch einmal, ohne es doppelt zu tun', () => {
        const { server, a, b } = zwei();
        const ziel = anderswo(a, 1);
        a.tu(ds => ds.moveStudent(1, ziel));
        a.sende();                        // angekommen, aber die Antwort geht verloren
        a.tu(ds => ds.toggleLock(5));     // geht selbst verloren
        a.verbinde();
        expect(a.unterwegs).toHaveLength(2);
        expect(a.kind(1).zugewiesenZu).toBe(ziel);
        zustellen(server);
        expect(b.kind(5).isLocked).toBe(true);
        expect(a.abgleich.zurueck).toHaveLength(2);
        erwarteGleichstand(server);
    });

    it('meldet, wenn die eigene Änderung einer Liste galt, die es nicht mehr gibt', () => {
        const { server, a, b } = zwei();
        a.tu(ds => ds.toggleLock(1));
        b.abgleich.ersetze('neue-liste');
        b.sende();
        a.unterwegs = [];
        a.post = [];
        const n = { nr: server.nr, bestand: server.bestand, dokument: structuredClone(server.dok) };
        expect(a.abgleich.empfangeStand(n)).toEqual({ verworfen: true });
        expect(a.abgleich.zurueck).toEqual([]);
        zustellen(server);
        erwarteGleichstand(server);
    });

    it('vergisst alte Schritte, wenn in der Zwischenzeit eine neue Liste kam', () => {
        const { server, a, b } = zwei();
        a.tu(ds => ds.toggleLock(1));
        zustellen(server);
        b.abgleich.ersetze('neue-liste');
        b.sende();
        a.verbinde();
        expect(a.abgleich.zurueck).toEqual([]);
    });

    it('erkennt die eigene neue Liste wieder und schickt sie nicht noch einmal', () => {
        const { server, a, b } = zwei();
        a.abgleich.ersetze('neue-liste');
        a.sende();
        b.empfange();
        b.tu(ds => ds.toggleLock(1));
        b.sende();
        a.verbinde();
        expect(a.unterwegs).toEqual([]);
        expect(a.kind(1).isLocked).toBe(true);
        zustellen(server);
        erwarteGleichstand(server);
    });
});

describe('Beliebiges Durcheinander', () => {
    it.each([1, 2, 3, 4, 5, 6])('führt vier Fenster immer zum selben Plan (%i)', saat => {
        const zufall = wuerfel(saat);
        const server = new Server(beispiel(12));
        const alle = [1, 2, 3, 4].map(() => new Fenster(server));
        for (let runde = 0; runde < 400; runde++) {
            zufallsschritt(alle[zufall(alle.length)], zufall);
            // Jede Leitung ist unterschiedlich schnell, bleibt aber in sich geordnet.
            for (let n = zufall(6); n > 0; n--) {
                const g = alle[zufall(alle.length)];
                if (zufall(2)) g.sende();
                else g.empfange();
            }
        }
        zustellen(server);
        erwarteGleichstand(server);
        // Zurück bis zum Anfang: Auch das endet überall gleich.
        for (const f of alle) while (f.abgleich.rueckgaengig() !== 'leer') zustellen(server);
        zustellen(server);
        erwarteGleichstand(server);
    });
});
