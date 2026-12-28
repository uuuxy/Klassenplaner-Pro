import { enthaelt, inWorte } from '../suche';
import type { Student } from '../types';

export const BOARD_ANSICHTEN = ['uebersicht', 'ausfuehrlich', 'kompakt'] as const;
export type BoardAnsicht = (typeof BOARD_ANSICHTEN)[number];

export class UIState {
    searchQuery = $state('');
    /** Was gesucht wird, in einzelnen Worten. Leer, solange niemand sucht. */
    suchworte = $derived(inWorte(this.searchQuery));
    /** Ist dieser Name gemeint? Ohne Suche sind es alle. */
    passt = (name: string) => enthaelt(name, this.suchworte);
    activeTab = $state<'R' | 'H'>('R');
    hoveredStudent = $state<Student | null>(null);
    currentView = $state<'board' | 'dashboard'>('board');
    searchHighlightedStudentId = $state<number | null>(null);

    isEditorOpen = $state(false);
    /** Nummer des Kindes, das im Fenster offen ist; `null` = dort entsteht ein neues. */
    editingId = $state<number | null>(null);

    /**
     * Einklappbares Panel mit den Verteilungs-Einstellungen (Wunsch-Priorität,
     * Mix-Kriterien, IB-Aufteilung, Klassenzahl). Standardmässig zu: das sind
     * Einstellungen, die einmal pro Jahrgang gesetzt werden, keine Tagesaktionen.
     */
    showDistributionSettings = $state(false);

    /**
     * Live-Analyse als Seitenpanel neben dem Board (nur auf breiten Bildschirmen).
     * Zeigt beim Ziehen eines Schülers sofort, wie sich die Quoten ändern.
     */
    showStatsPane = $state(false);

    /**
     * Wie das Board die Klassen zeigt.
     *
     *  - `uebersicht`: alle Klassen nebeneinander, eine Zeile je Kind; Einzelheiten nur für
     *    das angeklickte Kind. Zum Prüfen und Nachbessern, deshalb der Standard.
     *  - `ausfuehrlich`: Karten mit Wünschen und Trennungen. Bei einem vollen Jahrgang rund
     *    6.700 Pixel hoch, von 133 Kindern sind dann 7 gleichzeitig zu sehen.
     *  - `kompakt`: die breiten Spalten, aber eine Zeile je Kind.
     *
     * Liegt bewusst im UI-Zustand und nicht in der Projektdatei: Die Einstellung gehört
     * zum Gerät, nicht zum Jahrgang. Am Schreibtisch die Übersicht, am Smartboard die
     * Karten – bei derselben Datei.
     */
    boardAnsicht = $state<BoardAnsicht>('uebersicht');

    /** Dieses Kind soll gelöscht werden, die Rückfrage dazu steht offen. */
    zuLoeschen = $state.raw<Student | null>(null);

    /** In der Übersicht angeklicktes Kind; seine Einzelheiten stehen in der Seitenspalte. */
    gewaehltId = $state<number | null>(null);

    /**
     * Dunkelmodus. Wie die Board-Ansicht eine Geräteeinstellung, deshalb im
     * localStorage statt in der Projektdatei. Ohne gespeicherte Wahl gilt die
     * Systemeinstellung. Umgesetzt als Klasse auf <html>, die in app.css den
     * zweiten Wertesatz der Farbvariablen einschaltet; der Druck bleibt hell.
     */
    dunkel = $state(false);
    private static readonly DUNKEL_SCHLUESSEL = 'klassenplaner_dunkel';

    /** Beim Start aufrufen – liest die Wahl und wendet sie auf das Dokument an. */
    dunkelmodusInitialisieren() {
        if (typeof window === 'undefined') return;
        let wahl: boolean;
        try {
            const gespeichert = localStorage.getItem(UIState.DUNKEL_SCHLUESSEL);
            wahl = gespeichert !== null
                ? gespeichert === '1'
                : window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
        } catch {
            wahl = false;
        }
        this.setzeDunkel(wahl, false);
    }

    setzeDunkel(an: boolean, speichern = true) {
        this.dunkel = an;
        if (typeof document !== 'undefined') {
            document.documentElement.classList.toggle('dark', an);
        }
        if (!speichern) return;
        try {
            localStorage.setItem(UIState.DUNKEL_SCHLUESSEL, an ? '1' : '0');
        } catch {
            // Privater Modus o.ä.: Die Wahl gilt dann nur für diese Sitzung.
        }
    }

    /**
     * Ein anderes Fenster hat den Plan geändert. Dieses hier zeigt einen alten Stand und
     * speichert nicht mehr, bis es neu geladen wird (siehe pruefeAnderesFenster).
     */
    angehalten = $state(false);

    /** Der Browser nimmt den Plan nicht an – er steht dann nur in diesem Fenster. */
    speicherGestoert = $state(false);

    isLoading = $state(false);
    loadingMessage = $state('');

    // W4-Fix: Timer-Handles als Instanzfelder, um Race Conditions durch akkumulierende
    // Timeouts bei schnell aufeinanderfolgenden scrollToStudent()-Aufrufen zu verhindern.
    private _highlightTimer: ReturnType<typeof setTimeout> | null = null;
    private _scrollTimer: ReturnType<typeof setTimeout> | null = null;

    /** Öffnet die Auswertung an der Stelle, an der die Hinweise stehen. */
    zeigeHinweise() {
        this.currentView = 'dashboard';
        // Erst muss die Auswertung dastehen.
        setTimeout(() => document.getElementById('hinweise')?.scrollIntoView({ behavior: 'smooth' }), 50);
    }

    openEditor(student?: Student) {
        this.editingId = student?.id ?? null;
        this.isEditorOpen = true;
    }

    closeEditor() {
        this.isEditorOpen = false;
        this.editingId = null;
    }

    scrollToStudent(student: Student) {
        if (typeof document === 'undefined') return;
        
        const targetTab = student.schulform === 'R' ? 'R' : 'H';
        const needsTabOrViewChange = this.currentView !== 'board' || this.activeTab !== targetTab;

        if (this.currentView !== 'board') {
            this.currentView = 'board';
        }

        if (this.activeTab !== targetTab) {
            this.activeTab = targetTab;
        }

        // Laufende Timers canceln, bevor neue gestartet werden.
        if (this._highlightTimer !== null) clearTimeout(this._highlightTimer);
        if (this._scrollTimer !== null) clearTimeout(this._scrollTimer);

        this.searchHighlightedStudentId = student.id;
        this.gewaehltId = student.id;

        this._highlightTimer = setTimeout(() => {
            if (this.searchHighlightedStudentId === student.id) {
                this.searchHighlightedStudentId = null;
            }
            this._highlightTimer = null;
        }, 2000);

        const performScroll = () => {
            if (this.searchHighlightedStudentId !== student.id) return;
            const cardEl = document.getElementById(`student-card-${student.id}`);
            if (cardEl) {
                cardEl.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
            }
        };

        if (needsTabOrViewChange) {
            // Wenn sich Tab/View ändert, kurz warten bis Svelte den DOM aufgebaut hat (100ms ist vollkommen ausreichend)
            this._scrollTimer = setTimeout(() => {
                performScroll();
                this._scrollTimer = null;
            }, 100);
        } else {
            // Sonst sofort scrollen!
            performScroll();
        }
    }
}

export const uiState = new UIState();
