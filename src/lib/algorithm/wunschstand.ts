import type { Student } from '../types';
import { musikprofil } from './klassen';

/**
 * Was aus einem Wunsch geworden ist:
 *
 *  - `erfuellt`    ein Kind dieses Namens sitzt in derselben Klasse
 *  - `offen`       ginge, ist aber nicht erfüllt
 *  - `unmoeglich`  keine Verteilung kann oder darf ihn erfüllen: Der Partner ist im anderen
 *                  Zweig, gehört in eine andere Musikklasse, oder die beiden sollen getrennt sein
 *  - `unbekannt`   der Name steht nicht in der Liste (Tippfehler)
 *
 * Diese Definition stand dreimal im Projekt und war auseinandergelaufen: Die Karte nannte
 * einen Wunsch über die Musikklassen hinweg "unmöglich", die Kennzahl zählte ihn als
 * Misserfolg und die Bewertung hielt ihn für erfüllbar. Jetzt fragen alle hier nach.
 */
export type Wunschstand = 'erfuellt' | 'offen' | 'unmoeglich' | 'unbekannt';

/** Kleingeschriebener Vollname -> alle Kinder dieses Namens (siehe namensIndex.ts). */
type NachName = Map<string, Student[]>;

const KEINE: Student[] = [];

const heisst = (s: Student, name: string | undefined) => !!name && s.fullname.toLowerCase() === name.toLowerCase();

/** Eine Trennung gilt für beide, auch wenn nur eines der Kinder sie eingetragen hat. */
export function sindGetrennt(a: Student, b: Student): boolean {
    return heisst(b, a.dn1) || heisst(b, a.dn2) || heisst(a, b.dn1) || heisst(a, b.dn2);
}

/**
 * Könnten beide in dieselbe Klasse? Gleicher Zweig, gleiches Musikprofil, keine Trennung.
 *
 * Dass ein Wunsch einer Trennung widerspricht, kommt vor: Das Kind trägt den Freund ein,
 * die Lehrkraft die Trennung. Als erfüllbar gezählt stünde es dann dauerhaft als "ohne
 * Wunschkind" da, und sein Zweitwunsch rückte nicht auf.
 */
export function koennenZusammen(a: Student, b: Student, profileId: string | undefined): boolean {
    return a.schulform === b.schulform
        && musikprofil(a, profileId) === musikprofil(b, profileId)
        && !sindGetrennt(a, b);
}

/**
 * Alle anderen Kinder dieses Namens, mit denen der Wunsch aufgehen könnte. Bei
 * Namensgleichen genügt eines – dieselbe Regel, nach der auch Trennungen gelten.
 */
export function moeglichePartner(
    s: Student, wunsch: string | undefined, nachName: NachName, profileId: string | undefined
): Student[] {
    const traeger = wunsch ? nachName.get(wunsch.toLowerCase()) : undefined;
    return traeger?.filter(t => t.id !== s.id && koennenZusammen(s, t, profileId)) ?? KEINE;
}

export function wunschErfuellbar(
    s: Student, wunsch: string | undefined, nachName: NachName, profileId: string | undefined
): boolean {
    return moeglichePartner(s, wunsch, nachName, profileId).length > 0;
}

/** @returns null, wenn es keinen Wunsch gibt – auch der auf sich selbst ist keiner. */
export function beurteileWunsch(
    s: Student, wunsch: string | undefined, nachName: NachName, profileId: string | undefined
): Wunschstand | null {
    if (!wunsch) return null;
    const traeger = nachName.get(wunsch.toLowerCase());
    if (!traeger) return 'unbekannt';
    const andere = traeger.filter(t => t.id !== s.id);
    if (andere.length === 0) return null;
    // Erfüllt geht vor: Sitzt der Partner trotz anderen Profils mit in der Klasse, weil
    // sie von Hand oder mangels Platz gemischt ist, dann ist der Wunsch eben erfüllt.
    if (s.zugewiesenZu && andere.some(t => t.schulform === s.schulform && t.zugewiesenZu === s.zugewiesenZu)) {
        return 'erfuellt';
    }
    return wunschErfuellbar(s, wunsch, nachName, profileId) ? 'offen' : 'unmoeglich';
}

/** Ein Kind, das zusammen mit einem Freund sein könnte und es mit keinem ist. */
export function bliebOhneWunsch(staende: (Wunschstand | null)[]): boolean {
    return staende.includes('offen') && !staende.includes('erfuellt');
}
