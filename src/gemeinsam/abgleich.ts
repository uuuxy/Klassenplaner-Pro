import {
    alsDokument, kopie, leeresDokument, umgekehrt, unterschied, wasNochGilt, wendeAn,
    type Dokument, type Teil
} from './dokument';

/**
 * Hält ein Fenster mit dem Server im Gleichklang, während andere am selben Plan arbeiten.
 *
 * Drei Stände:
 *  - `basis`: was der Server zuletzt gemeldet hat. Für alle Fenster dieselbe Folge.
 *  - `offen`: eigene Änderungen, die unterwegs sind. Zu sehen sind sie sofort.
 *  - `gezeigt`: was auf dem Bildschirm steht, also `basis` mit `offen` darüber.
 *
 * Kommt etwas vom Server, wird `gezeigt` neu berechnet und nur geändert, was abweicht. Es gibt
 * keine Sonderfälle für „meine Änderung war schneller": Der Server legt die Reihenfolge fest, und
 * am Ende steht überall dasselbe.
 */

export interface Buehne {
    lies(): Dokument;
    /** Bringt den Bildschirm auf den Stand `dok`; `teile` ist, was dafür zu ändern ist. */
    zeige(dok: Dokument, teile: Teil[]): void;
}

export type Offen = { kennung: string } & (
    | { typ: 'aenderung'; bestand: string; art: string; zweig: string; sanft: boolean; teile: Teil[] }
    | { typ: 'ersetzen'; bestand: string; art: string; nurLeer: boolean; dokument: Dokument }
    | { typ: 'davor'; nr: number; nurEigene?: boolean }
);

/** Ein Schritt für Rückgängig: eigene Änderungen, oder eine neue Liste samt ihrer Nummer. */
interface Schritt {
    kennung: string;
    teile?: Teil[];
    ersatz?: number;
}

export type Ruecknahme = 'getan' | 'teilweise' | 'ueberholt' | 'leer';

const HOECHSTENS_SCHRITTE = 50;

/** Nicht `crypto.randomUUID()`: Das fehlt im Browser, wenn die Seite ohne HTTPS kommt. */
export const neueKennung = () =>
    Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');

/**
 * Was Rückgängig zurücknimmt. Die gemerkten Würfe bleiben stehen, damit man zu ihnen zurückkann. Und ob der Plan
 * abgeschlossen ist, sagt nur, wer ihn abschließt oder öffnet: Rückgängig schlösse sonst einen, der eben aufging.
 */
const zumZuruecknehmen = (teile: Teil[]) => teile.filter(t => t.b !== 'wurf' && t.f !== 'abgeschlossen');

export class Abgleich {
    basis = leeresDokument();
    gezeigt = leeresDokument();
    offen: Offen[] = [];
    bestand = '';
    nr = 0;
    zurueck: Schritt[] = [];
    vor: Schritt[] = [];

    constructor(private buehne: Buehne, private sende: (o: Offen) => void) {}

    // ── Eigene Änderungen ─────────────────────────────────────────────────────

    /** Verschickt, was sich auf dem Bildschirm seit dem letzten Mal geändert hat. */
    aendere(art = '', zweig = '', sanft = false): boolean {
        const neu = this.buehne.lies();
        const teile = unterschied(this.gezeigt, neu);
        if (teile.length === 0) return false;
        this.gezeigt = neu;
        const kennung = this.verschicke({ typ: 'aenderung', bestand: this.eigenerBestand, art, zweig, sanft, teile });
        const schritt = zumZuruecknehmen(teile);
        if (schritt.length > 0) {
            this.merke(this.zurueck, { kennung, teile: schritt });
            this.vor = [];
        }
        return true;
    }

    /** Die neue Schülerliste oder Projektdatei, die schon zu sehen ist, gilt ab jetzt für alle. */
    ersetze(art: string) {
        this.gezeigt = this.buehne.lies();
        this.verschickeErsatz(art, this.gezeigt);
    }

    loesche() {
        this.verschickeErsatz('loeschen', leeresDokument());
        this.zeige();
    }

    private verschickeErsatz(art: string, dokument: Dokument) {
        const nurLeer = Object.keys(this.basis.kind).length === 0;
        this.verschicke({ typ: 'ersetzen', bestand: neueKennung(), art, nurLeer, dokument });
        this.zurueck = [];
        this.vor = [];
    }

    /** Holt den Plan zurück, der vor der neuen Liste mit dieser Nummer galt. */
    holeDavor(nr: number) {
        this.verschicke({ typ: 'davor', nr });
    }

    rueckgaengig(): Ruecknahme {
        return this.nimm(this.zurueck, this.vor, 'zurueck');
    }

    wiederherstellen(): Ruecknahme {
        return this.nimm(this.vor, this.zurueck, 'vor');
    }

    private nimm(von: Schritt[], nach: Schritt[], art: string): Ruecknahme {
        const schritt = von.at(-1);
        // Ohne Angaben ist es ein Tausch, dessen Nummer der Server noch nicht genannt hat.
        if (!schritt || (!schritt.teile && schritt.ersatz === undefined)) return 'leer';
        von.pop();
        if (schritt.ersatz !== undefined) {
            const kennung = this.verschicke({ typ: 'davor', nr: schritt.ersatz, nurEigene: true });
            // Welche Nummer der Gegenschritt trägt, sagt erst die Antwort.
            this.merke(nach, { kennung });
            return 'getan';
        }
        const alle = umgekehrt(schritt.teile!);
        const teile = wasNochGilt(this.gezeigt, alle);
        if (teile.length === 0) return 'ueberholt';
        const kennung = this.verschicke({
            typ: 'aenderung', bestand: this.eigenerBestand, art, zweig: '', sanft: true, teile
        });
        this.merke(nach, { kennung, teile });
        this.zeige();
        return teile.length < alle.length ? 'teilweise' : 'getan';
    }

    private merke(stapel: Schritt[], schritt: Schritt) {
        stapel.push(schritt);
        if (stapel.length > HOECHSTENS_SCHRITTE) stapel.shift();
    }

    private verschicke(o: OhneKennung<Offen>): string {
        const kennung = neueKennung();
        const offen = { ...o, kennung } as Offen;
        this.offen.push(offen);
        this.sende(offen);
        return kennung;
    }

    /** Der Bestand, auf den sich die nächste eigene Änderung bezieht. */
    private get eigenerBestand(): string {
        const ersatz = this.offen.findLast(o => o.typ === 'ersetzen');
        return ersatz?.bestand ?? this.bestand;
    }

    // ── Vom Server ────────────────────────────────────────────────────────────

    /** Der ganze Plan, nach jedem Verbinden. Was noch offen ist, geht danach noch einmal hinaus. */
    empfangeStand(n: { nr: number; bestand: string; dokument?: Partial<Dokument> }): { verworfen: boolean } {
        const neuerBestand = n.bestand !== this.bestand;
        this.uebernimm(n);
        const verworfen = this.verwirfVeraltetes();
        // In der Zwischenzeit kam eine neue Liste: Die alten Schritte meinen andere Kinder.
        if (neuerBestand) this.behalteNurOffeneSchritte();
        this.zeige();
        for (const o of this.offen) this.sende(o);
        return { verworfen };
    }

    empfangeAenderung(n: { nr: number; kennung: string; teile: Teil[] }): { eigene: Offen | undefined } {
        wendeAn(this.basis, n.teile);
        this.nr = n.nr;
        const eigene = this.erledigt(n.kennung);
        if (eigene) {
            // Der Server weiß, was wirklich geschah und welche Werte vorher galten.
            this.aendereSchritt(n.kennung, s => {
                s.teile = zumZuruecknehmen(n.teile);
                return s.teile.length > 0;
            });
        }
        this.zeige();
        return { eigene };
    }

    empfangeErsatz(n: { nr: number; bestand: string; kennung: string; dokument?: Partial<Dokument>; davor?: boolean }) {
        this.uebernimm(n);
        const eigene = this.erledigt(n.kennung);
        this.verwirfVeraltetes();
        // Kam der Tausch durch Rückgängig zustande, führt der Gegenschritt über Wiederherstellen.
        const inVor = this.vor.some(s => s.kennung === n.kennung);
        this.behalteNurOffeneSchritte();
        if (eigene && n.davor) (inVor ? this.vor : this.zurueck).unshift({ kennung: n.kennung, ersatz: n.nr });
        this.zeige();
        return { eigene };
    }

    /** Schon verbucht: Nur die Bestätigung war verloren gegangen, der Stand enthält die Änderung. */
    empfangeSchon(kennung: string) {
        this.erledigt(kennung);
        this.zeige();
    }

    empfangeAblehnung(kennung: string): { eigene: Offen | undefined } {
        const eigene = this.erledigt(kennung);
        this.aendereSchritt(kennung, () => false);
        this.zeige();
        return { eigene };
    }

    private uebernimm(n: { nr: number; bestand: string; dokument?: Partial<Dokument> }) {
        this.nr = n.nr;
        this.bestand = n.bestand;
        this.basis = alsDokument(n.dokument);
    }

    private erledigt(kennung: string): Offen | undefined {
        const i = this.offen.findIndex(o => o.kennung === kennung);
        return i < 0 ? undefined : this.offen.splice(i, 1)[0];
    }

    /** Behält von den offenen Änderungen, was sich auf den heutigen Bestand oder einen eigenen neuen bezieht. */
    private verwirfVeraltetes(): boolean {
        const angekommen = this.offen.findIndex(o => o.typ === 'ersetzen' && o.bestand === this.bestand);
        this.offen.splice(0, angekommen + 1);
        const vorher = this.offen.length;
        let gilt = this.bestand;
        this.offen = this.offen.filter(o => {
            if (o.typ === 'ersetzen') gilt = o.bestand;
            return o.typ !== 'aenderung' || o.bestand === gilt;
        });
        return this.offen.length < vorher;
    }

    private behalteNurOffeneSchritte() {
        const offen = new Set(this.offen.map(o => o.kennung));
        this.zurueck = this.zurueck.filter(s => offen.has(s.kennung));
        this.vor = this.vor.filter(s => offen.has(s.kennung));
    }

    /** Ändert den Schritt mit dieser Kennung; meldet `aendere` `false`, fällt er weg. */
    private aendereSchritt(kennung: string, aendere: (s: Schritt) => boolean) {
        for (const stapel of [this.zurueck, this.vor]) {
            const i = stapel.findIndex(s => s.kennung === kennung);
            if (i >= 0 && !aendere(stapel[i])) stapel.splice(i, 1);
        }
    }

    // ── Bildschirm ────────────────────────────────────────────────────────────

    private zeige() {
        let soll = kopie(this.basis);
        for (const o of this.offen) {
            if (o.typ === 'ersetzen') soll = kopie(o.dokument);
            else if (o.typ === 'aenderung') wendeAn(soll, o.sanft ? wasNochGilt(soll, o.teile) : o.teile);
        }
        const teile = unterschied(this.gezeigt, soll);
        if (teile.length === 0) return;
        this.gezeigt = soll;
        this.buehne.zeige(soll, teile);
    }
}

type OhneKennung<T> = T extends unknown ? Omit<T, 'kennung'> : never;
