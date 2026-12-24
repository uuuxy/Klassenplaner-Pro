import type { DomainState } from '../lib/state/domain.svelte';
import type { Anschluss, Vorgang } from '../lib/state/anschluss';
import type { Student } from '../lib/types';
import { uiState } from '../lib/state/ui.svelte';
import { toastState, type ToastType } from '../lib/toast.svelte';
import { mehrzahl } from '../lib/utils/stringUtils';
import { Abgleich, neueKennung, type Ruecknahme } from './abgleich';
import type { Teil } from './dokument';
import type { Marke, Markenart, Nachricht } from './leitung';
import { getan, type Benennung, type Person } from './verlaufstext';
import { liesZustand, zeigeZustand } from './zustand';

/** Der Rahmen um ein Kind. `eben` gibt es nur im Fenster: Es verblasst, wenn jemand etwas geändert hat. */
export interface Zeichen {
    art: Markenart | 'eben';
    p: number;
    text: string;
}

type Eingang<T extends Nachricht['typ']> = Extract<Nachricht, { typ: T }>;

/** So lange leuchtet nach, was jemand anders gerade geändert hat. */
const LEUCHTET = 4000;
/** Bis zu so vielen Kindern leuchtet jedes auf. Darüber steht ein Satz am Rand, sonst blinkte alles. */
const EINZELN = 3;
/** Ein kurzer Aussetzer soll niemanden aufhalten. Erst danach steht die Oberfläche still. */
const AUSSETZER = 1500;

const RANG: Zeichen['art'][] = ['waehlt', 'bearbeitet', 'eben', 'zieht'];

/** Verbindet dieses Fenster mit allen, die am selben Plan arbeiten. Siehe Anschluss und Abgleich. */
export class Mitarbeit implements Anschluss {
    readonly fenster = neueKennung();
    readonly Kopf: Anschluss['Kopf'];
    readonly Marke: Anschluss['Marke'];

    /** Der erste Stand ist da; vorher gibt es nichts zu zeigen. */
    geladen = $state(false);
    unterbrochen = $state(false);
    darfEinteilen = $state(false);
    personen = $state.raw<Person[]>([]);
    ich = $state(-1);
    andere = $derived(this.personen.filter(x => x.p !== this.ich));
    kannRueckgaengig = $state(false);
    kannWiederherstellen = $state(false);
    /** Eigene Änderungen, die der Server noch nicht bestätigt hat. */
    unterwegs = $state(false);
    readonly speicherstand = $derived(this.unterbrochen ? 'getrennt' : this.unterwegs ? 'laeuft' : 'fertig');
    /** Zählt jede Änderung am Plan. Der offene Verlauf lädt danach nach. */
    nr = $state(0);
    frage = $state.raw<{ was: string; tu: () => void } | null>(null);
    /** Für Vorleseprogramme, was sonst nur als Farbe zu sehen ist. */
    ansage = $state('');
    /** Auf dem Server liegt eine neuere Fassung des Programms. */
    veraltet = $state(false);

    private marken = $state.raw<Marke[]>([]);
    private eben = $state.raw<ReadonlyMap<number, { p: number }>>(new Map());
    /** Je Kind das Wichtigste, was andere gerade damit tun. */
    readonly zeichen = $derived.by(() => this.sammleZeichen());

    private abgleich: Abgleich;
    private verbunden = false;
    private programm = '';
    private aussetzer: ReturnType<typeof setTimeout> | undefined;
    private bekannte = new Map<number, Person>();
    private eigene: Record<Markenart, string> = { waehlt: '', bearbeitet: '', zieht: '' };
    private wartend: Nachricht[] = [];
    /** Seit der letzten Zusage hat niemand anders etwas geändert, siehe nachRueckfrage. */
    private zugesagt = false;

    /** Der Datenbestand des Programms, den der Server schon kennt. Weicht er ab, ist eine neue Liste da. */
    private bestand: number;
    private geplant = false;
    private vorgang: Vorgang | '' = '';
    private zweig = '';

    constructor(
        private ds: DomainState,
        bausteine: Pick<Anschluss, 'Kopf' | 'Marke'>,
        private schicke: (n: object) => void
    ) {
        this.Kopf = bausteine.Kopf;
        this.Marke = bausteine.Marke;
        this.bestand = ds.datenbestand;
        this.abgleich = new Abgleich(
            {
                lies: () => liesZustand(ds),
                zeige: (dok, teile) => {
                    zeigeZustand(ds, dok, teile);
                    this.bestand = ds.datenbestand;
                    // Verschwindet die Zeile unter dem Mauszeiger, meldet der Browser kein Verlassen.
                    const id = uiState.hoveredStudent?.id;
                    if (teile.some(t => t.b === 'kind' && Number(t.id) === id)) uiState.hoveredStudent = null;
                }
            },
            o => {
                // Ohne Leitung bleibt es offen und geht mit dem nächsten Stand hinaus.
                if (this.verbunden) this.schicke(o);
            }
        );
    }

    // ── Eigene Änderungen ─────────────────────────────────────────────────────

    geaendert() {
        if (!this.geladen || this.geplant) return;
        this.geplant = true;
        queueMicrotask(() => this.verschicke());
    }

    benenne(vorgang: Vorgang, zweig: 'ALL' | 'R' | 'H' = 'ALL') {
        if (this.vorgang) return;
        this.vorgang = vorgang;
        this.zweig = zweig === 'ALL' ? '' : zweig;
    }

    private verschicke() {
        if (!this.geplant) return;
        this.geplant = false;
        const { vorgang, zweig } = this;
        this.vorgang = this.zweig = '';
        if (this.ds.datenbestand !== this.bestand) {
            this.bestand = this.ds.datenbestand;
            this.abgleich.ersetze(vorgang || 'neue-liste');
        } else {
            // Was viele Kinder auf einmal bewegt, lässt aus, was jemand anders währenddessen gesetzt hat.
            this.abgleich.aendere(vorgang, zweig, vorgang !== '');
        }
        this.merkeStand();
        for (const n of this.wartend.splice(0)) this.empfange(n);
    }

    neueId = () => {
        const [a, b] = crypto.getRandomValues(new Uint32Array(2));
        // 48 Bit: Zwei Fenster treffen sich praktisch nie, und die Zahl bleibt in JavaScript genau.
        return (a % 0x10000) * 0x100000000 + b;
    };

    rueckgaengig() {
        this.nimm(() => this.abgleich.rueckgaengig(), 'Aktion rückgängig gemacht.');
    }

    wiederherstellen() {
        this.nimm(() => this.abgleich.wiederherstellen(), 'Aktion wiederhergestellt.');
    }

    private nimm(tu: () => Ruecknahme, getan: string) {
        if (uiState.isLoading) return;
        this.verschicke();
        const ergebnis = tu();
        if (ergebnis === 'getan') toastState.add(getan, 'info', 2000);
        else if (ergebnis === 'teilweise') toastState.add(`${getan} Was andere inzwischen geändert haben, ist geblieben.`, 'info');
        else if (ergebnis === 'ueberholt') toastState.add('Das hat inzwischen jemand anders geändert. Es bleibt, wie es jetzt ist.', 'warning');
        this.merkeStand();
    }

    loescheFuerAlle() {
        this.verschicke();
        this.abgleich.loesche();
        this.vergissKinder();
        this.merkeStand();
    }

    holeDavor(nr: number) {
        this.verschicke();
        this.abgleich.holeDavor(nr);
        this.merkeStand();
    }

    private merkeStand() {
        this.kannRueckgaengig = this.abgleich.zurueck.length > 0;
        this.kannWiederherstellen = this.abgleich.vor.length > 0;
        this.unterwegs = this.abgleich.offen.length > 0;
        this.nr = this.abgleich.nr;
    }

    // ── Rücksicht auf die anderen ─────────────────────────────────────────────

    get werNochDa() {
        const namen = this.andere.map(x => x.name);
        if (namen.length === 0) return '';
        const letzter = namen.pop();
        return namen.length === 0
            ? `${letzter} arbeitet gerade mit.`
            : `${namen.join(', ')} und ${letzter} arbeiten gerade mit.`;
    }

    /**
     * Wer mehrmals hintereinander würfelt, wird nur beim ersten Mal gefragt. Die nächste Frage kommt,
     * sobald jemand anders etwas geändert hat oder dazukommt: Erst dann gibt es wieder etwas zu verlieren.
     */
    nachRueckfrage(was: string, tu: () => void) {
        if (this.andere.length === 0 || this.zugesagt) return tu();
        this.frage = { was, tu };
    }

    beantworte(ja: boolean) {
        const { frage } = this;
        this.frage = null;
        if (!frage || !ja) return;
        this.zugesagt = true;
        frage.tu();
    }

    /** Zeigt den anderen, was dieses Fenster mit einem Kind tut; `null` hört damit auf. */
    markiere(art: Markenart, id: number | null | undefined) {
        const kind = id == null ? '' : String(id);
        if (this.eigene[art] === kind) return;
        this.eigene[art] = kind;
        if (this.verbunden) this.schicke({ typ: 'marke', art, kind });
    }

    greife(kind: Student) {
        if (!this.istFrei(kind)) return false;
        this.markiere('zieht', kind.id);
        return true;
    }

    lassLos() {
        // Erst die Änderung, dann loslassen: Sonst könnte in der Lücke jemand anders zugreifen.
        this.verschicke();
        this.markiere('zieht', null);
    }

    istFrei(kind: Student) {
        const griff = this.marken.find(m => m.art === 'zieht' && m.fenster !== this.fenster && Number(m.kind) === kind.id);
        if (griff) this.meldeBesetzt(this.nameVon(griff.p));
        return !griff;
    }

    private meldeBesetzt(name: string) {
        this.melde(`${name} verschiebt dieses Kind gerade.`, 'warning');
    }

    private sammleZeichen(): ReadonlyMap<number, Zeichen> {
        const je = new Map<number, Zeichen>();
        const setze = (kind: number, neu: Zeichen) => {
            const bisher = je.get(kind);
            if (!bisher || RANG.indexOf(neu.art) > RANG.indexOf(bisher.art)) je.set(kind, neu);
        };
        for (const { fenster, p, kind, art } of this.marken) {
            if (fenster === this.fenster) continue;
            const name = this.nameVon(p);
            const text = { waehlt: name, bearbeitet: `${name} bearbeitet`, zieht: `${name} verschiebt` }[art];
            setze(Number(kind), { art, p, text });
        }
        for (const [kind, { p }] of this.eben) setze(kind, { art: 'eben', p, text: `eben von ${this.nameVon(p)}` });
        return je;
    }

    // ── Vom Server ────────────────────────────────────────────────────────────

    getrennt() {
        this.verbunden = false;
        this.aussetzer ??= setTimeout(() => (this.unterbrochen = true), AUSSETZER);
    }

    empfange(n: Nachricht) {
        // Zwischen Klick und Ergebnis rechnet das Würfeln einen Augenblick. Nach einer neuen Liste
        // stehen dann schon andere Kinder da, von denen der Server noch nichts weiß.
        if (this.geladen && uiState.isLoading) {
            this.wartend.push(n);
            return;
        }
        this.verarbeite(n);
        this.merkeStand();
    }

    private verarbeite(n: Nachricht) {
        switch (n.typ) {
            case 'stand': return this.empfangeStand(n);
            case 'anwesend': return this.merkePersonen(n.personen);
            case 'marken': this.marken = n.marken; return;
            case 'aenderung': return this.empfangeAenderung(n);
            case 'ersetzt': return this.empfangeErsatz(n);
            case 'schon': return this.abgleich.empfangeSchon(n.kennung);
            case 'abgelehnt': {
                const { eigene } = this.abgleich.empfangeAblehnung(n.kennung);
                // Die eigene neue Liste war schon zu sehen und ist wieder weg.
                if (eigene?.typ === 'ersetzen') this.vergissKinder();
                return this.melde(n.grund, 'warning');
            }
            case 'besetzt':
                this.eigene.zieht = '';
                return this.meldeBesetzt(n.name);
            case 'rechte':
                this.darfEinteilen = n.einteilen;
                return this.melde(n.einteilen ? 'Du darfst diesen Jahrgang jetzt einteilen.' : 'Die Einteilung kannst du jetzt nur noch ansehen.');
        }
    }

    private empfangeStand(n: Eingang<'stand'>) {
        clearTimeout(this.aussetzer);
        this.aussetzer = undefined;
        this.unterbrochen = false;
        this.verbunden = true;
        this.veraltet ||= this.programm !== '' && n.programm !== this.programm;
        this.programm = n.programm;
        this.ich = n.p;
        this.darfEinteilen = n.einteilen;
        this.merkePersonen(n.personen);
        this.marken = n.marken;
        const andereListe = this.geladen && n.bestand !== this.abgleich.bestand;
        const { verworfen } = this.abgleich.empfangeStand(n);
        if (andereListe) this.vergissKinder();
        if (verworfen) this.melde('Der Plan wurde inzwischen durch eine neue Liste ersetzt. Deine letzte Änderung galt noch der alten.', 'warning');
        this.geladen = true;
        // Der Server kennt nur, was über diese Leitung kam.
        for (const [art, kind] of Object.entries(this.eigene)) {
            if (kind) this.schicke({ typ: 'marke', art, kind });
        }
    }

    private empfangeAenderung(n: Eingang<'aenderung'>) {
        const { eigene } = this.abgleich.empfangeAenderung(n);
        if (eigene) {
            if (n.uebergangen > 0) this.melde('Was jemand anders gerade selbst geändert hat, ist geblieben.');
            return;
        }
        if (n.fenster === this.fenster) return;
        if (n.p !== this.ich) this.zugesagt = false;

        const name = this.nameVon(n.p);
        const kinder = [...new Set(n.teile.filter(t => t.b === 'kind').map(t => Number(t.id)))];
        const einSchritt = n.art === '' || n.art === 'zurueck' || n.art === 'vor';
        if (!einSchritt || kinder.length > EINZELN) {
            this.melde(`${name} hat ${getan(n.art, n.zweig, this.benennung) || `${mehrzahl(kinder.length, 'Kind', 'Kinder')} geändert`}.`);
        } else if (kinder.length > 0) {
            this.lassLeuchten(kinder, n.p);
            this.ansage = this.beschreibe(name, kinder[0], n.teile);
        }
    }

    private beschreibe(name: string, kind: number, teile: Teil[]) {
        const s = this.ds.rawStudentsData.find(x => x.id === kind);
        const platz = teile.find(t => Number(t.id) === kind && t.f === 'zugewiesenZu')?.neu;
        if (!s) return `${name} hat ein Kind aus der Liste genommen.`;
        return platz
            ? `${name} hat ${s.fullname} nach ${this.ds.anzeigeName(String(platz))} verschoben.`
            : `${name} hat ${s.fullname} geändert.`;
    }

    private empfangeErsatz(n: Eingang<'ersetzt'>) {
        const { eigene } = this.abgleich.empfangeErsatz(n);
        // Die eigene Liste ist längst zu sehen, vielleicht ist darin schon ein Kind ausgewählt.
        if (eigene?.typ !== 'ersetzen') this.vergissKinder();
        if (!eigene) {
            if (n.p !== this.ich) this.zugesagt = false;
            this.melde(`${this.nameVon(n.p)} hat ${getan(n.art, '', this.benennung)}.`);
        } else if (n.art === 'loeschen') this.melde('Der Plan ist für alle gelöscht.');
        else if (n.art === 'davor') this.melde('Der frühere Plan ist wieder da, für alle.');
    }

    /** Nach einer neuen Liste tragen dieselben Nummern andere Kinder. */
    private vergissKinder() {
        uiState.gewaehltId = null;
        uiState.hoveredStudent = null;
        uiState.searchHighlightedStudentId = null;
        this.eben = new Map();
        if (uiState.isEditorOpen && uiState.editingId !== null) uiState.closeEditor();
    }

    private merkePersonen(personen: Person[]) {
        // Kommt jemand dazu, weiß die Person noch nichts von einer früheren Zusage.
        if (personen.some(neu => !this.personen.some(x => x.p === neu.p))) this.zugesagt = false;
        this.personen = personen;
        for (const x of personen) this.bekannte.set(x.p, x);
    }

    private nameVon(p: number) {
        return this.bekannte.get(p)?.name ?? 'Jemand anders';
    }

    private lassLeuchten(kinder: number[], p: number) {
        const schein = { p };
        this.eben = new Map([...this.eben, ...kinder.map(k => [k, schein] as const)]);
        // Nur den eigenen Schein löschen: Inzwischen kann dasselbe Kind wieder aufgeleuchtet sein.
        setTimeout(() => (this.eben = new Map([...this.eben].filter(([, x]) => x !== schein))), LEUCHTET);
    }

    /** Dieselbe Meldung steht nur einmal da, auch wenn jemand zehnmal hintereinander würfelt. */
    private melde(text: string, art: ToastType = 'info') {
        toastState.toasts = toastState.toasts.filter(t => t.message !== text);
        toastState.add(text, art, art === 'warning' ? 8000 : 5000);
    }

    get benennung(): Benennung {
        const j5 = this.ds.selectedProfile?.id === 'j5';
        return {
            klasse: k => this.ds.anzeigeName(k),
            zweig: j5 ? { R: 'Gymnasium', H: 'Förderklasse' } : { R: 'Realschule', H: 'Hauptschule' }
        };
    }
}
