import type { Component } from 'svelte';
import type { Student } from '../types';

/** Was geschieht, wenn es mehr ist als eine einzelne Änderung. Steht so auch im Verlauf. */
export type Vorgang = 'wuerfeln' | 'wurf' | 'liste' | 'neue-liste' | 'projekt' | 'abschliessen' | 'oeffnen';

/**
 * Hier klinkt sich die Serverfassung ein (`src/gemeinsam`), in der mehrere Personen gleichzeitig
 * denselben Plan bearbeiten. In der Einzeldatei ist die Stelle leer: Dort speichert der Browser,
 * und Rückgängig arbeitet mit Schnappschüssen.
 *
 * Ein Schnappschuss taugt nicht für mehrere: Ihn zurückzuholen nähme auch alles zurück, was die
 * anderen seither getan haben.
 */
export interface Anschluss {
    /** Das Sekretariat pflegt die Schülerliste und sieht die Einteilung nur an. */
    readonly darfEinteilen: boolean;
    /** Ob der Server alles hat, was hier geändert wurde. Steht in der Kopfzeile. */
    readonly speicherstand: 'fertig' | 'laeuft' | 'getrennt';
    readonly kannRueckgaengig: boolean;
    readonly kannWiederherstellen: boolean;
    rueckgaengig(): void;
    wiederherstellen(): void;

    /** Der Zustand hat sich geändert. Alle Aufrufe innerhalb einer Aktion zählen als eine Änderung. */
    geaendert(): void;
    /** Benennt die laufende Aktion. Der erste Name bleibt: Eine neue Liste wird auch gewürfelt. */
    benenne(vorgang: Vorgang, zweig?: 'ALL' | 'R' | 'H'): void;
    /** Nummer für ein neues Kind. Weiterzählen ginge schief: Zwei Fenster kämen auf dieselbe. */
    neueId(): number;
    loescheFuerAlle(): void;

    /** Fragt erst nach, wenn andere mitarbeiten. `was` steht als Frage da: „Neu würfeln?“ */
    nachRueckfrage(was: string, tu: () => void): void;
    /** „K. Meier arbeitet gerade mit.“ für Dialoge, die ohnehin fragen; leer, wenn niemand da ist. */
    readonly werNochDa: string;

    /** Hält ein Kind fest, solange es gezogen wird. `false`: Jemand anders hat es, das steht dann da. */
    greife(kind: Student): boolean;
    lassLos(): void;
    /** Dasselbe ohne Festhalten, für Verschieben per Klick. */
    istFrei(kind: Student): boolean;

    /** Bausteine, die nur die Serverfassung hat: wer mitarbeitet, und der farbige Rahmen am Kind. */
    readonly Kopf: Component;
    readonly Marke: Component<{ kind: number }>;
}
