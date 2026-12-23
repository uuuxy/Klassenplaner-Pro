import { cleanName } from '../utils/stringUtils';
import type { Student } from '../types';

export function getLevenshteinDistance(a: string, b: string): number {
    const matrix: number[][] = [];
    for (let i = 0; i <= b.length; i++) {
        matrix[i] = [i];
    }
    for (let j = 0; j <= a.length; j++) {
        matrix[0][j] = j;
    }
    for (let i = 1; i <= b.length; i++) {
        for (let j = 1; j <= a.length; j++) {
            if (b.charAt(i - 1) === a.charAt(j - 1)) {
                matrix[i][j] = matrix[i - 1][j - 1];
            } else {
                matrix[i][j] = Math.min(
                    matrix[i - 1][j - 1] + 1, // substitution
                    matrix[i][j - 1] + 1,     // insertion
                    matrix[i - 1][j] + 1      // deletion
                );
            }
        }
    }
    return matrix[b.length][a.length];
}

/**
 * Vorberechneter Index über die Schülerliste. Ohne ihn ist jede Namensauflösung O(n)
 * inklusive Tokenisierung und Levenshtein pro Schüler – bei 5 Feldern × n Schülern also
 * O(n²) pro recalculateRelations()-Lauf, und der läuft bei JEDER Schüleränderung.
 * Der Index wird einmal pro Lauf gebaut und über `resolveStudentName` weitergereicht.
 */
export interface NameIndex {
    /** Kleingeschriebener Vollname → Schüler in Listenreihenfolge (für Exact-Match). */
    byLowerName: Map<string, Student[]>;
    /** Schulform → vorbereitete Einträge (Tokens bereits zerlegt). */
    byForm: Map<string, IndexEntry[]>;
    all: IndexEntry[];
    /** Memoisierung pro (Schulform, gesuchter Name) innerhalb eines Laufs. */
    cache: Map<string, string>;
}

interface IndexEntry {
    s: Student;
    lower: string;
    tokens: string[];
}

export function buildNameIndex(students: Student[]): NameIndex {
    const byLowerName = new Map<string, Student[]>();
    const byForm = new Map<string, IndexEntry[]>();
    const all: IndexEntry[] = [];

    for (const s of students) {
        const lower = s.fullname.toLowerCase();
        let arr = byLowerName.get(lower);
        if (!arr) { arr = []; byLowerName.set(lower, arr); }
        arr.push(s);

        const entry: IndexEntry = { s, lower, tokens: splitTokens(lower) };
        all.push(entry);
        let formArr = byForm.get(s.schulform);
        if (!formArr) { formArr = []; byForm.set(s.schulform, formArr); }
        formArr.push(entry);
    }

    return { byLowerName, byForm, all, cache: new Map() };
}

function splitTokens(lower: string): string[] {
    return lower.split(/[\s\-]+/).filter(t => t.length > 0);
}

export function resolveStudentName(
    name: string,
    allStudents: Student[],
    filterSchulform?: string,
    index?: NameIndex
): string {
    if (!name) return "";
    const cleaned = cleanName(name).trim();
    if (!cleaned) return "";

    const lowerCleaned = cleaned.toLowerCase();

    if (index) {
        const cacheKey = (filterSchulform || '') + '|' + lowerCleaned;
        const cached = index.cache.get(cacheKey);
        if (cached !== undefined) return cached;
        const resolved = resolveWithIndex(cleaned, lowerCleaned, filterSchulform, index);
        index.cache.set(cacheKey, resolved);
        return resolved;
    }

    // First try: match within the same school form (if filterSchulform is provided)
    if (filterSchulform) {
        const sameTrackStudents = allStudents.filter(p => p.schulform === filterSchulform);
        const sameTrackCandidates = findCandidates(lowerCleaned, sameTrackStudents);
        if (sameTrackCandidates.length === 1) {
            return sameTrackCandidates[0].fullname;
        }
        // If there are multiple matches in the same track, it's ambiguous
        if (sameTrackCandidates.length > 1) {
            return cleaned;
        }
    }

    // Fallback: search across all students
    const allCandidates = findCandidates(lowerCleaned, allStudents);
    if (allCandidates.length === 1) {
        return allCandidates[0].fullname;
    }

    return cleaned; // Fallback to cleaned original
}

function resolveWithIndex(
    cleaned: string,
    lowerCleaned: string,
    filterSchulform: string | undefined,
    index: NameIndex
): string {
    if (filterSchulform) {
        const entries = index.byForm.get(filterSchulform) || [];
        const hits = findCandidatesIndexed(lowerCleaned, entries, index, filterSchulform);
        if (hits.length === 1) return hits[0].fullname;
        if (hits.length > 1) return cleaned;
    }

    const allHits = findCandidatesIndexed(lowerCleaned, index.all, index, undefined);
    if (allHits.length === 1) return allHits[0].fullname;

    return cleaned;
}

function findCandidatesIndexed(
    lowerCleaned: string,
    entries: IndexEntry[],
    index: NameIndex,
    filterSchulform: string | undefined
): Student[] {
    // 1. Direct match (case-insensitive) – O(1) statt O(n)
    const exact = index.byLowerName.get(lowerCleaned);
    if (exact) {
        const hit = filterSchulform
            ? exact.find(s => s.schulform === filterSchulform)
            : exact[0];
        if (hit) return [hit];
    }

    // 2. Token-based matching
    const inputTokens = splitTokens(lowerCleaned);
    if (inputTokens.length === 0) return [];
    // Safeguard: If query has only 1 token, require it to be at least 2 characters long
    if (inputTokens.length === 1 && inputTokens[0].length < 2) return [];

    const minRequiredMatches = inputTokens.length >= 2 ? 2 : 1;
    const exakteTreffer: Student[] = [];
    const unscharfeTreffer: Student[] = [];

    for (const entry of entries) {
        const targetTokens = entry.tokens;
        const matchedIndices = new Set<number>();
        let matchedInputCount = 0;
        let nurExakt = true;

        for (const inToken of inputTokens) {
            for (let i = 0; i < targetTokens.length; i++) {
                if (matchedIndices.has(i)) continue;
                if (tokensMatch(inToken, targetTokens[i])) {
                    matchedIndices.add(i);
                    matchedInputCount++;
                    if (inToken !== targetTokens[i]) nurExakt = false;
                    break;
                }
            }
        }

        const matchedCount = matchedIndices.size;
        const isSubset = matchedCount === targetTokens.length || matchedInputCount === inputTokens.length;
        if (isSubset && matchedCount >= minRequiredMatches) {
            (nurExakt ? exakteTreffer : unscharfeTreffer).push(entry.s);
        }
    }
    // Identische Regel wie in findCandidates: exakte Treffer schlagen unscharfe.
    return exakteTreffer.length > 0 ? exakteTreffer : unscharfeTreffer;
}

/**
 * Entspricht exakt der Match-Regel aus findCandidates, bricht aber früh ab:
 * Der grösste akzeptierte Abstand ist 2, also können Tokens mit einem
 * Längenunterschied > 2 nie matchen – das spart den teuren DP-Aufbau.
 */
function tokensMatch(inToken: string, tgToken: string): boolean {
    if (inToken === tgToken) return true;
    const maxAllowed = (inToken.length > 4 && tgToken.length > 4) ? 2 : (inToken.length > 2 ? 1 : 0);
    if (maxAllowed === 0) return false;
    if (Math.abs(inToken.length - tgToken.length) > maxAllowed) return false;
    const dist = boundedLevenshtein(inToken, tgToken, maxAllowed);
    return dist <= maxAllowed;
}

/** Zwei-Zeilen-Levenshtein mit Abbruch, sobald die Schranke überschritten ist. */
function boundedLevenshtein(a: string, b: string, max: number): number {
    const n = a.length;
    const m = b.length;
    let prev = new Array<number>(m + 1);
    let curr = new Array<number>(m + 1);
    for (let j = 0; j <= m; j++) prev[j] = j;

    for (let i = 1; i <= n; i++) {
        curr[0] = i;
        let rowMin = curr[0];
        for (let j = 1; j <= m; j++) {
            const cost = a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1;
            const v = Math.min(prev[j - 1] + cost, curr[j - 1] + 1, prev[j] + 1);
            curr[j] = v;
            if (v < rowMin) rowMin = v;
        }
        if (rowMin > max) return max + 1;
        const tmp = prev; prev = curr; curr = tmp;
    }
    return prev[m];
}

// Helper function to find candidate matches in a subset of students
export function findCandidates(lowerCleaned: string, studentsList: Student[]): Student[] {
    // 1. Direct match (case-insensitive)
    const exactMatch = studentsList.find(p => p.fullname.toLowerCase() === lowerCleaned);
    if (exactMatch) {
        return [exactMatch];
    }

    // 2. Token-based matching
    const inputTokens = lowerCleaned.split(/[\s\-]+/).filter(t => t.length > 0);
    if (inputTokens.length === 0) return [];

    // Exakte und unscharfe Treffer getrennt sammeln (siehe Rückgabe unten).
    const exakteTreffer: Student[] = [];
    const unscharfeTreffer: Student[] = [];

    for (const p of studentsList) {
        const targetLower = p.fullname.toLowerCase();
        const targetTokens = targetLower.split(/[\s\-]+/).filter(t => t.length > 0);

        const matchedIndices = new Set<number>();
        let matchedInputCount = 0;
        let nurExakt = true;

        for (const inToken of inputTokens) {
            for (let i = 0; i < targetTokens.length; i++) {
                if (matchedIndices.has(i)) continue;
                const tgToken = targetTokens[i];

                const dist = getLevenshteinDistance(inToken, tgToken);
                const isMatch = dist === 0 ||
                                (dist === 1 && inToken.length > 2) ||
                                (dist === 2 && inToken.length > 4 && tgToken.length > 4);

                if (isMatch) {
                    matchedIndices.add(i);
                    matchedInputCount++;
                    if (dist !== 0) nurExakt = false;
                    break;
                }
            }
        }

        // A match is successful if one token set is a subset of the other (bidirectional).
        // If the query has multiple tokens, we require at least 2 matching tokens to avoid false matches.
        // If the query has only 1 token, we require at least 1 matching token.
        const matchedCount = matchedIndices.size;
        const isSubset = matchedCount === targetTokens.length || matchedInputCount === inputTokens.length;
        const minRequiredMatches = inputTokens.length >= 2 ? 2 : 1;
        let matchesAll = isSubset && matchedCount >= minRequiredMatches;
        
        // Safeguard: If query has only 1 token, require it to be at least 2 characters long
        if (inputTokens.length === 1 && inputTokens[0].length < 2) {
            matchesAll = false;
        }

        if (matchesAll) {
            (nurExakt ? exakteTreffer : unscharfeTreffer).push(p);
        }
    }

    // Exakte Treffer schlagen unscharfe.
    //
    // Ohne diese Trennung erzeugte ein Wunsch wie "Marie" in echten Daten neun
    // Kandidaten: die Unschärfe (Abstand 2) zog Marvin, Marcel und Marco herein
    // und über den Nachnamen sogar Maier. Die EINE echte Marie ging darin unter,
    // resolveStudentName hielt den Namen für mehrdeutig und verwarf den Wunsch.
    // Gibt es dagegen mehrere exakte Träger (vier Ninas), bleibt es zu Recht
    // mehrdeutig - die Unschärfe soll Tippfehler auffangen, nicht raten.
    return exakteTreffer.length > 0 ? exakteTreffer : unscharfeTreffer;
}
