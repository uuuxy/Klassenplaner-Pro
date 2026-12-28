export type Student = {
    id: number;
    nachname: string;
    vorname: string;
    fullname: string;
    geschlecht: string;
    alteKlasse: string;
    w1: string;
    w2: string;
    w3?: string;
    dn1: string;
    dn2: string;
    schulform: string;
    bku: boolean;
    spanisch: boolean;
    hasFSP: boolean; // Integration/Inclusion
    
    // UI und State - Echte Nutzereingaben
    zugewiesenZu: string | null;
    isLocked: boolean;

    // Profilspezifische Erweiterungen
    grundschule?: string;
    schulzweigempfehlung?: string;
    customTags?: Record<string, boolean>;
    statusUngeklaert?: boolean;
    /** true, wenn das Geschlecht mangels Spalte aus dem Vornamen geraten wurde. */
    geschlechtGeraten?: boolean;
    rawData: Record<string, string>;

    // Original-Eingabewerte vor der Namensauflösung
    rawW1?: string;
    rawW2?: string;
    rawW3?: string;
    rawDn1?: string;
    rawDn2?: string;
};

/** Maximale Anzahl BKU-Schüler pro Realschulklasse (Schwellenwert, Strafe greift darüber). */
export const MAX_BKU_PER_CLASS = 15;

export type Klasse = {
    name: string;
    typ: string; // was 'R' | 'H'
    max: number;
    mitglieder: Student[];
    targetSpan: number;
};

/**
 * Jahrgangsprofil (J5 = Gymnasium/Förderstufe, J7 = Real-/Hauptschule).
 *
 * Pflicht ist nur, was tatsächlich ausgewertet wird: `id` steuert die Profil-Logik
 * (Klassennamen, J5-Sonderregeln) und `tags` die Zusatzmerkmale je Schüler.
 * Die übrigen Felder werden gespeichert und mitgeführt, aber nirgends gelesen –
 * sie als Pflicht zu deklarieren würde nur Testdaten zu Platzhaltern zwingen.
 * Die Kapazitäten liegen als defaultMaxGym/defaultMaxFoe direkt im DomainState.
 */
export interface Profile {
    id: string;
    tags: string[];
    title?: string;
    showGS?: boolean;
    defaultMaxGym?: number | null;
    defaultMaxFoe?: number | null;
}

export interface SchoolFormSettings {
    prioritaetWuensche: 'ausgewogen' | 'hoch' | 'absolut';
    strengesBkuLimit: boolean;
    geschlechtAusgleichen: boolean;
    spanischAusgleichen: boolean;
}

export interface UndoState {
    rawStudentsData: Student[];
    klassen: Pick<Klasse, 'name' | 'typ' | 'max' | 'targetSpan'>[];
    numR: number;
    numH: number;
    fspSplitModeR?: boolean;
    fspSplitModeH?: boolean;
    selectedProfile?: Profile | null;
    defaultMaxGym?: number;
    defaultMaxFoe?: number;
    activeTab: 'R' | 'H';
    currentView: 'board' | 'dashboard';
    settingsR?: SchoolFormSettings;
    settingsH?: SchoolFormSettings;
    customCapacities?: Record<string, number>;
    /** Anzeigenamen je Klassenschlüssel, z.B. '05G1' -> '5a'. Nur wo vergeben. */
    klassenNamen?: Record<string, string>;
    /** Welcher Wurf je Zweig gerade zu sehen ist (siehe DomainState.wuerfe). */
    aktiverWurf?: Record<'R' | 'H', number>;
    spalten?: Record<string, string>;
    /** Zu welcher geladenen Liste der Stand gehört (siehe DomainState.datenbestand). */
    datenbestand?: number;
}

/** Kennzahlen eines Zweigs, wie sie Kopfzeile, Übersicht und Würfe-Vergleich zeigen. */
export interface Kennzahlen {
    /** Anteil der erfüllten an den überhaupt erfüllbaren Wünschen, in ganzen Prozent. */
    quote: number;
    erfuellt: number;
    erfuellbar: number;
    /** Wünsche, die keine Verteilung erfüllen kann (anderer Zweig, andere Musikklasse, unbekannter Name). */
    unerfuellbar: number;
    /** Kinder, die mit einem Wunschkind zusammen sein könnten und es mit keinem sind. */
    ohneWunsch: number;
    konflikte: number;
    ueberfuellt: number;
}

/** Ein gemerktes Ergebnis von "Neu würfeln", zum Vergleichen und Zurückholen. */
export interface Wurf {
    nr: number;
    typ: 'R' | 'H';
    klassen: string[];
    plaetze: Map<number, { klasse: string | null; fixiert: boolean }>;
    kennzahlen: Kennzahlen;
}

export interface ProjectData {
    profileId?: string;
    students: Partial<Student>[]; // Ideally Student[], but import data might not be perfectly shaped yet
    klassen?: {
        name: string;
        typ: string;
        max: number;
        targetSpan: number;
    }[];
    numR?: number;
    numH?: number;
    fspSplitModeR?: boolean;
    fspSplitModeH?: boolean;
    selectedProfile?: Profile | null;
    defaultMaxGym?: number | null;
    defaultMaxFoe?: number | null;
    settingsR?: SchoolFormSettings;
    settingsH?: SchoolFormSettings;
    // Legacy settings (pre-profiling)
    prioritaetWuensche?: 'ausgewogen' | 'hoch' | 'absolut';
    strengesBkuLimit?: boolean;
    geschlechtAusgleichen?: boolean;
    spanischAusgleichen?: boolean;
    csvHeaders?: string;
    csvSeparator?: string;
    /** Unter welcher Überschrift der Liste eine Angabe steht (siehe Spaltennamen in csvParser.ts). */
    spalten?: Record<string, string>;
    customCapacities?: Record<string, number>;
    /** Anzeigenamen je Klassenschlüssel, z.B. '05G1' -> '5a'. Nur wo vergeben. */
    klassenNamen?: Record<string, string>;
    /** Der Plan ist fertig und lässt sich erst nach dem Wiederöffnen ändern (siehe DomainState.abgeschlossen). */
    abgeschlossen?: boolean;
}
