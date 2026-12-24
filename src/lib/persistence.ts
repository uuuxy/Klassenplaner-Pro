import type { DomainState } from './state/domain.svelte';
import { BOARD_ANSICHTEN, type UIState } from './state/ui.svelte';
import type { Student } from './types';
import { cleanName, tryFixUTF8Garbage } from './utils/stringUtils';
import { toastState } from './toast.svelte';
import type { ProjectData } from './types';
import { jahrgangsKonflikt } from './projectValidation';

const SCHLUESSEL = 'klassenplaner_state';

/**
 * Der gespeicherte Stand, wie dieses Fenster ihn zuletzt geschrieben oder gelesen hat.
 *
 * Alle Fenster teilen sich einen Speicherplatz. Steht dort etwas anderes, hat inzwischen
 * ein zweites Fenster gearbeitet, und unser nächstes Speichern würde das überschreiben.
 */
let bekannterStand: string | null = null;

/** Während des Ladens wird nicht gespeichert, siehe loadStateFromLocalStorage. */
let laedtGerade = false;

// Svelte 5.x removed snapshot() from the public API; structuredClone() is the
// correct replacement for deep-cloning reactive proxy objects in plain .ts files,
// but it throws DataCloneError for some Svelte Proxies. We use JSON parse/stringify.
//
// PERF: Nur dort aufrufen, wo der Klon wirklich gebraucht wird. Beim Speichern in den
// localStorage wird das Ergebnis ohnehin direkt per JSON.stringify serialisiert – ein
// vorheriger parse/stringify-Klon verdoppelt die Arbeit über den kompletten Datensatz
// (inkl. rawData, das die gesamte Original-CSV-Zeile pro Schüler enthält) und lief
// bei jeder einzelnen Änderung.
function snap<T>(val: T): T {
    if (val === undefined) return val;
    return JSON.parse(JSON.stringify(val));
}

/**
 * Rohdaten aus einer Projektdatei oder dem localStorage. Die Werte stammen von aussen
 * und können jeden Typ haben – deshalb `unknown` statt `any`: so erzwingt der Compiler,
 * dass jedes Feld bewusst koerziert wird, statt Fehler stillschweigend durchzulassen.
 */
type RohSchueler = Record<string, unknown>;

/** Macht aus einem beliebigen Rohwert einen String (null/undefined/Zahlen inklusive). */
function alsText(val: unknown): string {
    if (val === null || val === undefined) return '';
    return typeof val === 'string' ? val : String(val);
}

/** Bereinigter Text: UTF-8-Reparatur und Normalisierung in einem Schritt. */
function sauber(val: unknown, allowCommaSwap = true): string {
    return cleanName(tryFixUTF8Garbage(alsText(val)), allowCommaSwap);
}

function alsWahrheitswert(val: unknown): boolean {
    return val === true || val === 'true' || val === 1 || val === '1';
}

function alsRecord(val: unknown): Record<string, boolean> {
    return (val && typeof val === 'object' && !Array.isArray(val))
        ? val as Record<string, boolean>
        : {};
}

function alsRohdaten(val: unknown): Record<string, string> {
    return (val && typeof val === 'object' && !Array.isArray(val))
        ? val as Record<string, string>
        : {};
}

function buildStudent(s: RohSchueler, schulform: string): Student {
    const isR = schulform === 'R';
    // Für die raw-Felder gilt: ist der Wert nicht gesetzt, wird der aufgelöste Wert
    // als Ausgangsbasis übernommen (Altprojekte kannten die raw-Felder noch nicht).
    const rawOder = (raw: unknown, fallback: unknown) =>
        raw !== undefined ? sauber(raw) : sauber(fallback);

    return {
        id: typeof s.id === 'number' ? s.id : Number(s.id),
        nachname: sauber(s.nachname, false),
        vorname: sauber(s.vorname, false),
        fullname: sauber(s.fullname, false),
        geschlecht: alsText(s.geschlecht) || 'M',
        geschlechtGeraten: alsWahrheitswert(s.geschlechtGeraten) || undefined,
        alteKlasse: sauber(s.alteKlasse, false),
        w1: sauber(s.w1),
        w2: sauber(s.w2),
        w3: sauber(s.w3),
        dn1: sauber(s.dn1),
        dn2: sauber(s.dn2),
        rawW1: rawOder(s.rawW1, s.w1),
        rawW2: rawOder(s.rawW2, s.w2),
        rawW3: rawOder(s.rawW3, s.w3),
        rawDn1: rawOder(s.rawDn1, s.dn1),
        rawDn2: rawOder(s.rawDn2, s.dn2),
        schulform: schulform,
        bku: isR ? alsWahrheitswert(s.bku) : false,
        spanisch: isR ? alsWahrheitswert(s.spanisch) : false,
        zugewiesenZu: s.zugewiesenZu ? sauber(s.zugewiesenZu, false) : null,
        isLocked: alsWahrheitswert(s.isLocked),
        hasFSP: alsWahrheitswert(s.hasFSP),
        grundschule: s.grundschule ? sauber(s.grundschule, false) : undefined,
        schulzweigempfehlung: s.schulzweigempfehlung ? sauber(s.schulzweigempfehlung, false) : undefined,
        customTags: alsRecord(s.customTags),
        rawData: alsRohdaten(s.rawData)
    };
}

export function repairStudentData(roh: unknown): Student {
    const s: RohSchueler = (roh && typeof roh === 'object') ? roh as RohSchueler : {};

    const originalSchulform = (alsText(s.schulform) || 'R').trim();
    // K5-Fix: 'schwebend' muss vor dem toUpperCase() abgefangen werden,
    // da alle 18 Vergleiche im Codebase case-sensitiv '=== schwebend' prüfen.
    if (originalSchulform.toLowerCase() === 'schwebend') {
        return buildStudent(s, 'schwebend');
    }
    const rawSchulform = originalSchulform.toUpperCase();
    let schulform: string;
    if (rawSchulform.startsWith('H') || rawSchulform.includes('HAUPT') || rawSchulform.startsWith('F') || rawSchulform.includes('FÖ') || rawSchulform.includes('FOE')) {
        schulform = 'H';
    } else if (rawSchulform.startsWith('R') || rawSchulform.includes('REAL') || rawSchulform.startsWith('G') || rawSchulform.includes('GYM')) {
        schulform = 'R';
    } else {
        // Unbekannte Werte (z.B. "M", "Klasse 7") wurden früher unverändert
        // übernommen. Solche Schüler passten dann in KEINE Klasse (kein k.typ
        // stimmt überein), erschienen in keiner Spalte und tauchten auch nicht
        // unter "Unverteilt" auf - sie verschwanden lautlos. 'schwebend' ist
        // genau der vorgesehene Zustand für "Zweig ungeklärt": sichtbar in
        // beiden Unverteilt-Spalten und aus den Kapazitäten herausgerechnet.
        schulform = 'schwebend';
    }

    return buildStudent(s, schulform);
}

/** Ein Stand ohne Kinder ist keine Arbeit, die verloren gehen könnte. */
function enthaeltKinder(stand: string): boolean {
    try {
        return JSON.parse(stand).rawStudentsData.length > 0;
    } catch {
        return false;
    }
}

/**
 * Hält dieses Fenster an, wenn im Speicher der Plan eines anderen steht.
 *
 * Geprüft wird vor jedem Schreiben und nicht nur beim storage-Ereignis: Das erreicht ein
 * Fenster im Hintergrund unter Umständen erst, wenn dort schon weitergearbeitet wird.
 *
 * @returns true, solange dieses Fenster nicht speichern darf
 */
export function pruefeAnderesFenster(uiState: UIState): boolean {
    if (typeof window === 'undefined' || uiState.angehalten) return uiState.angehalten;
    try {
        const stand = window.localStorage.getItem(SCHLUESSEL);
        uiState.angehalten = stand !== null && stand !== bekannterStand && enthaeltKinder(stand);
    } catch {
        // Ohne Speicher gibt es auch keinen gemeinsamen Plan.
    }
    return uiState.angehalten;
}

/** Entfernt den gespeicherten Stand. Ohne Speicher ist nichts zu tun. */
export function loescheGespeichertenStand() {
    if (typeof window === 'undefined') return;
    try {
        window.localStorage.removeItem(SCHLUESSEL);
        bekannterStand = null;
    } catch (e) {
        console.error('Error removing state from localStorage:', e);
    }
}

// `window.localStorage` steht hier und beim Laden bewusst IM try: Verbietet der Browser das
// Speichern, wirft schon dieser Zugriff. Davor stehend verhinderte er den Start des Programms.
export function saveStateToLocalStorage(domainState: DomainState, uiState: UIState) {
    // In der Serverfassung liegt der Plan beim Server. Auf den Rechnern im Lehrerzimmer soll keine
    // Schülerliste zurückbleiben.
    if (domainState.anschluss) return;
    if (typeof window === 'undefined' || laedtGerade || pruefeAnderesFenster(uiState)) return;
    try {
        // JSON.stringify serialisiert Svelte-Proxies direkt korrekt; ein zusätzlicher
        // snap()-Klon wäre hier reine Doppelarbeit (siehe Kommentar an snap()).
        const dataToSave = {
            rawStudentsData: domainState.rawStudentsData,
            klassen: domainState.klassen.map(k => ({
                name: k.name,
                typ: k.typ,
                max: k.max,
                targetSpan: k.targetSpan
            })),
            numR: domainState.numR,
            numH: domainState.numH,
            fspSplitModeR: domainState.fspSplitModeR,
            fspSplitModeH: domainState.fspSplitModeH,
            selectedProfile: domainState.selectedProfile,
            defaultMaxGym: domainState.defaultMaxGym,
            defaultMaxFoe: domainState.defaultMaxFoe,
            settingsR: domainState.settingsR,
            settingsH: domainState.settingsH,
            csvHeaders: domainState.csvHeaders,
            csvSeparator: domainState.csvSeparator,
            customCapacities: domainState.customCapacities,
            klassenNamen: domainState.klassenNamen,
            activeTab: uiState.activeTab,
            currentView: uiState.currentView,
            boardAnsicht: uiState.boardAnsicht
        };
        const stand = JSON.stringify(dataToSave);
        window.localStorage.setItem(SCHLUESSEL, stand);
        bekannterStand = stand;
        uiState.speicherGestoert = false;
    } catch (e) {
        console.error('Error saving state to localStorage:', e);
        // Ein voller localStorage (QuotaExceededError) führte bisher zu stillem Datenverlust:
        // Die Sitzung lief weiter, aber nichts wurde mehr gesichert. Einmal pro Fehlerphase
        // warnen, sonst brächte jede Folgeänderung dieselbe Meldung.
        if (!uiState.speicherGestoert) {
            uiState.speicherGestoert = true;
            toastState.add(
                'Achtung: Der Browser kann den Plan nicht zwischenspeichern (Speicher voll oder gesperrt). ' +
                'Ohne Sicherung ist er nach dem Schließen weg. Bitte im Menü über „Plan als Datei sichern“ aufheben!',
                'error',
                0
            );
        }
    }
}

/**
 * Jedes Kind braucht eine eigene Nummer. Fehlt sie oder kommt sie doppelt vor, bricht die
 * Anzeige ab – und weil der Stand gespeichert ist, auch nach jedem Neustart wieder.
 */
function repariereListe(roh: unknown[]): Student[] {
    const liste = roh.map(repairStudentData);
    let hoechste = liste.reduce((max, s) => (Number.isFinite(s.id) ? Math.max(max, s.id) : max), 0);
    const vergeben = new Set<number>();
    for (const s of liste) {
        if (!Number.isFinite(s.id) || vergeben.has(s.id)) s.id = ++hoechste;
        vergeben.add(s.id);
    }
    return liste;
}

/**
 * Übernimmt gespeicherte Klassen und setzt die Kinder hinein.
 *
 * Kinder, deren Klasse es nicht gibt, kommen in die Spalte "Unverteilt". Behielten sie ihren
 * Eintrag, stünden sie in keiner Spalte und wären bis zum nächsten Würfeln unsichtbar.
 *
 * @returns true, wenn sich der geladene Stand dabei geändert hat
 */
function uebernehmeKlassen(domainState: DomainState, gespeichert: unknown): boolean {
    const brauchbar = (Array.isArray(gespeichert) ? gespeichert : [])
        .filter(k => k && (k.typ === 'R' || k.typ === 'H'));

    // Ohne eine einzige Klasse neu aufbauen: Altprojekte kannten die Liste noch nicht.
    if (brauchbar.length === 0 && domainState.rawStudentsData.length > 0) {
        domainState.rebuildKlassenFromData();
        return true;
    }

    domainState.klassen = brauchbar.map(k => ({
        name: sauber(k.name, false),
        typ: k.typ,
        max: k.max,
        targetSpan: k.targetSpan ?? 0,
        mitglieder: []
    }));

    let ohneKlasse = 0;
    domainState.rawStudentsData.forEach(s => {
        if (!s.zugewiesenZu) return;
        const k = domainState.klassen.find(kl => kl.name === s.zugewiesenZu);
        if (k) {
            k.mitglieder.push(s);
        } else {
            s.zugewiesenZu = null;
            s.isLocked = false;
            ohneKlasse++;
        }
    });
    if (ohneKlasse > 0) {
        toastState.add(
            `Für ${ohneKlasse} ${ohneKlasse === 1 ? 'Kind' : 'Kinder'} gibt es die gespeicherte Klasse nicht mehr. ` +
            'Zu finden in der Spalte „Unverteilt“.',
            'warning',
            0
        );
    }
    return ohneKlasse > 0;
}

export function loadStateFromLocalStorage(domainState: DomainState, uiState: UIState): boolean {
    if (typeof window === 'undefined') return false;
    // Beim Laden nicht speichern: Sonst schriebe schon das Öffnen eines zweiten Fensters den
    // Stand neu, und das erste hielte an, obwohl niemand etwas geändert hat.
    laedtGerade = true;
    let saved: string | null = null;
    try {
        saved = window.localStorage.getItem(SCHLUESSEL);
        if (!saved) return false;
        bekannterStand = saved;
        const parsed = JSON.parse(saved);
        if (parsed && Array.isArray(parsed.rawStudentsData)) {
            // Repair and clean up all loaded student strings
            domainState.rawStudentsData = repariereListe(parsed.rawStudentsData);

            if (parsed.selectedProfile) {
                domainState.selectedProfile = parsed.selectedProfile;
            } else if (parsed.rawStudentsData && parsed.rawStudentsData.length > 0) {
                // Legacy state: default to J7
                domainState.selectedProfile = { id: 'j7', title: 'Jahrgang 7 (R/H)', tags: ['BKU', 'Spanisch'], showGS: false, defaultMaxGym: null, defaultMaxFoe: null };
            } else {
                domainState.selectedProfile = null;
            }

            domainState.defaultMaxGym = parsed.defaultMaxGym ?? 30;
            domainState.defaultMaxFoe = parsed.defaultMaxFoe ?? 23;
            domainState.numR = parsed.numR ?? 3;
            domainState.numH = parsed.numH ?? 2;
            domainState.fspSplitModeR = parsed.fspSplitModeR ?? parsed.fspSplitMode ?? false;
            domainState.fspSplitModeH = parsed.fspSplitModeH ?? parsed.fspSplitMode ?? false;
            domainState.csvHeaders = parsed.csvHeaders ?? '';
            domainState.csvSeparator = parsed.csvSeparator ?? ';';
            domainState.customCapacities = parsed.customCapacities ?? {};
            domainState.klassenNamen = parsed.klassenNamen ?? {};
            if (parsed.settingsR) {
                domainState.settingsR = parsed.settingsR;
            } else {
                domainState.settingsR.prioritaetWuensche = parsed.prioritaetWuensche ?? 'ausgewogen';
                domainState.settingsR.strengesBkuLimit = parsed.strengesBkuLimit ?? true;
                domainState.settingsR.geschlechtAusgleichen = parsed.geschlechtAusgleichen ?? true;
                domainState.settingsR.spanischAusgleichen = parsed.spanischAusgleichen ?? true;
            }
            
            if (parsed.settingsH) {
                domainState.settingsH = parsed.settingsH;
            } else {
                domainState.settingsH.prioritaetWuensche = parsed.prioritaetWuensche ?? 'ausgewogen';
                domainState.settingsH.strengesBkuLimit = parsed.strengesBkuLimit ?? true;
                domainState.settingsH.geschlechtAusgleichen = parsed.geschlechtAusgleichen ?? true;
                domainState.settingsH.spanischAusgleichen = parsed.spanischAusgleichen ?? true;
            }

            // Nur Bekanntes übernehmen: Zu einem Reiter, den es nicht gibt, gehört auch keine Anzeige.
            if (['R', 'H'].includes(parsed.activeTab)) uiState.activeTab = parsed.activeTab;
            if (['board', 'dashboard'].includes(parsed.currentView)) uiState.currentView = parsed.currentView;
            if (BOARD_ANSICHTEN.includes(parsed.boardAnsicht)) uiState.boardAnsicht = parsed.boardAnsicht;
            
            const names = domainState.rawStudentsData.map(s => s.fullname.toLowerCase());
            domainState.allNamesInList = new Set(names);
            
            const nachgebessert = uebernehmeKlassen(domainState, parsed.klassen);
            domainState.recalculateRelations();
            domainState.updateStatus();
            if (nachgebessert) {
                laedtGerade = false;
                saveStateToLocalStorage(domainState, uiState);
            }
            return true;
        }
        throw new Error('Gespeicherter Stand ohne Schülerliste');
    } catch (e) {
        console.error('Error loading state from localStorage:', e);
        // Ohne `saved` ist der Speicher gesperrt; davor warnt das erste Speichern.
        if (saved) {
            toastState.add(
                'Der gespeicherte Plan ist beschädigt und lässt sich nicht öffnen. ' +
                'Hast du ihn als Projektdatei gesichert, wähle den Jahrgang und lade sie.',
                'error',
                0
            );
        }
    } finally {
        laedtGerade = false;
    }
    return false;
}

export function importProjectData(domainState: DomainState, uiState: UIState, data: ProjectData) {
    if (!data || !Array.isArray(data.students)) {
        throw new Error('Ungültiges Projektformat');
    }
    
    const konflikt = jahrgangsKonflikt(data, domainState.selectedProfile?.id);
    if (konflikt) throw new Error(konflikt);

    // Der ersetzte Plan bleibt einen Schritt entfernt, wie beim Zurücksetzen auch. Wo noch
    // keiner offen ist, gäbe es nur einen leeren Bildschirm wiederherzustellen.
    if (domainState.isDataLoaded) domainState.saveUndoState();
    domainState.redoStack = [];

    domainState.rawStudentsData = repariereListe(data.students);

    if (data.selectedProfile) {
        domainState.selectedProfile = data.selectedProfile;
    } else {
        // Legacy project: default to J7
        domainState.selectedProfile = { id: 'j7', title: 'Jahrgang 7 (R/H)', tags: ['BKU', 'Spanisch'], showGS: false, defaultMaxGym: null, defaultMaxFoe: null };
    }

    domainState.defaultMaxGym = data.defaultMaxGym ?? 30;
    domainState.defaultMaxFoe = data.defaultMaxFoe ?? 23;
    domainState.numR = data.numR || 3;
    domainState.numH = data.numH || 2;
    domainState.fspSplitModeR = (data as any).fspSplitModeR ?? (data as any).fspSplitMode ?? false;
    domainState.fspSplitModeH = (data as any).fspSplitModeH ?? (data as any).fspSplitMode ?? false;
    domainState.csvHeaders = data.csvHeaders || '';
    domainState.csvSeparator = data.csvSeparator || ';';
    if (data.settingsR) {
        domainState.settingsR = {
            prioritaetWuensche: data.settingsR.prioritaetWuensche ?? 'ausgewogen',
            strengesBkuLimit: data.settingsR.strengesBkuLimit ?? true,
            geschlechtAusgleichen: data.settingsR.geschlechtAusgleichen ?? true,
            spanischAusgleichen: data.settingsR.spanischAusgleichen ?? true
        };
    } else {
        domainState.settingsR = {
            prioritaetWuensche: data.prioritaetWuensche ?? 'ausgewogen',
            strengesBkuLimit: data.strengesBkuLimit ?? true,
            geschlechtAusgleichen: data.geschlechtAusgleichen ?? true,
            spanischAusgleichen: data.spanischAusgleichen ?? true
        };
    }
    
    if (data.settingsH) {
        domainState.settingsH = {
            prioritaetWuensche: data.settingsH.prioritaetWuensche ?? 'ausgewogen',
            strengesBkuLimit: data.settingsH.strengesBkuLimit ?? true,
            geschlechtAusgleichen: data.settingsH.geschlechtAusgleichen ?? true,
            spanischAusgleichen: data.settingsH.spanischAusgleichen ?? true
        };
    } else {
        domainState.settingsH = {
            prioritaetWuensche: data.prioritaetWuensche ?? 'ausgewogen',
            strengesBkuLimit: data.strengesBkuLimit ?? true,
            geschlechtAusgleichen: data.geschlechtAusgleichen ?? true,
            spanischAusgleichen: data.spanischAusgleichen ?? true
        };
    }
    domainState.customCapacities = data.customCapacities || {};
    domainState.klassenNamen = data.klassenNamen || {};

    const names = domainState.rawStudentsData.map(s => s.fullname.toLowerCase());
    domainState.allNamesInList = new Set(names);

    uebernehmeKlassen(domainState, data.klassen);
    domainState.recalculateRelations();
    domainState.updateStatus();
    saveStateToLocalStorage(domainState, uiState);
}

export function exportProjectData(domainState: DomainState) {
    const currentProfileId = domainState.selectedProfile?.id || 'j7';
    const dataToSave: ProjectData = {
        profileId: currentProfileId,
        students: snap(domainState.rawStudentsData),
        klassen: domainState.klassen.map(k => ({
            name: k.name,
            typ: k.typ,
            max: k.max,
            targetSpan: k.targetSpan
        })),
        numR: domainState.numR,
        numH: domainState.numH,
        fspSplitModeR: domainState.fspSplitModeR,
        fspSplitModeH: domainState.fspSplitModeH,
        selectedProfile: snap(domainState.selectedProfile),
        defaultMaxGym: domainState.defaultMaxGym,
        defaultMaxFoe: domainState.defaultMaxFoe,
        settingsR: snap(domainState.settingsR),
        settingsH: snap(domainState.settingsH),
        csvHeaders: domainState.csvHeaders,
        csvSeparator: domainState.csvSeparator,
        customCapacities: snap(domainState.customCapacities),
        klassenNamen: snap(domainState.klassenNamen)
    };

    const jsonString = JSON.stringify(dataToSave, null, 2);
    const blob = new Blob([jsonString], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    
    const now = new Date();
    const dateStr = now.toISOString().split('T')[0];
    const timeStr = `${String(now.getHours()).padStart(2, '0')}-${String(now.getMinutes()).padStart(2, '0')}`;
    a.download = `Klassenplanung_${currentProfileId.toUpperCase()}_${dateStr}_${timeStr}.json`;
    
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}
