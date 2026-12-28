import { kurseNachZweig } from '../profile';
import type { Student } from '../types';
import { cleanName, tryFixUTF8Garbage } from '../utils/stringUtils';

// Persönliche Adress-/Kontaktdaten dürfen aus Datenschutzgründen niemals
// importiert werden (und landen damit auch nicht im Export). Schulstandort-
// Spalten wie "AbgebSchulOrt" oder "abgebende Schule" sind bewusst ausgenommen.
/** Anschrift, Telefon und E-Mail kommen nie in den Plan, das sagt docs/datenschutz.md zu. */
function isAddressColumn(headerLower: string): boolean {
    // In Excel sind Überschriften oft umgebrochen: „E-⏎Mail“, „Tele-⏎fon“.
    const h = headerLower.trim().replace(/-\s*\n\s*/g, '').replace(/\s+/g, ' ');
    if (/stra(ß|ss)e|str\.|haus[ -]?(nummer|nr)|postleitzahl|adresse|anschrift|telefon|tel\.|handy|mobil|festnetz|rufnummer|e-?mail|kontaktdaten|notfall[ -]?(nummer|nr|kontakt)/.test(h)) return true;
    // Kurze Wörter nur für sich: „Sorte“ ist kein Ort. Und der Ort der Schule oder der Geburt ist keine Anschrift.
    return !/schul|geb/.test(h) && /plz|(^|[^\p{L}])((wohn)?ort|ortsteil|stadt(teil)?|str|tel(nr)?|mail|fax)(?!\p{L})/u.test(h);
}

/** Unsere eigene Spalte aus einer früheren Ausgabe. Als Teil der Liste gelesen, hielte sie jeder für die bisherige Klasse. */
const istEigeneSpalte = (header: string) => ['klasse_neu', 'neue klasse'].includes(header.trim().toLowerCase());

function getFullName(cols: string[], iN: number, iV: number) {
    let n = iN >= 0 ? (cols[iN]?.trim() || "") : "";
    let v = iV >= 0 ? (cols[iV]?.trim() || "") : "";
    return n || v ? (n + " " + v).trim() : "";
}

// Strips placeholder values that secretaries use to mark empty cells
// (single chars, "x", "-", "k.a.", etc.) and values shorter than 2 chars.
function cleanSep(raw: string): string {
    const v = cleanName(tryFixUTF8Garbage(raw));
    if (!v || v.length < 2) return '';
    const lower = v.toLowerCase();
    if (/^[-x\/\\.]+$/.test(lower) || ['k.a.', 'ka', 'n/a', 'nein', 'keine', 'xx', '--', 'ok', 'ja', 'no', 'na', '00', '??', 'ab'].includes(lower)) return '';
    return v;
}

// RFC-4180-konformer Parser: zerlegt den gesamten CSV-Text in Zeilen aus Feldern.
// Berücksichtigt Anführungszeichen, maskierte Quotes ("") sowie Trennzeichen und
// Zeilenumbrüche INNERHALB gequoteter Felder. Verhindert Spaltenverschiebungen,
// wenn Zellen (z.B. lange Bemerkungen) Semikolons, Quotes oder Umbrüche enthalten.
export function parseCSVRows(text: string, sep: string): string[][] {
    const rows: string[][] = [];
    let row: string[] = [];
    let field = '';
    let inQuotes = false;
    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (inQuotes) {
            if (ch === '"') {
                if (text[i + 1] === '"') { field += '"'; i++; } // maskiertes Quote
                else inQuotes = false;
            } else if (ch !== '\r') {
                field += ch;
            }
        } else if (ch === '"') {
            inQuotes = true;
        } else if (ch === sep) {
            row.push(field); field = '';
        } else if (ch === '\n') {
            row.push(field); rows.push(row); row = []; field = '';
        } else if (ch !== '\r') {
            field += ch;
        }
    }
    if (field.length > 0 || row.length > 0) {
        row.push(field);
        rows.push(row);
    }
    return rows;
}

export function decodeCSVBuffer(buffer: ArrayBuffer): string {
    const encodings = ['utf-8', 'windows-1252', 'macintosh', 'utf-16le', 'utf-16be'];
    let bestText = '';
    let bestScore = -Infinity;

    const bytes = new Uint8Array(buffer);
    
    // Quick BOM check to prioritize UTF-16
    if (bytes.length >= 2) {
        if (bytes[0] === 0xFF && bytes[1] === 0xFE) {
            try {
                return new TextDecoder('utf-16le').decode(buffer).replace(/^\uFEFF/, '');
            } catch (e) {}
        }
        if (bytes[0] === 0xFE && bytes[1] === 0xFF) {
            try {
                return new TextDecoder('utf-16be').decode(buffer).replace(/^\uFEFF/, '');
            } catch (e) {}
        }
    }

    // Was sich ohne Fehler als UTF-8 lesen lässt, ist UTF-8: In den alten Kodierungen kommen solche Folgen nicht vor.
    // Das Raten darunter hielt ć, č und ğ für ein Ä. Nullbytes sprechen für UTF-16, dann entscheidet weiter das Raten.
    try {
        const text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
        if (!text.includes('\0')) return text;
    } catch (e) {}

    for (const enc of encodings) {
        try {
            const decoder = new TextDecoder(enc);
            const text = decoder.decode(buffer);

            let score = 0;
            
            // 1. Reward common characters in German CSV files
            const standardChars = (text.match(/[\w\s\.,;\t\r\n\-]/g) || []).length;
            score += standardChars;

            // 2. Reward German umlauts
            const umlauts = (text.match(/[äöüßÄÖÜ]/g) || []).length;
            score += umlauts * 20;

            // 3. Heavy penalty for replacement characters (errors)
            const replacements = (text.match(/\uFFFD/g) || []).length;
            score -= replacements * 1000;

            // 4. Penalty for UTF-8 bytes interpreted as Windows-1252/Macintosh
            const utf8Garbage = (text.match(/Ã[¤¶¼Ÿ„–œ©]/g) || []).length;
            score -= utf8Garbage * 200;

            // 5. Penalty for common MacRoman characters appearing when interpreted as Windows-1252
            if (enc === 'windows-1252') {
                const macRomanGarbage = (text.match(/[ŠšŸ]/g) || []).length;
                score -= macRomanGarbage * 100;
            }

            // 6. Penalty for very high ratio of non-printable or exotic characters
            const exoticChars = (text.match(/[^\x00-\xFF\u0100-\u017F\u0180-\u024F\u0370-\u03FF\u0400-\u04FF\u2000-\u206F\u20AC]/g) || []).length;
            score -= exoticChars * 50;

            if (score > bestScore) {
                bestScore = score;
                bestText = text;
            }
        } catch (e) {}
    }

    // Clean up BOM if any remain
    if (bestText.charCodeAt(0) === 0xFEFF) {
        bestText = bestText.slice(1);
    }

    return bestText;
}

/** Unter welcher Überschrift eine Angabe steht: `{ nachname: 'Familienname' }`. Merkmale des Profils heißen `merkmal:VM`. */
export type Spaltennamen = Record<string, string>;

export interface ParsedCSVResult {
    students: Student[];
    spalten: Spaltennamen;
    /** Wie `spalten`, samt denen, die nur nach der Stelle geraten sind. */
    quellen: Spaltennamen;
    csvHeaders: string;
    csvSeparator: string;
    warnings: string[];
    error: string | null;
}

/**
 * Zuordnung von Datenfeldern zu Spaltennummern (-1 = nicht vorhanden).
 * Wird automatisch aus den Kopfzeilen erkannt, kann aber vom Import-Assistenten
 * überschrieben werden - damit lässt sich JEDER Tabellenaufbau einlesen.
 */
export interface SpaltenZuordnung {
    nachname: number;
    vorname: number;
    geschlecht: number;
    alteKlasse: number;
    schulform: number;
    gym: number;
    w1Name: number; w1Vorname: number;
    w2Name: number; w2Vorname: number;
    w3Name: number; w3Vorname: number;
    dn1Name: number; dn1Vorname: number;
    dn2Name: number; dn2Vorname: number;
    bku: number;
    spanisch: number;
    fsp: number;
    grundschule: number;
    schulzweigempfehlung: number;
    /** Profil-Merkmale (Bläserklasse, Singklasse, VM, THA …) → Spaltennummer. */
    tags: Record<string, number>;
    /**
     * Felder, die NICHT über die Kopfzeile erkannt, sondern nur anhand der
     * Spaltenposition geraten wurden. Genau hier liest der Import bei einem
     * abweichenden Tabellenaufbau stillschweigend die falsche Spalte - deshalb
     * zeigt der Import-Assistent diese Felder gesondert an.
     */
    geraten: string[];
}

/** Feldbezeichnungen für den Import-Assistenten (Reihenfolge = Anzeigereihenfolge). */
export const FELD_BESCHRIFTUNGEN: { schluessel: keyof SpaltenZuordnung; label: string; pflicht?: boolean }[] = [
    { schluessel: 'nachname', label: 'Nachname', pflicht: true },
    { schluessel: 'vorname', label: 'Vorname', pflicht: true },
    { schluessel: 'geschlecht', label: 'Geschlecht' },
    { schluessel: 'alteKlasse', label: 'Bisherige Klasse' },
    { schluessel: 'schulform', label: 'Schulform / Zweig' },
    { schluessel: 'gym', label: 'Gymnasium (Ankreuzspalte)' },
    { schluessel: 'w1Name', label: '1. Wunsch – Nachname' },
    { schluessel: 'w1Vorname', label: '1. Wunsch – Vorname' },
    { schluessel: 'w2Name', label: '2. Wunsch – Nachname' },
    { schluessel: 'w2Vorname', label: '2. Wunsch – Vorname' },
    { schluessel: 'w3Name', label: '3. Wunsch – Nachname' },
    { schluessel: 'w3Vorname', label: '3. Wunsch – Vorname' },
    { schluessel: 'dn1Name', label: '1. Trennung – Nachname' },
    { schluessel: 'dn1Vorname', label: '1. Trennung – Vorname' },
    { schluessel: 'dn2Name', label: '2. Trennung – Nachname' },
    { schluessel: 'dn2Vorname', label: '2. Trennung – Vorname' },
    { schluessel: 'bku', label: 'BKU / Bili' },
    { schluessel: 'spanisch', label: 'Spanisch' },
    { schluessel: 'fsp', label: 'Förderschwerpunkt / IB' },
    { schluessel: 'grundschule', label: 'Abgebende Schule' },
    { schluessel: 'schulzweigempfehlung', label: 'Schulzweig-Empfehlung' }
];

/**
 * Erkennt anhand der Kopfzeilen, welche Spalte welches Feld enthält.
 * Findet ein Feld keinen Header-Treffer, wird - wo sinnvoll - die übliche
 * Spaltenposition geraten und in `geraten` vermerkt.
 */
export function erkenneSpalten(headerCols: string[], profileTags: string[] = []): SpaltenZuordnung {
    const headerColsLower = headerCols.map(h => h.trim().toLowerCase());
    const geraten: string[] = [];

    const istJ5 = profileTags.includes('Bläserklasse') || profileTags.includes('Singklasse');

    // Eine Spaltenposition zu raten ist nur sinnvoll, wenn es die Spalte überhaupt
    // gibt. Bei einer 4-spaltigen Datei auf Spalte 13 zu zeigen, hilft niemandem -
    // dann ist "nicht vorhanden" die ehrlichere Aussage.
    const findHeaderIdx = (pred: (h: string) => boolean, fallback: number, feld?: string): number => {
        const idx = headerColsLower.findIndex(pred);
        if (idx !== -1) return idx;
        if (fallback < 0 || fallback >= headerCols.length) return -1;
        if (feld) geraten.push(feld);
        return fallback;
    };
    const findHeaderIndices = (pred: (h: string) => boolean): number[] =>
        headerColsLower.map((h, i) => pred(h) ? i : -1).filter(i => i !== -1);

    // Vor „d1“ steht nichts, ein Zeichen oder „Name“: „Freund1“ und „Wunschkind1“ enden auf dieselben zwei Zeichen, und
    // aus den Freunden wurden Kinder, die getrennt werden.
    const isD = (h: string) => /trennung|trennen|getrennt von|dementi|darf nicht|no go|(^|[^\p{L}]|name)d[12]/u.test(h);
    const isW = (h: string) => (/wunsch|freund(?!lich)/.test(h) && !isD(h)) || h.includes('w1') || h.includes('w2');
    const wunschCols = findHeaderIndices(isW);
    const wunschNameCols = wunschCols.filter(i => !headerColsLower[i].includes('vorname'));
    const wunschVornameCols = wunschCols.filter(i => headerColsLower[i].includes('vorname'));

    const dCols = findHeaderIndices(isD);
    const dNameCols = dCols.filter(i => !headerColsLower[i].includes('vorname'));
    const dVornameCols = dCols.filter(i => headerColsLower[i].includes('vorname'));

    const merkeGeraten = (idx: number, feld: string) => {
        if (idx < 0 || idx >= headerCols.length) return -1;
        geraten.push(feld);
        return idx;
    };

    const w1Name = wunschNameCols.length > 0 ? wunschNameCols[0] : (dCols.length > 0 ? -1 : merkeGeraten(4, 'w1Name'));
    // Wurden Wunsch-Spalten per Header gefunden, aber keine Vorname-Spalte, enthält die
    // Name-Spalte bereits den vollen Namen → -1 (kein Anhängen).
    const w1Vorname = wunschVornameCols.length > 0 ? wunschVornameCols[0] : (wunschNameCols.length > 0 ? -1 : merkeGeraten(5, 'w1Vorname'));
    const w2Name = wunschNameCols.length > 1 ? wunschNameCols[1] : (wunschNameCols.length > 0 ? -1 : merkeGeraten(6, 'w2Name'));
    const w2Vorname = wunschVornameCols.length > 1 ? wunschVornameCols[1] : (wunschNameCols.length > 0 ? -1 : merkeGeraten(7, 'w2Vorname'));
    // Dritter Wunsch nur über Header, nie geraten.
    const w3Name = wunschNameCols.length > 2 ? wunschNameCols[2] : -1;
    const w3Vorname = wunschVornameCols.length > 2 ? wunschVornameCols[2] : -1;

    // Positionale Rückfallwerte für Trennungen nur, wenn die Datei GAR KEINE
    // Wunsch-/Trennungs-Header hat - sonst entstünden Phantom-Trennungen.
    const hatWunschOderTrennung = wunschCols.length > 0 || dCols.length > 0;
    const dn1Name = dNameCols.length > 0 ? dNameCols[0] : (hatWunschOderTrennung ? -1 : merkeGeraten(8, 'dn1Name'));
    const dn1Vorname = dVornameCols.length > 0 ? dVornameCols[0] : (dNameCols.length > 0 || hatWunschOderTrennung ? -1 : merkeGeraten(9, 'dn1Vorname'));
    const dn2Name = dNameCols.length > 1 ? dNameCols[1] : (dNameCols.length > 0 || hatWunschOderTrennung ? -1 : merkeGeraten(10, 'dn2Name'));
    const dn2Vorname = dVornameCols.length > 1 ? dVornameCols[1] : (dNameCols.length > 0 || hatWunschOderTrennung ? -1 : merkeGeraten(11, 'dn2Vorname'));

    const isSchulformHeader = (h: string) =>
        h.includes('schulform') || h.includes('zweig') || h.includes('typ') ||
        (h.includes('gym') && (h.includes('fö') || h.includes('foe') || h.includes('foer'))) ||
        h === 'schulzweig' || h === 'gym/fö' || h === 'gym/foe' || h === 'gym/foer' ||
        h === 'gym' || h === 'fö' || h === 'foe' || h === 'förderstufe' || h === 'förderklasse';

    const tags: Record<string, number> = {};
    for (const tag of profileTags) {
        const lowerTag = tag.toLowerCase().trim();
        let pred: (h: string) => boolean;
        if (lowerTag === 'tha') {
            pred = (h) => h === 'tha' || h === 'ta' || h.includes('teilhabeassistent') || h.includes('teilhabe-assistent') || h.includes('teilhabe assistent') || h.includes('integrationshelfer') || h.includes('i-helfer') || h.includes('teilhabe');
        } else if (lowerTag === 'vm') {
            pred = (h) => h === 'vm' || h.includes('vorbeugend') || h.includes('maßnahme') || h.includes('massnahme');
        } else if (lowerTag === 'bläserklasse') {
            pred = (h) => h.includes('bläserklasse') || h.includes('bläser') || h.includes('blaeserklasse') || h === 'bk';
        } else if (lowerTag === 'singklasse') {
            pred = (h) => h.includes('singklasse') || h.includes('sing') || h === 'sk';
        } else {
            pred = (h) => h === lowerTag;
        }
        const idx = headerColsLower.findIndex(pred);
        if (idx !== -1) tags[tag] = idx;
    }

    const felder: Omit<SpaltenZuordnung, 'tags' | 'geraten'> = {
        nachname: findHeaderIdx(h => (h.includes('nachname') || h.includes('name')) && !h.includes('vorname') && !isW(h) && !isD(h), 0, 'nachname'),
        vorname: findHeaderIdx(h => h.includes('vorname') && !isW(h) && !isD(h), 1, 'vorname'),
        geschlecht: findHeaderIdx(h => h.includes('geschlecht') || h === 'sex' || h === 'w/m' || h === 'm/w', 2, 'geschlecht'),
        alteKlasse: findHeaderIdx(
            h => (h.includes('klasse') || h.includes('alte') || h.includes('bisherige')) && !isW(h) && !isD(h) && !h.includes('bläser') && !h.includes('sing') && !istEigeneSpalte(h),
            profileTags.includes('Bläserklasse') ? -1 : 3, 'alteKlasse'),
        schulform: findHeaderIdx(isSchulformHeader, 12, 'schulform'),
        gym: findHeaderIdx(h => h === 'gym' || h === 'gymnasium', -1),
        w1Name, w1Vorname, w2Name, w2Vorname, w3Name, w3Vorname,
        dn1Name, dn1Vorname, dn2Name, dn2Vorname,
        // Im J5-Profil gibt es weder BKU noch Spanisch - dort nicht raten.
        bku: findHeaderIdx(h => h.includes('bku') || h.includes('bili'), istJ5 ? -1 : 13, 'bku'),
        spanisch: findHeaderIdx(h => h.includes('spanisch'), istJ5 ? -1 : 14, 'spanisch'),
        fsp: findHeaderIdx(h => h.includes('fsp') || h.includes('förderschwerpunkt') || h.includes('inklusion') || h.includes('ib') || h.includes('sonderpäd') || h.includes('förderbedarf'), 15, 'fsp'),
        grundschule: findHeaderIdx(h => h.includes('grundschule') || h.includes('abgebende') || h === 'gs' || h.includes('grund schule') || h.includes('herkunftsschule'), -1),
        schulzweigempfehlung: findHeaderIdx(h => h.includes('eignung') || h.includes('empfehlung') || h.includes('schulzweigempfehlung'), -1)
    };

    // Geraten wird nur, was noch nichts anderes ist, und eine Anschrift nie: Hatte eine Liste keine Wünsche, standen Straße
    // und Postleitzahl als Wunsch im Plan. In einer ohne Klassen war der erste Wunsch die bisherige Klasse.
    type Feld = keyof typeof felder;
    const istName = (feld: string) => feld === 'nachname' || feld === 'vorname';
    const vergeben = (feld: Feld) => isAddressColumn(headerColsLower[felder[feld]]) || istEigeneSpalte(headerCols[felder[feld]])
        || Object.values(tags).includes(felder[feld])
        || Object.entries(felder).some(([f, i]) => i === felder[feld] && !geraten.includes(f) && !(istName(f) && istName(feld)));
    const angabe = (feld: string) => feld.replace(/(Vorn|N)ame$/, ''); // Ein Wunsch in zwei Spalten ist eine Angabe.
    const daneben = new Set((geraten as Feld[]).filter(vergeben).map(angabe));
    for (const feld of (geraten as Feld[]).filter(f => daneben.has(angabe(f)))) {
        if (istName(feld)) {
            // Ohne Namen geht es nicht. Hat nur einer von beiden eine Spalte, stehen beide darin: „Ahorn, Mia“.
            const andere = feld === 'vorname' ? 'nachname' : 'vorname';
            if (felder[andere] >= 0 && !daneben.has(andere)) felder[feld] = felder[andere];
        } else {
            felder[feld] = -1;
            geraten.splice(geraten.indexOf(feld), 1);
        }
    }
    return { ...felder, tags, geraten };
}

/** Kopfzeilen einer Datei ermitteln (inkl. Trennzeichen und Vorschauzeilen). */
export function analysiereDatei(csvText: string, profileTags: string[] = []) {
    const separator = ermittleSeparator(csvText);
    const rows = parseCSVRows(csvText, separator).filter(r => r.some(c => (c || '').trim() !== ''));
    if (rows.length === 0) {
        return { headers: [] as string[], zuordnung: erkenneSpalten([], profileTags), vorschau: [] as string[][], separator, zeilen: 0 };
    }
    const headers = kuerzeKopfzeile(rows[0]);
    return {
        headers,
        zuordnung: erkenneSpalten(headers, profileTags),
        vorschau: rows.slice(1, 6).map(r => r.slice(0, headers.length)),
        separator,
        zeilen: rows.length - 1
    };
}

/**
 * Trennzeichen nach der ersten Zeile. Ein Strichpunkt geht vor, wie viele Kommas auch dastehen: Mit der Überschrift
 * „Wunsch 1 (Name, Vorname)“ galt eine Liste sonst als kommagetrennt und war unlesbar. In Anführungszeichen zählt keins.
 */
function ermittleSeparator(csvText: string): string {
    const kopf = csvText.split(/\r?\n/, 1)[0].replace(/"[^"]*("|$)/g, '');
    return kopf.includes(',') && !kopf.includes(';') ? ',' : ';';
}

/** Entfernt angehängte "Neue Klasse"-Spalten (kommen aus einem früheren Export). */
function kuerzeKopfzeile(headerCols: string[]): string[] {
    const cols = headerCols.slice();
    while (cols.length > 0 && cols[cols.length - 1].trim().toLowerCase() === 'neue klasse') cols.pop();
    return cols;
}

export function parseCSV(csvText: string, profileTags: string[] = [], zuordnungVorgabe?: SpaltenZuordnung): ParsedCSVResult {
    let rawStudentsData: Student[] = [];
    let warnings: string[] = [];
    let error: string | null = null;
    const spalten: Spaltennamen = {}, quellen: Spaltennamen = {};

    const separator = ermittleSeparator(csvText);
    const allRows = parseCSVRows(csvText, separator);
    const nonEmptyRows = allRows.filter(r => r.some(c => (c || '').trim() !== ''));

    let columnsToRemove = 0;
    let cleanedHeaderColCount = 0;
    let csvHeaders = '';

    if (nonEmptyRows.length > 0) {
        let headerCols = nonEmptyRows[0].slice();
        const originalHeaderColCount = headerCols.length;
        
        while (headerCols.length > 0 && headerCols[headerCols.length - 1].trim().toLowerCase() === 'neue klasse') {
            headerCols.pop();
        }
        
        csvHeaders = headerCols.join(separator);
        cleanedHeaderColCount = headerCols.length;
        columnsToRemove = originalHeaderColCount - cleanedHeaderColCount;

    // Eindeutige rawData-Schlüssel pro Spalte vorberechnen. Identische Header
    // (z.B. zwei "Darf nicht mit Vorname"-Spalten) würden sich sonst im rawData-
    // Objekt gegenseitig überschreiben und beim Export verloren gehen. Excel-Stil-
    // Suffix " (2)" bleibt re-import-fähig (Matcher prüft 'darf nicht'+'vorname').
    const headerKeyByIndex: string[] = [];
    const seenHeaders = new Map<string, number>();
    headerCols.forEach((header) => {
        const h = header.trim();
        // Leere Header, Adress-/Kontaktspalten und die eigene überspringen (kein rawData-Key).
        if (!h || isAddressColumn(h.toLowerCase()) || istEigeneSpalte(h)) { headerKeyByIndex.push(''); return; }
        const count = seenHeaders.get(h) || 0;
        seenHeaders.set(h, count + 1);
        headerKeyByIndex.push(count === 0 ? h : `${h} (${count + 1})`);
    });

    const headerColsLower = headerCols.map(h => h.trim().toLowerCase());

    // Spaltenzuordnung: entweder vom Import-Assistenten vorgegeben oder automatisch erkannt.
    const zuordnung = zuordnungVorgabe ?? erkenneSpalten(headerCols, profileTags);
    const {
        nachname: idxNachname, vorname: idxVorname, geschlecht: idxGeschlecht,
        alteKlasse: idxAlteKlasse, schulform: idxSchulform, gym: idxGym,
        w1Name: idxW1Name, w1Vorname: idxW1Vorname,
        w2Name: idxW2Name, w2Vorname: idxW2Vorname,
        w3Name: idxW3Name, w3Vorname: idxW3Vorname,
        dn1Name: idxD1Name, dn1Vorname: idxD1Vorname,
        dn2Name: idxD2Name, dn2Vorname: idxD2Vorname,
        bku: idxBku, spanisch: idxSpanisch, fsp: idxFSP,
        grundschule: idxGrundschule, schulzweigempfehlung: idxSchulzweigempfehlung
    } = zuordnung;

    const tagIndices = Object.entries(zuordnung.tags).map(([tag, idx]) => ({ tag, idx }));

    // Die Ausgabe schreibt geänderte Angaben später unter diese Überschriften. Was nur nach der Stelle geraten ist,
    // gehört nicht dazu: Dort kann auch das Geburtsdatum stehen, und das überschriebe sie dann.
    for (const { schluessel, pflicht } of FELD_BESCHRIFTUNGEN) {
        const name = headerKeyByIndex[zuordnung[schluessel] as number];
        if (!name) continue;
        quellen[schluessel] = name;
        if (pflicht || !zuordnung.geraten.includes(schluessel)) spalten[schluessel] = name;
    }
    for (const { tag, idx } of tagIndices) {
        if (headerKeyByIndex[idx]) quellen[`merkmal:${tag}`] = spalten[`merkmal:${tag}`] = headerKeyByIndex[idx];
    }

    // Die Zweig-Spalte ist nur dann massgeblich, wenn sie wirklich per Kopfzeile
    // erkannt (oder vom Nutzer gesetzt) wurde - nicht wenn sie nur geraten ist.
    const hasSchulformHeader = idxSchulform >= 0 && !zuordnung.geraten.includes('schulform');

    const hasJ7Headers = headerColsLower.some(h => h.includes('bku') || h.includes('bili') || h.includes('spanisch'));
    const hasJ5Headers = headerColsLower.some(h => h.includes('bläser') || h.includes('sing') || h === 'gym' || h === 'gymnasium');
    const isActiveJ5 = profileTags.includes('Bläserklasse') || profileTags.includes('Singklasse');

    if (isActiveJ5 && hasJ7Headers && !hasJ5Headers) {
        warnings.push("Warnung: Die CSV-Datei enthält Spalten für 'BKU' oder 'Spanisch', was auf das Profil 'Jahrgang 7' hindeutet. Du befindest dich aktuell im Profil 'Jahrgang 5'.");
    } else if (!isActiveJ5 && hasJ5Headers && !hasJ7Headers) {
        warnings.push("Warnung: Die CSV-Datei enthält Spalten für 'Bläser' oder 'Singklasse', was auf das Profil 'Jahrgang 5' hindeutet. Du befindest dich aktuell im Profil 'Jahrgang 7'.");
    }

    for (let rowIndex = 1; rowIndex < nonEmptyRows.length; rowIndex++) {
        let cols = nonEmptyRows[rowIndex];
        if (columnsToRemove > 0) {
            cols = cols.slice(0, cleanedHeaderColCount);
        }
        if (cols.length <= Math.max(idxNachname, idxVorname)) continue;

        const rawNachname = tryFixUTF8Garbage(cols[idxNachname] || "");
        const rawVorname = tryFixUTF8Garbage(cols[idxVorname] || "");

        const rawData: Record<string, string> = {};
        headerCols.forEach((_header, index) => {
            const key = headerKeyByIndex[index];
            if (key && index < cols.length) {
                rawData[key] = tryFixUTF8Garbage(cols[index] || "").trim();
            }
        });

        let vorname = "";
        let nachname = "";

        if (rawNachname.includes(',') && (!rawVorname || rawVorname === rawNachname)) {
            const parts = rawNachname.split(',');
            nachname = cleanName(parts[0], false);
            const splitVorname = parts.slice(1).map(p => p.trim()).join(' ');
            if (rawVorname && idxVorname !== -1 && idxVorname !== idxNachname) {
                vorname = cleanName(rawVorname, false);
            } else {
                vorname = cleanName(splitVorname, false);
            }
        } else if (idxVorname === idxNachname) {
            // Beide in einer Spalte, aber ohne Komma: „Ahorn Mia“ hieß sonst Ahorn Mia Ahorn Mia.
            const worte = rawNachname.trim().split(/\s+/);
            vorname = worte.length > 1 ? cleanName(worte.pop()!, false) : '';
            nachname = cleanName(worte.join(' '), false);
        } else {
            nachname = cleanName(rawNachname, false);
            vorname = cleanName(rawVorname, false);
        }

        let fullname = cleanName(nachname + " " + vorname, false);
        
        if (!fullname) continue;
        
        const isCheckboxChecked = (val: string | undefined) => ['x', 'ja', 'yes', 'true', '1', 'y', 'j', 'wahr', 'w', 'v', 'gym', 'gymnasium'].includes(val?.trim().toLowerCase() || '');
        
        let schulform = 'R';
        let statusUngeklaert = false;
        if (idxGym >= 0) {
            const isGym = isCheckboxChecked(cols[idxGym]);
            schulform = isGym ? 'R' : 'H';
        } else {
            // Die explizite Zweig-/Schulform-Spalte (erste Spalte: GYM=Gymnasium, F=Förderstufe)
            // sagt, wohin das Kind tatsächlich kommt, und ist daher maßgeblich. Die Eignung ist
            // nur eine Empfehlung und dient als Fallback. Ohne echte Zweig-Spalte (nur positionaler
            // Fallback, z.B. Profil J7) behält die Eignung Vorrang wie bisher.
            const zweigRaw = (hasSchulformHeader && cols[idxSchulform]?.trim())
                ? cleanName(tryFixUTF8Garbage(cols[idxSchulform]), false).toUpperCase().trim() : '';
            const eignungRaw = (idxSchulzweigempfehlung >= 0 && cols[idxSchulzweigempfehlung]?.trim())
                ? cleanName(tryFixUTF8Garbage(cols[idxSchulzweigempfehlung]), false).toUpperCase().trim() : '';

            let rawSchulform = '';
            if (zweigRaw) {
                rawSchulform = zweigRaw;
            } else if (eignungRaw) {
                rawSchulform = eignungRaw;
            } else if (idxSchulform >= 0 && cols[idxSchulform]?.trim()) {
                rawSchulform = cleanName(tryFixUTF8Garbage(cols[idxSchulform]), false).toUpperCase().trim();
            }

            if (!rawSchulform) {
                schulform = 'schwebend';
                statusUngeklaert = true;
            } else if (rawSchulform.startsWith('H') || rawSchulform.includes('HAUPT') || rawSchulform.startsWith('F') || rawSchulform.includes('FÖ') || rawSchulform.includes('FOE')) {
                schulform = 'H';
            } else if (rawSchulform.startsWith('R') || rawSchulform.includes('REAL') || rawSchulform.startsWith('G') || rawSchulform.includes('GYM')) {
                schulform = 'R';
            } else {
                schulform = 'schwebend';
                statusUngeklaert = true;
            }
        }
        
        let bku = isCheckboxChecked(cols[idxBku]);
        let spanisch = isCheckboxChecked(cols[idxSpanisch]);

        // J5-Profil hat keine BKU/Spanisch-Spalten; Fallback-Spaltenwerte zurücksetzen
        if (isActiveJ5) {
            bku = false;
            spanisch = false;
        }

        const val = cols[idxGeschlecht]?.trim().toLowerCase() || "";
        let geschlecht = "";
        let geschlechtGeraten = false;
        if (val.startsWith('w') || val.startsWith('f') || val.includes('mäd') || val === 'weiblich') {
            geschlecht = "W";
        } else if (val.startsWith('m') || val.startsWith('j') || val === 'männlich') {
            geschlecht = "M";
        } else {
            // Notbehelf ohne verwertbare Spalte: Endung des Vornamens. Das ist eine
            // Schätzung und liegt bei Namen wie Andrea, Luca, Noah oder Elia daneben.
            // Sie fliesst in den Geschlechter-Ausgleich ein, deshalb wird sie markiert
            // und in der Analyse unter "Warnungen" aufgeführt statt still zu wirken.
            geschlecht = (['a', 'e', 'i', 'y'].includes(vorname.slice(-1).toLowerCase()) ? "W" : "M");
            geschlechtGeraten = true;
        }

        const customTags: Record<string, boolean> = {};
        tagIndices.forEach(({ tag, idx }) => {
            // Neben "x"/"ja"/"1" auch den Fall erkennen, dass in der Spalte der
            // Tag-Name selbst steht (z.B. Zelle "Bläserklasse" statt "x").
            const cell = (cols[idx] || '').trim().toLowerCase();
            const tagLower = tag.toLowerCase();
            const matchesTagWord = cell !== '' && (cell.includes(tagLower) || (cell.length >= 4 && tagLower.includes(cell)));
            customTags[tag] = isCheckboxChecked(cols[idx]) || matchesTagWord;
        });

        if (customTags['BKU'] !== undefined) bku = customTags['BKU'];
        if (customTags['Spanisch'] !== undefined) spanisch = customTags['Spanisch'];

        // J5-Sicherung (nur ohne explizite "Gym"-Checkbox-Spalte): In Jahrgang 5 gibt es
        // ausschließlich Gymnasium (GYM) oder Förderstufe. Die Zweig-Spalte enthielt
        // ursprünglich ein "x" und wurde auf GYM/F umgestellt – ist eine Zelle leer oder
        // unklar (z.B. Restzeichen aus der x-Umstellung), zählt der Schüler zur Förderstufe
        // statt 'schwebend'. Bläser-/Singklassen-Schüler gehören immer ins Gymnasium.
        if (isActiveJ5 && idxGym < 0) {
            const zweigVal = hasSchulformHeader ? cleanName(tryFixUTF8Garbage(cols[idxSchulform] || ''), false).toUpperCase() : '';
            const eignungVal = idxSchulzweigempfehlung >= 0 ? cleanName(tryFixUTF8Garbage(cols[idxSchulzweigempfehlung] || ''), false).toUpperCase() : '';
            // Die Eignung zählt nur, wenn die Zweig-Spalte nichts sagt: Wer trotz Eignung in die Förderstufe geht, saß
            // sonst im Gymnasium.
            const zweigSagtFoerderstufe = zweigVal !== '' && schulform === 'H';
            const saysGym = zweigVal.includes('GYM') || zweigVal === 'G' || (!zweigSagtFoerderstufe && eignungVal.includes('GYM'));
            if (customTags['Bläserklasse'] || customTags['Singklasse'] || saysGym) {
                schulform = 'R';
            } else {
                schulform = 'H';
            }
            statusUngeklaert = false;
        }

        const fspVal = (cols[idxFSP] || '').trim().toUpperCase();
        let hasFSP = false;
        if (fspVal) {
            if (fspVal.includes('IB')) {
                hasFSP = true;
            }
            if (fspVal.includes('FSP') || fspVal.includes('INKLUSION') || fspVal === 'X' || fspVal === 'JA' || fspVal === 'TRUE' || fspVal === '1' || fspVal === 'J') {
                hasFSP = true;
            }
        }

        rawStudentsData.push(kurseNachZweig({
            id: rowIndex,
            nachname: nachname,
            vorname: vorname,
            fullname: fullname,
            geschlecht: geschlecht,
            geschlechtGeraten: geschlechtGeraten,
            alteKlasse: cleanName(tryFixUTF8Garbage(cols[idxAlteKlasse] || ""), false),
            w1: cleanSep(getFullName(cols, idxW1Name, idxW1Vorname)),
            w2: cleanSep(getFullName(cols, idxW2Name, idxW2Vorname)),
            w3: cleanSep(getFullName(cols, idxW3Name, idxW3Vorname)),
            dn1: cleanSep(getFullName(cols, idxD1Name, idxD1Vorname)),
            dn2: cleanSep(getFullName(cols, idxD2Name, idxD2Vorname)),
            rawW1: cleanSep(getFullName(cols, idxW1Name, idxW1Vorname)),
            rawW2: cleanSep(getFullName(cols, idxW2Name, idxW2Vorname)),
            rawW3: cleanSep(getFullName(cols, idxW3Name, idxW3Vorname)),
            rawDn1: cleanSep(getFullName(cols, idxD1Name, idxD1Vorname)),
            rawDn2: cleanSep(getFullName(cols, idxD2Name, idxD2Vorname)),
            schulform: schulform,
            bku: bku,
            spanisch: spanisch,
            zugewiesenZu: null,
            isLocked: false,
            hasFSP: hasFSP,
            grundschule: idxGrundschule >= 0 ? cleanName(tryFixUTF8Garbage(cols[idxGrundschule] || ""), false) : "",
            schulzweigempfehlung: idxSchulzweigempfehlung >= 0 ? cleanName(tryFixUTF8Garbage(cols[idxSchulzweigempfehlung] || ""), false) : "",
            customTags: customTags,
            statusUngeklaert: statusUngeklaert,
            rawData: rawData
        }));
        
    }

    // Check for duplicate names
    const nameMap = new Map<string, { count: number; originalName: string }>();
    rawStudentsData.forEach(s => {
        const key = s.fullname.toLowerCase();
        const existing = nameMap.get(key);
        if (existing) {
            existing.count += 1;
        } else {
            nameMap.set(key, { count: 1, originalName: s.fullname });
        }
    });

    const dupNames: string[] = [];
    for (const val of nameMap.values()) {
        if (val.count > 1) {
            dupNames.push(val.originalName);
        }
    }

    if (dupNames.length > 0) {
        warnings.push(`Namenskollisionen gefunden! Folgende Namen kommen mehrfach vor:\n${dupNames.join('\n')}\nDies kann zu Fehlern führen.`);
    }

    if (rawStudentsData.length === 0) {
        error = "Es konnten keine Schülerdaten eingelesen werden. Bitte das CSV Format prüfen.";
    }
    } else {
        error = "Die CSV-Datei ist leer oder enthält keine gültigen Zeilen.";
    }

    return {
        students: rawStudentsData,
        spalten,
        quellen,
        csvHeaders,
        csvSeparator: separator,
        warnings,
        error
    };
}

/**
 * Was zu diesen Kindern in der Datei stand: liest die gemerkten Zeilen noch einmal, genau wie beim Einlesen.
 * Wer von Hand dazukam, hat keine Zeile und fehlt im Ergebnis.
 */
export function liesWieInDerDatei(kinder: Student[], kopf: string[], spalten: Spaltennamen, profileTags: string[]): Map<number, Student> {
    const mitZeile = kinder.filter(s => kopf.some(k => s.rawData?.[k]));
    const zeile = (zellen: string[]) => zellen.map(z => `"${z.replaceAll('"', '""')}"`).join(';');
    const stelle = (feld: string) => kopf.indexOf(spalten[feld]);
    const zuordnung = {
        ...Object.fromEntries(FELD_BESCHRIFTUNGEN.map(f => [f.schluessel, stelle(f.schluessel)])),
        tags: Object.fromEntries(profileTags.map(t => [t, stelle(`merkmal:${t}`)]).filter(([, i]) => (i as number) >= 0)),
        geraten: []
    } as unknown as SpaltenZuordnung;
    const { students } = parseCSV([kopf, ...mitZeile.map(s => kopf.map(k => s.rawData[k] ?? ''))].map(zeile).join('\n'), profileTags, zuordnung);
    return new Map(students.map(s => [mitZeile[s.id - 1].id, s]));
}
