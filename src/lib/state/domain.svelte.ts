import type { Student, Klasse, UndoState, ProjectData, Profile, SchoolFormSettings, Kennzahlen, Wurf } from '../types';
import { kurseNachZweig, PROFILE, zweignamen } from '../profile';
import { toastState } from '../toast.svelte';
import { decodeCSVBuffer, parseCSV, type Spaltennamen, type SpaltenZuordnung } from '../parser/csvParser';
import { resolveStudentName, buildNameIndex } from '../algorithm/nameResolver';
import { cleanName, tryFixUTF8Garbage, generateStudentKey, zaehleAuf } from '../utils/stringUtils';
import { secureRandom } from '../utils/mathUtils';
import { assignUnassignedWithScoring, shuffleAndDistribute } from '../algorithm/distributor';
import { addToMap } from '../algorithm/namensIndex';
import { getEffectiveSize, istSammelklasse, istUeberfuellt } from '../algorithm/klassen';
import { beurteileWunsch, bliebOhneWunsch, type Wunschstand } from '../algorithm/wunschstand';
import { erstelleRahmen } from '../algorithm/bewertung';
import { schlageVor, type Vorschlag } from '../algorithm/vorschlaege';
import { sortByWishDependenciesInSubset } from '../algorithm/wunschgraph';
import { baueKlassenGeruest } from '../algorithm/klassenGeruest';
import { vergleicheListen, verschmelzeSchueler } from './schuelerSync';
import {
    saveStateToLocalStorage, loadStateFromLocalStorage, loescheGespeichertenStand, pruefeAnderesFenster,
    importProjectData, exportProjectData
} from '../persistence';
import { uiState } from './ui.svelte';
import type { Anschluss } from './anschluss';

export class DomainState {
    /** In der Serverfassung die Verbindung zu den anderen, in der Einzeldatei leer. */
    anschluss = $state.raw<Anschluss | null>(null);

    rawStudentsData = $state<Student[]>([]);
    klassen = $state<Klasse[]>([]);
    unmatchedWishes = $state<string[]>([]);
    undoStack = $state<UndoState[]>([]);
    /**
     * Gegenstück zum Undo-Stapel. Ohne ihn war ein Druck zu viel auf Strg+Z
     * endgültig – in einem Werkzeug, dessen Kern das behutsame Nachbessern von
     * Hand ist, geht so echte Arbeit verloren.
     */
    redoStack = $state<UndoState[]>([]);

    selectedProfile = $state<Profile | null>(null);
    /** Wie die beiden Zweige in diesem Jahrgang heißen. */
    zweige = $derived(zweignamen(this.selectedProfile?.id));
    defaultMaxGym = $state(30);
    defaultMaxFoe = $state(23);

    private fertig = $state(false);

    /**
     * Der Plan ist fertig: Bis ihn jemand wieder öffnet, bleibt alles, wie es ist, die Schülerliste, die Klassen und
     * die Einstellungen. Ansehen, Drucken und Ausgeben geht weiter. Ein leerer Plan ist es nie, ebenso in
     * dokument.go: Für ihn gibt es keinen Knopf zum Öffnen, und es ließe sich nie wieder eine Liste laden.
     */
    get abgeschlossen() {
        return this.fertig && this.rawStudentsData.length > 0;
    }

    set abgeschlossen(ja: boolean) {
        this.fertig = ja;
    }

    get canUndo() {
        return !this.abgeschlossen && (this.anschluss?.kannRueckgaengig ?? this.undoStack.length > 0);
    }

    get canRedo() {
        return !this.abgeschlossen && (this.anschluss?.kannWiederherstellen ?? this.redoStack.length > 0);
    }

    /** Das Recht dazu. Wer es hat, schließt den Plan auch ab und öffnet ihn wieder. */
    get darfEinteilen() {
        return this.anschluss?.darfEinteilen ?? true;
    }

    /** Ob es jetzt auch geht. */
    get kannEinteilen() {
        return this.darfEinteilen && !this.abgeschlossen;
    }

    /** Kein Schritt für Rückgängig: Zurück geht es dort, wo „Abgeschlossen“ steht. */
    setzeAbgeschlossen(ja: boolean) {
        if (ja === this.abgeschlossen) return;
        this.anschluss?.benenne(ja ? 'abschliessen' : 'oeffnen');
        this.abgeschlossen = ja;
        this.saveToLocalStorage();
        toastState.add(ja ? 'Der Plan ist abgeschlossen.' : 'Der Plan lässt sich wieder ändern.', 'info', 3000);
    }

    /**
     * Steht vor jeder Änderung. Die Oberfläche bietet dann zwar nichts mehr an, aber schließt jemand anders den Plan
     * ab, kommt hier noch an, was gerade offen war: ein gezogenes Kind, eine Rückfrage, ein Feld mitten im Tippen.
     */
    private istZu(): boolean {
        if (this.abgeschlossen) toastState.add('Der Plan ist abgeschlossen. Ändern lässt er sich erst, wenn ihn jemand wieder öffnet.', 'warning');
        return this.abgeschlossen;
    }

    /** Für alles, was viele Kinder auf einmal bewegt, siehe Anschluss. */
    nachRueckfrage(was: string, tu: () => void) {
        const wennOffen = () => { if (!this.istZu()) tu(); };
        if (this.anschluss) this.anschluss.nachRueckfrage(was, wennOffen);
        else wennOffen();
    }
    
    numR = $state(3);
    numH = $state(2);
    fspSplitModeR = $state(false);
    fspSplitModeH = $state(false);
    settingsR = $state({
        prioritaetWuensche: 'ausgewogen' as 'ausgewogen' | 'hoch' | 'absolut',
        strengesBkuLimit: true,
        geschlechtAusgleichen: true,
        spanischAusgleichen: true
    });
    settingsH = $state({
        prioritaetWuensche: 'ausgewogen' as 'ausgewogen' | 'hoch' | 'absolut',
        strengesBkuLimit: true,
        geschlechtAusgleichen: true,
        spanischAusgleichen: true
    });
    csvHeaders = $state('');
    csvSeparator = $state(';');
    /** Unter welcher Überschrift der eingelesenen Liste eine Angabe steht. Danach richten sich die Ausgaben. */
    spalten = $state.raw<Spaltennamen>({});
    customCapacities = $state<Record<string, number>>({});

    /**
     * Anzeigenamen der Klassen, z.B. '05G1' -> '5a'.
     *
     * Bewusst eine Abbildung neben dem Schlüssel statt einer Umbenennung: Der
     * interne Name ist Schlüssel in zugewiesenZu, customCapacities, jedem
     * Undo-Schnappschuss und in der Profilklassen-Regel (05G1 = Bläserklasse).
     * Ihn zu ändern hieße, all das mitzuziehen. Der Anzeigename ist dagegen
     * reine Beschriftung – auf Karte, Druck und Export – und sonst nirgends.
     */
    klassenNamen = $state<Record<string, string>>({});

    /**
     * Die letzten Ergebnisse von "Neu würfeln", höchstens WUERFE_JE_ZWEIG je Zweig.
     *
     * Rückgängig genügt zum Vergleichen nicht: Es kennt nur ein Hintereinander, und wer
     * von dort aus weiterarbeitet, verliert den anderen Zweig der Geschichte. Nur für
     * diese Sitzung – gespeichert wird allein der sichtbare Stand.
     */
    wuerfe = $state.raw<Wurf[]>([]);
    /** Nummer des sichtbaren Wurfs je Zweig, 0 = keiner. */
    aktiverWurf = $state<Record<'R' | 'H', number>>({ R: 0, H: 0 });
    private static readonly WUERFE_JE_ZWEIG = 5;
    /**
     * Zählt die geladenen Listen. Rückgängig kann in die vorherige zurückführen; die Würfe
     * gelten dort nicht, denn dieselben laufenden Nummern tragen dann andere Kinder.
     */
    datenbestand = 0;

    /** Was der Benutzer für eine Klasse sieht: vergebener Name, sonst der Schlüssel. */
    anzeigeName(klassenName: string): string {
        return this.klassenNamen[klassenName] || klassenName;
    }

    /** Leerer Name löscht die Beschriftung; der Schlüssel scheint dann wieder durch. */
    benenneKlasse(klassenName: string, neuerName: string) {
        const bereinigt = neuerName.trim();
        if ((this.klassenNamen[klassenName] ?? '') === bereinigt || this.istZu()) return;
        this.saveUndoState();
        if (bereinigt) {
            this.klassenNamen[klassenName] = bereinigt;
        } else {
            delete this.klassenNamen[klassenName];
        }
        this.klassenNamen = { ...this.klassenNamen };
        this.saveToLocalStorage();
    }

    get isDataLoaded() {
        return this.rawStudentsData.length > 0;
    }

    // PERF: O(1)-Nachschlagen statt Array.find() pro Aufruf. Diese Lookups liefen bisher
    // in der Vorlage jeder StudentCard (bis zu ~10× pro Karte) und damit bei jedem
    // Hover/Render über die komplette Schülerliste – bei 300 Schülern O(n²) pro Frame.
    studentByLowerName = $derived.by(() => {
        const map = new Map<string, Student>();
        for (const s of this.rawStudentsData) {
            const key = s.fullname.toLowerCase();
            // find() liefert den ERSTEN Treffer – dieselbe Semantik beibehalten.
            if (!map.has(key)) map.set(key, s);
        }
        return map;
    });

    /** Schlüssel: `<schulform>|<kleingeschriebener Vollname>` – erster Treffer gewinnt. */
    studentByFormAndLowerName = $derived.by(() => {
        const map = new Map<string, Student>();
        for (const s of this.rawStudentsData) {
            const key = s.schulform + '|' + s.fullname.toLowerCase();
            if (!map.has(key)) map.set(key, s);
        }
        return map;
    });

    /** Kleingeschriebener Vollname -> alle Kinder dieses Namens. */
    schuelerNachName = $derived.by(() => {
        const map = new Map<string, Student[]>();
        for (const s of this.rawStudentsData) addToMap(map, s);
        return map;
    });

    /** Stand von W1, W2 und W3 je Schüler-ID. Karte, Übersicht, Druck und Kennzahlen lesen alle hier. */
    wunschstandById = $derived.by(() => new Map(this.rawStudentsData.map(s => [
        s.id,
        [s.w1, s.w2, s.w3].map(w => beurteileWunsch(s, w, this.schuelerNachName, this.selectedProfile?.id))
    ])));

    klassenByName = $derived.by(() => {
        const map = new Map<string, Klasse>();
        for (const k of this.klassen) {
            if (!map.has(k.name)) map.set(k.name, k);
        }
        return map;
    });

    /** Alle Trennungspartner je Schüler-ID (beide Richtungen), einmal statt pro Karte berechnet. */
    separationsById = $derived.by(() => {
        const map = new Map<number, Set<string>>();
        const get = (id: number) => {
            let set = map.get(id);
            if (!set) { set = new Set(); map.set(id, set); }
            return set;
        };
        const byFormAndName = new Map<string, Student[]>();
        for (const s of this.rawStudentsData) {
            const key = s.schulform + '|' + s.fullname.toLowerCase();
            let arr = byFormAndName.get(key);
            if (!arr) { arr = []; byFormAndName.set(key, arr); }
            arr.push(s);
        }
        for (const s of this.rawStudentsData) {
            const own = get(s.id);
            if (s.dn1) own.add(s.dn1);
            if (s.dn2) own.add(s.dn2);
            // Gegenrichtung: wer nennt diesen Schüler als Trennung?
            for (const name of [s.dn1, s.dn2]) {
                if (!name) continue;
                const partners = byFormAndName.get(s.schulform + '|' + name.toLowerCase());
                if (!partners) continue;
                for (const p of partners) {
                    if (p.id !== s.id) get(p.id).add(s.fullname);
                }
            }
        }
        return map;
    });

    constructor() {
        // Will be called when state is initialized
    }

    init() {
        this.loadFromLocalStorage();
    }

    updateClassCapacity(className: string, max: number) {
        if (this.istZu()) return;
        this.saveUndoState();
        this.customCapacities[className] = max;
        const k = this.klassen.find(kl => kl.name === className);
        if (k) {
            k.max = max;
        }
        this.saveToLocalStorage();
    }

    selectProfile(profileId: 'j5' | 'j7' | null) {
        if (profileId === null) {
            this.selectedProfile = null;
            this.saveToLocalStorage();
            return;
        }
        const isJ5 = profileId === 'j5';
        this.selectedProfile = isJ5 ? PROFILE.j5 : PROFILE.j7;
        
        if (isJ5) {
            this.numR = 5;
            this.numH = 4;
            this.defaultMaxGym = 30;
            this.defaultMaxFoe = 23;
        } else {
            this.numR = 3;
            this.numH = 2;
        }
        this.saveToLocalStorage();
    }

    updateDefaultClassCapacity(typ: 'R' | 'H', newMax: number) {
        if (newMax < 1 || this.istZu()) return;
        this.saveUndoState();
        if (typ === 'R') {
            this.defaultMaxGym = newMax;
            this.klassen.forEach(k => {
                // M2-Fix: Klassen mit manuell gesetzter Kapazität nicht überschreiben
                if (k.typ === 'R' && !(k.name in this.customCapacities)) k.max = newMax;
            });
        } else {
            this.defaultMaxFoe = newMax;
            this.klassen.forEach(k => {
                if (k.typ === 'H' && !(k.name in this.customCapacities)) k.max = newMax;
            });
        }
        this.saveToLocalStorage();
    }

    saveToLocalStorage() {
        if (this.anschluss) this.anschluss.geaendert();
        else saveStateToLocalStorage(this, uiState);
    }

    loadFromLocalStorage() {
        return loadStateFromLocalStorage(this, uiState);
    }

    /** Friert den laufenden Stand ein – für beide Richtungen dasselbe Format. */
    private erzeugeSchnappschuss(): UndoState {
        return {
            rawStudentsData: $state.snapshot(this.rawStudentsData),
            klassen: this.klassen.map(k => ({
                name: k.name,
                typ: k.typ,
                max: k.max,
                targetSpan: k.targetSpan
            })),
            numR: this.numR,
            numH: this.numH,
            fspSplitModeR: this.fspSplitModeR,
            fspSplitModeH: this.fspSplitModeH,
            selectedProfile: this.selectedProfile ? $state.snapshot(this.selectedProfile) : null,
            defaultMaxGym: this.defaultMaxGym,
            defaultMaxFoe: this.defaultMaxFoe,
            activeTab: uiState.activeTab,
            currentView: uiState.currentView,
            settingsR: $state.snapshot(this.settingsR),
            settingsH: $state.snapshot(this.settingsH),
            customCapacities: $state.snapshot(this.customCapacities),
            klassenNamen: $state.snapshot(this.klassenNamen),
            aktiverWurf: $state.snapshot(this.aktiverWurf),
            spalten: this.spalten,
            datenbestand: this.datenbestand
        };
    }

    /**
     * Füllt die Klassenlisten aus der Schülerliste neu.
     *
     * Beide müssen DIESELBEN Objekte enthalten. Svelte legt um jedes einfache Objekt, das
     * in einen $state gelangt, eine eigene reaktive Hülle. Kommt ein Schüler über beide
     * Listen hinein, gibt es ihn zweimal, und jede Änderung erreicht nur eine Hälfte:
     * "Klasse fixieren" zeigte so dreissig Schlösser, speicherte keines, und das nächste
     * Würfeln mischte die Klasse durch.
     */
    verknuepfeKlassenMitSchuelern() {
        const klasseNachName = new Map(this.klassen.map(k => [k.name, k]));
        for (const k of this.klassen) k.mitglieder = [];
        for (const s of this.rawStudentsData) {
            if (s.zugewiesenZu) klasseNachName.get(s.zugewiesenZu)?.mitglieder.push(s);
        }
    }

    /** Setzt einen eingefrorenen Stand zurück in den laufenden Zustand. */
    private stelleWiederHer(zustand: UndoState) {
        this.numR = zustand.numR;
        this.numH = zustand.numH;
        this.fspSplitModeR = (zustand as any).fspSplitModeR ?? (zustand as any).fspSplitMode ?? false;
        this.fspSplitModeH = (zustand as any).fspSplitModeH ?? (zustand as any).fspSplitMode ?? false;
        this.selectedProfile = zustand.selectedProfile ?? null;
        this.defaultMaxGym = zustand.defaultMaxGym ?? 30;
        this.defaultMaxFoe = zustand.defaultMaxFoe ?? 23;
        if (zustand.settingsR) this.settingsR = zustand.settingsR;
        if (zustand.settingsH) this.settingsH = zustand.settingsH;
        if (zustand.customCapacities) this.customCapacities = zustand.customCapacities;
        this.klassenNamen = zustand.klassenNamen ?? {};
        this.aktiverWurf = zustand.aktiverWurf ?? { R: 0, H: 0 };
        this.spalten = zustand.spalten ?? {};
        if (zustand.datenbestand !== this.datenbestand) {
            this.verwirfWuerfe();
            this.datenbestand = zustand.datenbestand ?? this.datenbestand;
        }
        uiState.activeTab = zustand.activeTab;
        uiState.currentView = zustand.currentView;

        this.klassen = zustand.klassen.map((k) => ({
            name: k.name,
            typ: k.typ,
            max: k.max,
            targetSpan: k.targetSpan,
            mitglieder: []
        }));

        this.rawStudentsData = zustand.rawStudentsData.map((s) => ({ ...s }));
        this.baueAbgeleitetes();
    }

    /** Nach einem Eingriff in Schülerliste oder Klassen alles neu ableiten, was daran hängt. */
    baueAbgeleitetes() {
        this.verknuepfeKlassenMitSchuelern();

        this.recalculateRelations();
        this.updateStatus();
    }

    saveUndoState() {
        if (this.anschluss) return;
        try {
            if (this.undoStack.length >= 20) {
                this.undoStack.shift();
            }
            this.undoStack.push(this.erzeugeSchnappschuss());
            // Eine neue Aktion macht den Wiederherstellen-Zweig ungültig: Von hier aus
            // führt kein Weg mehr zu den zurückgenommenen Ständen.
            this.redoStack = [];
        } catch (e) {
            console.error('Error saving undo state:', e);
        }
    }

    undo() {
        if (this.istZu()) return;
        if (this.anschluss) return this.anschluss.rueckgaengig();
        if (this.undoStack.length === 0) return;
        const vorheriger = this.undoStack.pop();
        if (!vorheriger) return;
        try {
            // Erst den aktuellen Stand sichern, sonst wäre er nach dem Zurücknehmen weg.
            if (this.redoStack.length >= 20) this.redoStack.shift();
            this.redoStack.push(this.erzeugeSchnappschuss());
            this.stelleWiederHer(vorheriger);
            toastState.add('Aktion rückgängig gemacht.', 'info', 2000);
        } catch (e) {
            console.error('Error restoring undo state:', e);
            toastState.add('Fehler beim Rückgängigmachen.', 'error');
        }
    }

    redo() {
        if (this.istZu()) return;
        if (this.anschluss) return this.anschluss.wiederherstellen();
        if (this.redoStack.length === 0) return;
        const naechster = this.redoStack.pop();
        if (!naechster) return;
        try {
            if (this.undoStack.length >= 20) this.undoStack.shift();
            this.undoStack.push(this.erzeugeSchnappschuss());
            this.stelleWiederHer(naechster);
            toastState.add('Aktion wiederhergestellt.', 'info', 2000);
        } catch (e) {
            console.error('Error restoring redo state:', e);
            toastState.add('Fehler beim Wiederherstellen.', 'error');
        }
    }

    toggleLockClass(klasseName: string) {
        const k = this.klassen.find(kl => kl.name === klasseName);
        if (!k || k.mitglieder.length === 0 || this.istZu()) return;

        this.saveUndoState();
        const allLocked = k.mitglieder.every(s => s.isLocked);
        k.mitglieder.forEach(s => {
            s.isLocked = !allLocked;
        });
        this.saveToLocalStorage();
    }

    addStudent(newStudent: Partial<Student>) {
        if (this.istZu()) return;
        this.saveUndoState();
        const maxId = this.rawStudentsData.reduce((max, s) => Math.max(max, s.id), 0);
        
        const fullname = cleanName(tryFixUTF8Garbage((newStudent.nachname || "") + " " + (newStudent.vorname || "")), false);
        
        const angaben: Student = {
            id: this.anschluss?.neueId() ?? maxId + 1,
            nachname: cleanName(tryFixUTF8Garbage(newStudent.nachname || ""), false),
            vorname: cleanName(tryFixUTF8Garbage(newStudent.vorname || ""), false),
            fullname: fullname,
            geschlecht: newStudent.geschlecht || "M",
            alteKlasse: cleanName(tryFixUTF8Garbage(newStudent.alteKlasse || ""), false),
            w1: "",
            w2: "",
            w3: "",
            dn1: "",
            dn2: "",
            rawW1: cleanName(tryFixUTF8Garbage(newStudent.w1 || "")),
            rawW2: cleanName(tryFixUTF8Garbage(newStudent.w2 || "")),
            rawW3: cleanName(tryFixUTF8Garbage(newStudent.w3 || "")),
            rawDn1: cleanName(tryFixUTF8Garbage(newStudent.dn1 || "")),
            rawDn2: cleanName(tryFixUTF8Garbage(newStudent.dn2 || "")),
            schulform: newStudent.schulform || "R",
            bku: newStudent.bku || false,
            spanisch: newStudent.spanisch || false,
            zugewiesenZu: null,
            isLocked: false,
            hasFSP: newStudent.hasFSP || false,
            grundschule: newStudent.grundschule ? cleanName(tryFixUTF8Garbage(newStudent.grundschule), false) : '',
            schulzweigempfehlung: newStudent.schulzweigempfehlung ? cleanName(tryFixUTF8Garbage(newStudent.schulzweigempfehlung), false) : '',
            customTags: newStudent.customTags || {},
            rawData: {}
        };

        this.rawStudentsData.push(kurseNachZweig(angaben));
        // Ab hier mit dem Eintrag aus dem Zustand weiterarbeiten, nicht mit `angaben` –
        // sonst stünde in der Klasse ein zweites Objekt (siehe verknuepfeKlassenMitSchuelern).
        const student = this.rawStudentsData[this.rawStudentsData.length - 1];


        // Im Dialog gewählte Klasse: eintragen und fixieren, wie beim Ziehen.
        const wunschKlasse = newStudent.zugewiesenZu
            ? this.klassen.find(k => k.name === newStudent.zugewiesenZu && k.typ === student.schulform)
            : undefined;
        if (wunschKlasse) {
            student.zugewiesenZu = wunschKlasse.name;
            student.isLocked = true;
            wunschKlasse.mitglieder.push(student);
        }

        const matchingKlassen = this.klassen.filter(k => k.typ === student.schulform);
        if (!wunschKlasse && matchingKlassen.length > 0 && student.schulform !== 'schwebend' && this.darfEinteilen) {
            assignUnassignedWithScoring(
                [student],
                this.klassen,
                $state.snapshot(this.settingsR),
                $state.snapshot(this.settingsH),
                this.fspSplitModeR,
                this.fspSplitModeH,
                this.selectedProfile?.id || 'j7'
            );
            this.klassen = [...this.klassen];
        }

        this.recalculateRelations();
        this.updateStatus();
        this.saveToLocalStorage();
        
        uiState.scrollToStudent(student);
    }

    updateStudent(id: number, data: Partial<Student>) {
        const index = this.rawStudentsData.findIndex(s => s.id === id);
        if (index === -1) {
            // In der Serverfassung kann das Kind verschwinden, während der Dialog offen ist.
            toastState.add('Dieses Kind steht nicht mehr in der Liste.', 'warning');
            return;
        }
        if (this.istZu()) return;

        this.saveUndoState();
        
        const s = this.rawStudentsData[index];
        
        if (data.nachname !== undefined) s.nachname = cleanName(tryFixUTF8Garbage(data.nachname), false);
        if (data.vorname !== undefined) s.vorname = cleanName(tryFixUTF8Garbage(data.vorname), false);
        
        s.fullname = cleanName(s.nachname + " " + s.vorname, false);
        
        if (data.geschlecht !== undefined) {
            s.geschlecht = data.geschlecht;
            // Jetzt hat es jemand eingetragen oder bestätigt. Nicht `undefined`: Leeren lässt der Server das Feld nicht.
            if (s.geschlechtGeraten) s.geschlechtGeraten = false;
        }
        if (data.alteKlasse !== undefined) s.alteKlasse = cleanName(tryFixUTF8Garbage(data.alteKlasse), false);
        if (data.w1 !== undefined) { s.rawW1 = cleanName(tryFixUTF8Garbage(data.w1)); s.w1 = ""; }
        if (data.w2 !== undefined) { s.rawW2 = cleanName(tryFixUTF8Garbage(data.w2)); s.w2 = ""; }
        if (data.w3 !== undefined) { s.rawW3 = cleanName(tryFixUTF8Garbage(data.w3)); s.w3 = ""; }
        if (data.dn1 !== undefined) { s.rawDn1 = cleanName(tryFixUTF8Garbage(data.dn1)); s.dn1 = ""; }
        if (data.dn2 !== undefined) { s.rawDn2 = cleanName(tryFixUTF8Garbage(data.dn2)); s.dn2 = ""; }
        if (data.bku !== undefined) s.bku = data.bku;
        if (data.spanisch !== undefined) s.spanisch = data.spanisch;
        if (data.hasFSP !== undefined) s.hasFSP = data.hasFSP;
        if (data.grundschule !== undefined) s.grundschule = cleanName(tryFixUTF8Garbage(data.grundschule), false);
        if (data.schulzweigempfehlung !== undefined) s.schulzweigempfehlung = cleanName(tryFixUTF8Garbage(data.schulzweigempfehlung), false);
        if (data.customTags !== undefined) s.customTags = { ...s.customTags, ...data.customTags };

        const alteSchulform = s.schulform;
        if (data.schulform !== undefined && data.schulform !== s.schulform) {
            const wasAssigned = s.zugewiesenZu !== null;
            if (wasAssigned) {
                const oldK = this.klassen.find(k => k.name === s.zugewiesenZu);
                if (oldK) oldK.mitglieder = oldK.mitglieder.filter(m => m.id !== id);
            }
            s.schulform = data.schulform;
            
            if (s.schulform === 'schwebend') {
                s.zugewiesenZu = null;
            } else if (wasAssigned) {
                s.zugewiesenZu = null; // Wird unten durch Instant Allocation neu verteilt
            }
        } else if (data.schulform !== undefined) {
            s.schulform = data.schulform;
        }

        kurseNachZweig(s); // erst nach dem Wechsel des Zweigs

        // Klassenzuweisung aus dem Dialog. Der Dialog schickt das Formular
        // vollständig, also auch ein unverändertes zugewiesenZu. Nach einem
        // Schulformwechsel passt das alte Ziel nicht mehr zum Zweig – es wird
        // verworfen, sonst hinge der Schüler in der alten Klasse (so geschehen).
        const ziel = data.zugewiesenZu ? this.klassen.find(k => k.name === data.zugewiesenZu) : undefined;
        const zielPasst = !!ziel && ziel.typ === s.schulform;
        const entferneAusAlterKlasse = () => {
            const oldK = this.klassen.find(k => k.name === s.zugewiesenZu);
            if (oldK) oldK.mitglieder = oldK.mitglieder.filter(m => m.id !== id);
        };
        if (data.zugewiesenZu === null && s.zugewiesenZu) {
            // "Automatisch": Fixierung lösen, unten sofort neu verteilen.
            entferneAusAlterKlasse();
            s.zugewiesenZu = null;
            s.isLocked = false;
        } else if (zielPasst && ziel.name !== s.zugewiesenZu) {
            // Von Hand gesetzt – fixieren, wie das Ziehen es tut, sonst würfelt
            // der nächste Durchlauf die Entscheidung wieder weg.
            entferneAusAlterKlasse();
            s.zugewiesenZu = ziel.name;
            s.isLocked = true;
            if (!ziel.mitglieder.some(m => m.id === id)) ziel.mitglieder.push(s);
        } else if (ziel && !zielPasst && alteSchulform === s.schulform) {
            // Nur bei bewusster Wahl warnen – nach einem Zweigwechsel ist das
            // mitgeschickte alte Ziel kein Benutzerfehler.
            toastState.add(`Schulform-Konflikt: ${s.fullname} kann nicht in ${this.anzeigeName(ziel.name)} eingetragen werden.`, 'error');
        }

        if (s.zugewiesenZu) {
            const k = this.klassen.find(kl => kl.name === s.zugewiesenZu);
            if (k) {
                const idx = k.mitglieder.findIndex(m => m.id === id);
                if (idx !== -1) k.mitglieder[idx] = s;
            }
        }

        // Automatische Einzel-Zuweisung (Instant Allocation)
        if (s.zugewiesenZu === null && s.schulform !== 'schwebend' && this.darfEinteilen) {
            const matchingKlassen = this.klassen.filter(k => k.typ === s.schulform);
            if (matchingKlassen.length > 0) {
                assignUnassignedWithScoring(
                    [s],
                    this.klassen,
                    $state.snapshot(this.settingsR),
                    $state.snapshot(this.settingsH),
                    this.fspSplitModeR,
                    this.fspSplitModeH,
                    this.selectedProfile?.id || 'j7'
                );
                this.klassen = [...this.klassen];
            }
        }

        this.recalculateRelations();
        this.updateStatus();
        this.saveToLocalStorage();
    }

    deleteStudent(id: number) {
        const index = this.rawStudentsData.findIndex(s => s.id === id);
        if (index === -1 || this.istZu()) return;
        
        this.saveUndoState();
        const s = this.rawStudentsData[index];
        
        if (s.zugewiesenZu) {
            const k = this.klassen.find(kl => kl.name === s.zugewiesenZu);
            if (k) k.mitglieder = k.mitglieder.filter(m => m.id !== id);
        }
        
        this.rawStudentsData.splice(index, 1);
        this.recalculateRelations();
        this.updateStatus();
        this.saveToLocalStorage();
    }

    // --- HELPER FUNCTIONS FOR DERIVED STATE ---
    /** Alle Paare, die trotz Trennung in derselben Klasse sitzen – jedes einmal, beide Zweige. */
    trennungsKonflikte = $derived.by(() => {
        const paare: { s1: Student; s2: Student; klasse: string }[] = [];
        for (const k of this.klassen) {
            k.mitglieder.forEach((s1, i) => {
                const getrennt = this.separationsById.get(s1.id);
                if (!getrennt?.size) return;
                const namen = new Set([...getrennt].map(n => n.toLowerCase()));
                for (const s2 of k.mitglieder.slice(i + 1)) {
                    if (namen.has(s2.fullname.toLowerCase())) paare.push({ s1, s2, klasse: k.name });
                }
            });
        }
        return paare;
    });

    private kinderMitKonflikt = $derived.by(() =>
        new Set(this.trennungsKonflikte.flatMap(({ s1, s2 }) => [s1.id, s2.id]))
    );

    hasConflict(student: Student): boolean {
        return this.kinderMitKonflikt.has(student.id);
    }

    /** Stand von W1, W2 und W3 dieses Kindes; null, wo es keinen Wunsch gibt. */
    wunschstand(student: Student): (Wunschstand | null)[] {
        return this.wunschstandById.get(student.id) ?? [null, null, null];
    }

    /** Sitzt das Kind ohne jedes Wunschkind da, obwohl eines möglich gewesen wäre? */
    istOhneWunsch(student: Student): boolean {
        return !!student.zugewiesenZu && bliebOhneWunsch(this.wunschstand(student));
    }

    /**
     * Gegenseitige Wünsche je Schüler-ID, einmal für alle berechnet.
     *
     * Vorher lief getMutualWishes() pro Aufruf über die komplette Schülerliste und
     * baute dabei für jeden Mitschüler ein neues Wunsch-Array mit toLowerCase(). Da die
     * Statistik die Methode für JEDEN Schüler aufruft, war das O(n²) mit hoher Konstante.
     */
    mutualWishesById = $derived.by(() => {
        const map = new Map<number, string[]>();
        const schluessel = (form: string, name: string) => form + '|' + name.toLowerCase();

        const nachFormUndName = new Map<string, Student[]>();
        for (const s of this.rawStudentsData) {
            const k = schluessel(s.schulform, s.fullname);
            let arr = nachFormUndName.get(k);
            if (!arr) { arr = []; nachFormUndName.set(k, arr); }
            arr.push(s);
        }

        for (const s of this.rawStudentsData) {
            const eigeneWuensche = [s.w1, s.w2, s.w3].filter(Boolean) as string[];
            if (eigeneWuensche.length === 0) continue;
            const sNameLower = s.fullname.toLowerCase();

            for (const wunsch of eigeneWuensche) {
                const kandidaten = nachFormUndName.get(schluessel(s.schulform, wunsch));
                if (!kandidaten) continue;
                for (const t of kandidaten) {
                    if (t.id === s.id) continue;
                    // Gegenseitig, wenn der Gewünschte seinerseits diesen Schüler nennt.
                    const nenntMichZurueck = [t.w1, t.w2, t.w3]
                        .some(w => !!w && w.toLowerCase() === sNameLower);
                    if (!nenntMichZurueck) continue;
                    let liste = map.get(s.id);
                    if (!liste) { liste = []; map.set(s.id, liste); }
                    if (!liste.includes(t.fullname)) liste.push(t.fullname);
                }
            }
        }
        return map;
    });

    getMutualWishes(student: Student): string[] {
        return this.mutualWishesById.get(student.id) ?? [];
    }

    getSeparations(student: Student): string[] {
        const sep = this.separationsById.get(student.id);
        return sep ? Array.from(sep) : [];
    }
    // ------------------------------------------

    kennzahlenFuer(typ: string): Kennzahlen {
        let erfuellt = 0, offen = 0, unerfuellbar = 0, ohneWunsch = 0;
        for (const s of this.rawStudentsData) {
            if (s.schulform !== typ) continue;
            for (const stand of this.wunschstand(s)) {
                if (stand === 'erfuellt') erfuellt++;
                else if (stand === 'offen') offen++;
                else if (stand) unerfuellbar++;
            }
            if (this.istOhneWunsch(s)) ohneWunsch++;
        }
        const erfuellbar = erfuellt + offen;
        return {
            quote: erfuellbar > 0 ? Math.round((erfuellt / erfuellbar) * 100) : 0,
            erfuellt, erfuellbar, unerfuellbar, ohneWunsch,
            konflikte: this.trennungsKonflikte.filter(({ s1 }) => s1.schulform === typ).length,
            ueberfuellt: this.klassen.filter(k => k.typ === typ && this.istUeberfuellt(k)).length
        };
    }

    /** Kennzahlen des Zweigs, der gerade zu sehen ist. */
    kennzahlen = $derived.by(() => this.kennzahlenFuer(uiState.activeTab));

    /** Die 05F1, solange die IB-Kinder der Förderstufe alle dorthin gehören. */
    istSammelklasse = (k: Klasse) => istSammelklasse(k, this.selectedProfile?.id, this.fspSplitModeH);
    istUeberfuellt = (k: Klasse) => istUeberfuellt(k, this.istSammelklasse(k));

    // Klassen, deren effektive Belegung (FSP zählt doppelt) die Kapazität übersteigt.
    overfilledClasses = $derived.by(() =>
        this.klassen
            .filter(k => this.istUeberfuellt(k))
            .map(k => ({ name: k.name, size: getEffectiveSize(k), max: k.max }))
    );

    /** Das in der Übersicht angeklickte Kind. Kinder mit offenem Zweig stehen in beiden Zweigen. */
    gewaehltesKind = $derived.by(() =>
        this.rawStudentsData.find(s =>
            s.id === uiState.gewaehltId && (s.schulform === uiState.activeTab || s.schulform === 'schwebend')
        ) ?? null
    );

    /** Das Kind, dessen Wunsch- und Trennungspartner das Board gerade hervorhebt. */
    bezugskind = $derived.by(() =>
        uiState.hoveredStudent ?? (uiState.boardAnsicht === 'uebersicht' ? this.gewaehltesKind : null)
    );

    /**
     * Trennungspartner des Bezugskindes, kleingeschrieben.
     * Wird EINMAL pro Hover berechnet statt einmal pro sichtbarer Karte.
     */
    private bezugTrennungen = $derived.by(() => {
        const getrennt = this.bezugskind && this.separationsById.get(this.bezugskind.id);
        return new Set([...(getrennt ?? [])].map(name => name.toLowerCase()));
    });

    /** Wie steht dieses Kind zum Bezugskind? Wünsche zählen in beide Richtungen. */
    beziehung(student: Student): 'selbst' | 'trennung' | 'wunsch' | null {
        const bezug = this.bezugskind;
        if (!bezug) return null;
        if (bezug.id === student.id) return 'selbst';
        const name = student.fullname.toLowerCase();
        if (this.bezugTrennungen.has(name)) return 'trennung';
        const nennt = (s: Student, gesucht: string) => [s.w1, s.w2, s.w3].some(w => w?.toLowerCase() === gesucht);
        return nennt(bezug, name) || nennt(student, bezug.fullname.toLowerCase()) ? 'wunsch' : null;
    }

    getStudentSuffix(name: string, preferSchulform?: string): string {
        if (!name) return '';
        const lower = name.toLowerCase();
        // PERF: kein filter() über alle Schüler mehr – diese Methode wird bis zu 5× pro
        // StudentCard direkt in der Vorlage aufgerufen (also bei jedem Render).
        let target = preferSchulform
            ? this.studentByFormAndLowerName.get(preferSchulform + '|' + lower)
            : undefined;
        if (!target) target = this.studentByLowerName.get(lower);
        if (!target) return '';

        const isJ5 = this.selectedProfile?.id === 'j5';
        if (isJ5) {
            const tags: string[] = ((this.selectedProfile?.tags as string[]) ?? [])
                .filter(tag => target.customTags?.[tag]);
            if (target.hasFSP) tags.push('IB');
            if (tags.length === 0) return '';
            return ` (${tags.join(', ')})`;
        }

        let tags: string[] = [];
        const isR = target.schulform === 'R';
        if (target.bku && isR) tags.push('BKU');
        if (target.spanisch && isR) tags.push('S');
        if (target.hasFSP) tags.push('IB');
        
        if (tags.length === 0) return '';
        return ` (${tags.join(', ')})`;
    }

    isUnknownName(name: string): boolean {
        if (!name) return false;
        return !this.studentByLowerName.has(cleanName(name).toLowerCase());
    }

    importProject(data: ProjectData) {
        if (this.istZu()) return;
        this.anschluss?.benenne('projekt');
        importProjectData(this, uiState, data);
        this.verwirfWuerfe();
    }

    exportProject() {
        exportProjectData(this);
    }

    importCSVFromBuffer(buffer: ArrayBuffer, zuordnung?: SpaltenZuordnung) {
        if (this.istZu()) return;
        const text = decodeCSVBuffer(buffer);
        const result = parseCSV(text, this.selectedProfile?.tags || [], zuordnung);
        
        if (result.error) {
            toastState.add(result.error, 'error', 8000);
            return;
        }

        result.warnings.forEach(w => toastState.add(w, 'warning', 10000));

        this.anschluss?.benenne('neue-liste');
        // Ein Erstimport verwirft die Vorgeschichte – beide Richtungen.
        this.undoStack = [];
        this.redoStack = [];
        this.verwirfWuerfe();
        // Mit den neuen Kindern gälte sonst wieder, was der leere Plan noch mitschleppt, und niemand würde verteilt.
        this.abgeschlossen = false;
        this.rawStudentsData = result.students;
        this.csvHeaders = result.csvHeaders;
        this.csvSeparator = result.csvSeparator;
        this.spalten = result.spalten;
        this.fspSplitModeR = false;
        this.fspSplitModeH = false;

        this.recalculateRelations();
        this.shuffleAndDistribute(true);
    }

    /** Kinder des Plans, die auf der neuen Liste fehlen und beim Aktualisieren herausfielen. */
    fehlenAufListe(buffer: ArrayBuffer, zuordnung?: SpaltenZuordnung): Student[] {
        const liste = parseCSV(decodeCSVBuffer(buffer), this.selectedProfile?.tags || [], zuordnung);
        // Eine unlesbare Liste meldet das Aktualisieren selbst und ändert dabei nichts.
        return liste.error ? [] : vergleicheListen(this.rawStudentsData, this.spalten, liste).fehlen;
    }

    smartSyncCSVFromBuffer(buffer: ArrayBuffer, zuordnung?: SpaltenZuordnung) {
        if (this.istZu()) return;
        const text = decodeCSVBuffer(buffer);
        const result = parseCSV(text, this.selectedProfile?.tags || [], zuordnung);
        
        if (result.error) {
            toastState.add(result.error, 'error', 8000);
            return;
        }

        result.warnings.forEach(w => toastState.add(w, 'warning', 10000));

        this.saveUndoState();

        this.anschluss?.benenne('liste');
        const { neu, fehlen } = vergleicheListen(this.rawStudentsData, this.spalten, result);
        // Die Verschmelzungsregeln stehen in schuelerSync.ts.
        this.rawStudentsData = verschmelzeSchueler(this.rawStudentsData, this.spalten, result, this.anschluss?.neueId);
        this.csvHeaders = result.csvHeaders;
        this.csvSeparator = result.csvSeparator;
        this.spalten = result.spalten;

        // Recalculate relations (friend/separation matches)
        this.recalculateRelations();

        // Wer laut neuer Liste in den anderen Zweig gehört, bliebe sonst in seiner alten Klasse sitzen, sogar fixiert.
        for (const k of this.klassen) k.mitglieder = [];
        const ohneKlasse: Student[] = [];
        const gewechselt: Student[] = [];
        for (const s of this.rawStudentsData) {
            if (!s.zugewiesenZu) continue;
            const k = this.klassen.find(kl => kl.name === s.zugewiesenZu);
            if (k && k.typ === s.schulform) {
                k.mitglieder.push(s);
                continue;
            }
            (k ? gewechselt : ohneKlasse).push(s);
            s.zugewiesenZu = null;
            s.isLocked = false;
        }

        // Neue bzw. (nach dem Sync) nicht zugeordnete Schüler in Klassen einsortieren.
        // Bestehende – ggf. manuelle – Zuweisungen bleiben erhalten. Verhindert, dass
        // frisch importierte Schüler trotz gültigem Zweig unverteilt liegen bleiben.
        if (this.klassen.length === 0) {
            this.rebuildKlassenFromData();
        } else {
            const unassigned = this.rawStudentsData.filter(
                s => !s.zugewiesenZu && s.schulform !== 'schwebend' && this.klassen.some(k => k.typ === s.schulform)
            );
            if (unassigned.length > 0 && this.darfEinteilen) {
                assignUnassignedWithScoring(
                    unassigned,
                    this.klassen,
                    $state.snapshot(this.settingsR),
                    $state.snapshot(this.settingsH),
                    this.fspSplitModeR,
                    this.fspSplitModeH,
                    this.selectedProfile?.id || 'j7'
                );
                this.klassen = [...this.klassen];
            }
        }

        this.updateStatus();
        this.saveToLocalStorage();

        if (ohneKlasse.length > 0) {
            toastState.add(
                `Die bisherige Klasse gibt es nicht mehr, deshalb neu verteilt: ${zaehleAuf(ohneKlasse)}.`,
                'warning',
                10000
            );
        }
        if (gewechselt.length > 0) {
            toastState.add(
                `Laut Liste jetzt in einem anderen Zweig, die alte Klasse passt nicht mehr: ${zaehleAuf(gewechselt)}.`,
                'warning',
                10000
            );
        }
        toastState.add([
            'Liste übernommen.',
            neu.length > 0 ? `${neu.length} neu: ${zaehleAuf(neu)}` : 'Kein Kind ist neu.',
            fehlen.length > 0 ? `${fehlen.length} entfernt: ${zaehleAuf(fehlen)}` : 'Keines wurde entfernt.'
        ].join('\n'), 'success', 10000);
    }

    recalculateRelations() {
        // PERF: Index einmal pro Lauf bauen statt pro Auflösung die komplette Liste zu
        // filtern und zu tokenisieren. Vorher O(n²) mit Levenshtein pro Feld – bei 300
        // Schülern mit unscharfen Namen ~450 ms, und das bei JEDER Schüleränderung.
        const index = buildNameIndex(this.rawStudentsData);
        this.rawStudentsData.forEach(s => {
            // Initialisiere raw-Felder für ältere/importierte Projektdaten falls nicht vorhanden
            if (s.rawW1 === undefined) s.rawW1 = s.w1 || "";
            if (s.rawW2 === undefined) s.rawW2 = s.w2 || "";
            if (s.rawW3 === undefined) s.rawW3 = s.w3 || "";
            if (s.rawDn1 === undefined) s.rawDn1 = s.dn1 || "";
            if (s.rawDn2 === undefined) s.rawDn2 = s.dn2 || "";

            s.w1 = s.rawW1 ? resolveStudentName(s.rawW1, this.rawStudentsData, s.schulform, index) : "";
            s.w2 = s.rawW2 ? resolveStudentName(s.rawW2, this.rawStudentsData, s.schulform, index) : "";
            s.w3 = s.rawW3 ? resolveStudentName(s.rawW3, this.rawStudentsData, s.schulform, index) : "";
            s.dn1 = s.rawDn1 ? resolveStudentName(s.rawDn1, this.rawStudentsData, s.schulform, index) : "";
            s.dn2 = s.rawDn2 ? resolveStudentName(s.rawDn2, this.rawStudentsData, s.schulform, index) : "";
        });
    }

    getEffectiveSize(klasse: Klasse) {
        return getEffectiveSize(klasse);
    }

    rebuildKlassenFromData() {
        // Gerüst und Kapazitäten kommen aus derselben Quelle wie beim Verteilen.
        const geruestEingaben = {
            profileId: this.selectedProfile?.id,
            numR: this.numR,
            numH: this.numH,
            schueler: this.rawStudentsData,
            customCapacities: this.customCapacities,
            defaultMaxGym: this.defaultMaxGym,
            defaultMaxFoe: this.defaultMaxFoe
        };
        this.klassen = [
            ...baueKlassenGeruest(geruestEingaben, 'R'),
            ...baueKlassenGeruest(geruestEingaben, 'H')
        ];

        this.recalculateRelations();

        const classMap = new Map<string, Klasse>();
        this.klassen.forEach(k => classMap.set(k.name, k));
        this.rawStudentsData.forEach(s => {
            if (s.zugewiesenZu) {
                const k = classMap.get(s.zugewiesenZu);
                if (k) {
                    k.mitglieder.push(s);
                } else {
                    s.isLocked = false;
                    s.zugewiesenZu = null;
                }
            }
        });

        // Use a temporary array of wrappers for sorting without mutating the student objects
        const unassignedWrappers = this.rawStudentsData
            .filter(s => !s.zugewiesenZu)
            .map(s => ({ s, rnd: secureRandom() }));
            
        unassignedWrappers.sort((a, b) => a.rnd - b.rnd);
        let unassigned = unassignedWrappers.map(w => w.s);

        const nameMap = new Map<string, Student[]>();
        this.rawStudentsData.forEach(s => {
            addToMap(nameMap, s);
        });
        unassigned = sortByWishDependenciesInSubset(unassigned, nameMap);
        assignUnassignedWithScoring(
            unassigned,
            this.klassen,
            $state.snapshot(this.settingsR),
            $state.snapshot(this.settingsH),
            this.fspSplitModeR,
            this.fspSplitModeH,
            this.selectedProfile?.id || 'j7'
        );

        this.updateStatus();
    }

    shuffleAndDistribute(regenerateRandom: boolean = false, scope: 'ALL' | 'R' | 'H' = 'ALL', skipUndoState: boolean = false) {
        if (this.istZu()) return;
        uiState.isLoading = true;
        uiState.loadingMessage = 'Klassen werden berechnet...';

        setTimeout(() => {
            try {
                this.anschluss?.benenne('wuerfeln', scope);
                const zweige = (['R', 'H'] as const).filter(typ => scope === 'ALL' || scope === typ);
                zweige.forEach(typ => this.merkeAktivenWurf(typ));

                // Als einfache Objekte übergeben: Die Verteilung liest jedes Kind
                // zehntausendfach, und durch die reaktive Hülle dauert jedes Lesen länger.
                const result = shuffleAndDistribute($state.snapshot(this.rawStudentsData), $state.snapshot(this.klassen), {
                    numR: this.numR,
                    numH: this.numH,
                    settingsR: $state.snapshot(this.settingsR),
                    settingsH: $state.snapshot(this.settingsH),
                    fspSplitModeR: this.fspSplitModeR,
                    fspSplitModeH: this.fspSplitModeH,
                    customCapacities: $state.snapshot(this.customCapacities),
                    scope,
                    regenerateRandom,
                    profile: this.selectedProfile?.id || 'j7',
                    defaultMaxGym: this.defaultMaxGym,
                    defaultMaxFoe: this.defaultMaxFoe
                });

                // Erst jetzt: Scheitert die Berechnung, bliebe sonst ein Schritt ohne Wirkung.
                // skipUndoState: Aufrufer wie changeClassCount()/unlockAllStudents() haben
                // bereits einen Undo-Punkt gesetzt. Ohne das Flag landeten zwei Einträge im
                // Stack und der Nutzer musste zweimal auf "Rückgängig" drücken.
                if (!skipUndoState) this.saveUndoState();

                this.klassen = result.klassen;
                this.rawStudentsData = result.students;
                this.verknuepfeKlassenMitSchuelern();
                zweige.forEach(typ => this.merkeNeuenWurf(typ));

                this.updateStatus();
            } catch (e) {
                console.error('Fehler beim Berechnen der Klassen:', e);
                toastState.add(
                    'Die Klassen konnten nicht neu berechnet werden. Deine bisherige Einteilung ist noch da. ' +
                    'Sichere sie im Menü über „Plan als Datei sichern“, lade die Seite neu und versuche es noch einmal.',
                    'error',
                    0
                );
                // Was bis dahin schon anders war, etwa die Klassenzahl, erfahren die anderen trotzdem.
                this.anschluss?.geaendert();
            } finally {
                uiState.isLoading = false;
            }
        }, 50);
    }

    updateStatus() {
        const unmatched = new Set<string>();
        this.rawStudentsData.forEach(s => {
            [s.w1, s.w2, s.w3, s.dn1, s.dn2].filter(x => x).forEach(name => {
                if (!this.studentByLowerName.has(name!.toLowerCase())) {
                    unmatched.add(name!);
                }
            });
        });
        this.unmatchedWishes = Array.from(unmatched);

        this.saveToLocalStorage();
    }

    toggleLock(id: number) {
        let s = this.rawStudentsData.find(x => x.id === id);
        if (s && s.zugewiesenZu && !this.istZu()) {
            this.saveUndoState();
            s.isLocked = !s.isLocked;
            this.saveToLocalStorage();
        }
    }

    toggleFSP(id: number) {
        let s = this.rawStudentsData.find(x => x.id === id);
        if (s && !this.istZu()) {
            this.saveUndoState();
            s.hasFSP = !s.hasFSP;
            this.updateStatus();
        }
    }

    changeClassCount(typ: 'R'|'H', delta: number) {
        if (this.istZu()) return;
        this.saveUndoState();
        if (typ === 'R') {
            this.numR = Math.max(1, Math.min(10, this.numR + delta));
        } else if (typ === 'H') {
            this.numH = Math.max(1, Math.min(10, this.numH + delta));
        }

        if (this.rawStudentsData.length > 0) {
            this.shuffleAndDistribute(false, typ, true);
        }
    }

    moveStudent(studentId: number, targetKlasseName: string) {
        let student = this.rawStudentsData.find(x => x.id === studentId);
        if (!student || student.zugewiesenZu === targetKlasseName || this.istZu()) return;

        let targetKlasse = this.klassen.find(k => k.name === targetKlasseName);

        if (!targetKlasse || this.anschluss?.istFrei(student) === false) return;

        let classTypeMatches = student.schulform === targetKlasse.typ;
        if (!classTypeMatches) {
            toastState.add(`Schulform-Konflikt: ${student.fullname} kann nicht in ${this.anzeigeName(targetKlasse.name)} verschoben werden.`, 'error');
            return;
        }

        this.saveUndoState();
        this.setzeVonHand(student, targetKlasse);
        this.updateStatus();
    }

    /** Setzt ein Kind um und fixiert es: Handarbeit soll das nächste Würfeln überstehen. */
    private setzeVonHand(student: Student, ziel: Klasse) {
        const bisher = this.klassen.find(k => k.name === student.zugewiesenZu);
        if (bisher) bisher.mitglieder = bisher.mitglieder.filter(m => m.id !== student.id);
        student.zugewiesenZu = ziel.name;
        student.isLocked = true;
        ziel.mitglieder.push(student);
    }

    /** Zwei Kinder desselben Zweigs tauschen die Klasse – ein Schritt, einmal rückgängig. */
    tauscheSchueler(idA: number, idB: number) {
        const a = this.rawStudentsData.find(s => s.id === idA);
        const b = this.rawStudentsData.find(s => s.id === idB);
        const klasseA = this.klassen.find(k => k.name === a?.zugewiesenZu);
        const klasseB = this.klassen.find(k => k.name === b?.zugewiesenZu);
        if (!a || !b || !klasseA || !klasseB || klasseA === klasseB || klasseA.typ !== klasseB.typ || this.istZu()) return;
        if (this.anschluss && !(this.anschluss.istFrei(a) && this.anschluss.istFrei(b))) return;

        this.saveUndoState();
        this.setzeVonHand(a, klasseB);
        this.setzeVonHand(b, klasseA);
        this.updateStatus();
    }

    /** Wohin liesse sich dieses Kind setzen, und was brächte es? Siehe vorschlaege.ts. */
    vorschlaegeFuer(student: Student): Vorschlag[] {
        const imZweig = $state.snapshot(this.rawStudentsData.filter(s => s.schulform === student.schulform)) as Student[];
        const klassen = this.klassen.filter(k => k.typ === student.schulform).map(k => ({
            name: k.name, typ: k.typ, max: k.max, targetSpan: k.targetSpan,
            mitglieder: imZweig.filter(s => s.zugewiesenZu === k.name)
        }));
        return schlageVor(student.id, klassen, erstelleRahmen(imZweig, {
            settingsR: $state.snapshot(this.settingsR),
            settingsH: $state.snapshot(this.settingsH),
            fspSplitModeR: this.fspSplitModeR,
            fspSplitModeH: this.fspSplitModeH,
            profile: this.selectedProfile?.id || 'j7'
        }));
    }

    private verwirfWuerfe() {
        this.wuerfe = [];
        this.aktiverWurf = { R: 0, H: 0 };
        this.datenbestand++;
    }

    private erfasseWurf(typ: 'R' | 'H', nr: number): Wurf {
        return {
            nr, typ,
            klassen: this.klassen.filter(k => k.typ === typ).map(k => k.name),
            plaetze: new Map(this.rawStudentsData
                .filter(s => s.schulform === typ)
                .map(s => [s.id, { klasse: s.zugewiesenZu, fixiert: s.isLocked }])),
            kennzahlen: this.kennzahlenFuer(typ)
        };
    }

    /**
     * Hält den sichtbaren Stand im aktiven Wurf fest, bevor er ersetzt wird. So gehört, was
     * inzwischen von Hand geändert wurde, mit zu dem Wurf, zu dem man zurückkehren kann.
     */
    private merkeAktivenWurf(typ: 'R' | 'H') {
        const nr = this.aktiverWurf[typ];
        this.wuerfe = this.wuerfe.map(w => (w.typ === typ && w.nr === nr ? this.erfasseWurf(typ, nr) : w));
    }

    private merkeNeuenWurf(typ: 'R' | 'H') {
        const imZweig = this.wuerfe.filter(w => w.typ === typ);
        const nr = 1 + Math.max(0, ...imZweig.map(w => w.nr));
        this.wuerfe = [
            ...this.wuerfe.filter(w => w.typ !== typ),
            ...imZweig.slice(1 - DomainState.WUERFE_JE_ZWEIG),
            this.erfasseWurf(typ, nr)
        ];
        this.aktiverWurf[typ] = nr;
    }

    /** Die Würfe des Zweigs, die zur heutigen Klassenzahl passen. */
    wuerfeVon(typ: 'R' | 'H'): Wurf[] {
        const heutige = this.klassen.filter(k => k.typ === typ).map(k => k.name).join();
        return this.wuerfe.filter(w => w.typ === typ && w.klassen.join() === heutige);
    }

    /** Holt einen früheren Wurf zurück. Kinder, die es damals noch nicht gab, bleiben sitzen. */
    zeigeWurf(typ: 'R' | 'H', nr: number) {
        const wurf = this.wuerfeVon(typ).find(w => w.nr === nr);
        if (!wurf || this.aktiverWurf[typ] === nr || this.istZu()) return;

        this.anschluss?.benenne('wurf', typ);
        this.merkeAktivenWurf(typ);
        this.saveUndoState();
        for (const s of this.rawStudentsData) {
            const platz = wurf.plaetze.get(s.id);
            if (!platz || s.schulform !== typ) continue;
            s.zugewiesenZu = platz.klasse;
            s.isLocked = platz.fixiert;
        }
        this.verknuepfeKlassenMitSchuelern();
        this.aktiverWurf[typ] = nr;
        this.updateStatus();
    }

    unlockAllStudents(scope: 'ALL' | 'R' | 'H' = 'ALL') {
        if (this.istZu()) return;
        this.saveUndoState();
        let inScope = (s: Student) => scope === 'ALL' || (scope === 'R' ? s.schulform === 'R' : s.schulform === 'H');
        this.rawStudentsData.forEach(s => {
            if (inScope(s)) {
                s.isLocked = false;
            }
        });
        if (this.rawStudentsData.length > 0) {
            this.shuffleAndDistribute(false, scope, true);
        }
    }

    resetData() {
        if (this.istZu()) return;
        if (this.anschluss) return this.anschluss.loescheFuerAlle();
        // Sonst löschte das Zurücksetzen hier, was in einem anderen Fenster entstanden ist.
        if (pruefeAnderesFenster(uiState)) return;
        this.saveUndoState();
        this.leere();
        loescheGespeichertenStand();
        // Auf der Startseite gibt es keine Werkzeugleiste, also gehört der Weg zurück an die Meldung.
        toastState.add('Der Plan ist gelöscht.', 'info', 15000, { text: 'Rückgängig', tu: () => this.undo() });
    }

    leere() {
        this.abgeschlossen = false;
        this.rawStudentsData = [];
        this.klassen = [];
        this.unmatchedWishes = [];
        this.fspSplitModeR = false;
        this.fspSplitModeH = false;
        uiState.searchQuery = '';
        this.csvHeaders = '';
        this.spalten = {};
        this.selectedProfile = null;
        // Manuell gesetzte Klassenkapazitäten gehörten zum alten Jahrgang und würden sich
        // sonst beim nächsten Import als "Geisterwerte" auf gleichnamige Klassen legen.
        this.customCapacities = {};
        this.klassenNamen = {};
        this.verwirfWuerfe();
    }
}

export const domainState = new DomainState();
