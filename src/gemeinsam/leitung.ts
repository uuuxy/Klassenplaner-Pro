import type { Dokument, Teil } from './dokument';
import type { Person } from './verlaufstext';

/** Was jemand gerade mit einem Kind tut. */
export type Markenart = 'waehlt' | 'bearbeitet' | 'zieht';

export interface Marke {
    fenster: string;
    p: number;
    kind: string;
    art: Markenart;
}

/** Was der Server schickt, siehe `server/plan.go`. Leere Bereiche des Dokuments lässt er weg. */
export type Nachricht =
    | { typ: 'puls' }
    | {
        typ: 'stand'; nr: number; bestand: string; dokument: Partial<Dokument>; p: number; einteilen: boolean;
        personen: Person[]; marken: Marke[]; programm: string;
    }
    | { typ: 'anwesend'; personen: Person[] }
    | { typ: 'marken'; marken: Marke[] }
    | { typ: 'besetzt'; kind: string; name: string }
    | {
        typ: 'aenderung'; nr: number; kennung: string; fenster: string; p: number; art: string; zweig: string;
        teile: Teil[]; uebergangen: number;
    }
    | {
        typ: 'ersetzt'; nr: number; kennung: string; fenster: string; p: number; art: string; bestand: string;
        dokument: Partial<Dokument>; davor: boolean;
    }
    | { typ: 'schon'; kennung: string }
    | { typ: 'abgelehnt'; kennung: string; grund: string }
    | { typ: 'rechte'; einteilen: boolean };

/** Millisekunden bis zum nächsten Versuch. Der erste kommt schnell: Oft hat nur das WLAN gewechselt. */
const PAUSEN = [300, 1000, 2000, 5000];

/** Der Server meldet sich alle zehn Sekunden (`pulsTakt`). Bleibt es länger still, ist die Leitung tot. */
const STILLE = 25_000;

export interface Empfang {
    nachricht(n: Nachricht): void;
    /** Die Leitung ist weg. Neue Versuche laufen schon. */
    getrennt(): void;
    /** Der Server lässt dieses Fenster nicht mehr herein: abgemeldet, abgelaufen, keine Rolle. */
    abgewiesen(grund: string): void;
    /** Warum kam keine Leitung zustande? Leer, wenn es sich lohnt, es weiter zu versuchen. */
    frageGrund(): Promise<string>;
}

/** Hält die Leitung zum Server offen und baut sie nach jedem Abriss neu auf. */
export class Leitung {
    private ws: WebSocket | undefined;
    private versuche = 0;
    private wecker: ReturnType<typeof setTimeout> | undefined;
    private wache: ReturnType<typeof setTimeout> | undefined;
    private zu = false;

    constructor(private adresse: string, private empfang: Empfang) {}

    readonly verbinde = () => {
        clearTimeout(this.wecker);
        if (this.zu || this.ws) return;
        const ws = (this.ws = new WebSocket(this.adresse));
        let offen = false;
        const verloren = (grund = '') => {
            if (ws !== this.ws) return;
            this.ws = undefined;
            clearTimeout(this.wache);
            ws.close();
            this.empfang.getrennt();
            void this.wieWeiter(grund, offen);
        };
        const wache = () => {
            clearTimeout(this.wache);
            // Nicht auf das Schließen warten: Bei gezogenem Netzkabel meldet es der Browser erst nach Minuten.
            this.wache = setTimeout(verloren, STILLE);
        };
        wache();
        ws.onmessage = e => {
            if (ws !== this.ws) return;
            wache();
            offen = true;
            this.versuche = 0;
            const n = JSON.parse(e.data) as Nachricht;
            if (n.typ !== 'puls') this.empfang.nachricht(n);
        };
        // 1008: Der Server schließt mit einem Satz für die Person am Bildschirm.
        ws.onclose = e => verloren(e.code === 1008 ? e.reason : '');
    };

    private async wieWeiter(grund: string, warOffen: boolean) {
        // Eine abgelehnte Verbindung sieht für den Browser aus wie ein Server, der nicht läuft.
        if (!grund && !warOffen) grund = await this.empfang.frageGrund();
        if (this.zu || this.ws) return;
        if (grund) {
            this.schliesse();
            this.empfang.abgewiesen(grund);
            return;
        }
        this.wecker = setTimeout(this.verbinde, PAUSEN[Math.min(this.versuche++, PAUSEN.length - 1)]);
    }

    schicke(n: object) {
        if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(n));
    }

    schliesse() {
        this.zu = true;
        clearTimeout(this.wecker);
        clearTimeout(this.wache);
        const ws = this.ws;
        this.ws = undefined;
        ws?.close();
    }
}
