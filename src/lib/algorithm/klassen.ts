import type { Klasse, Student } from '../types';

/**
 * Wie viele Plätze ein Schüler in einer Klasse belegt.
 *
 * Ein Schüler mit Förderschwerpunkt bindet doppelt so viel Betreuung, deshalb zählt
 * er bei der Kapazität doppelt. Diese Regel stand sechsmal unabhängig im Projekt –
 * Gerüst, Bewertung, Verteiler, Kennzahlen – und steht jetzt nur noch hier, damit
 * eine Änderung des Gewichts nicht an einer Stelle vergessen wird.
 */
export function platzbedarf(s: Pick<Student, 'hasFSP'>): number {
    return s.hasFSP ? 2 : 1;
}

/**
 * Belegung einer Klasse in Plätzen statt in Köpfen (siehe platzbedarf).
 * Auf der Klassenkarte erscheint diese Zahl als "Eff".
 */
export function getEffectiveSize(klasse: Klasse): number {
    let size = 0;
    klasse.mitglieder.forEach(m => {
        size += platzbedarf(m);
    });
    return size;
}

/**
 * Überfüllt ist eine Klasse ab dem ersten Platz zu viel – so rechnet auch die Verteilung.
 *
 * Karte und Hinweisliste schlugen früher erst ab zwei Plätzen an, der Kopfbereich schon
 * ab einem: Oben stand "1 Klasse überfüllt", und nirgends war zu sehen, welche.
 *
 * In der Sammelklasse zählt nicht, was die IB-Kinder allein belegen: Sie gehören alle dorthin,
 * auch wenn es mehr sind, als Plätze eingestellt sind (siehe istSammelklasse).
 */
export function istUeberfuellt(klasse: Klasse, sammelklasse: boolean): boolean {
    return getEffectiveSize(klasse) > (sammelklasse ? Math.max(klasse.max, ibPlaetze(klasse)) : klasse.max);
}

/** Plätze, die in dieser Klasse Kinder mit Förderschwerpunkt belegen. */
export function ibPlaetze(klasse: Klasse): number {
    return klasse.mitglieder.reduce((summe, m) => summe + (m.hasFSP ? platzbedarf(m) : 0), 0);
}

/**
 * Gehören in diesem Zweig alle IB-Kinder in dieselbe, vorher feststehende Klasse?
 *
 * So hat es die Schule für die Förderstufe des Jahrgangs 5 festgelegt: Alle kommen in die 05F1,
 * auch über die eingestellten Plätze hinaus. Nur eine Trennung geht vor. Anderswo wird bloß
 * gebündelt, soweit die Plätze reichen.
 *
 * Beim Aufteilen gilt das nicht. Dieselbe Regel hielt dort alle anderen Kinder aus der 05F1
 * fern, und übrig blieb eine Klasse aus fünf IB-Kindern neben dreien mit siebzehn.
 */
export function hatSammelklasse(typ: string, profileId: string | undefined, fspSplitModeH: boolean): boolean {
    return profileId === 'j5' && typ === 'H' && !fspSplitModeH;
}

export function istSammelklasse(
    klasse: Pick<Klasse, 'name' | 'typ'>, profileId: string | undefined, fspSplitModeH: boolean
): boolean {
    return hatSammelklasse(klasse.typ, profileId, fspSplitModeH) && klasse.name.match(/\d+$/)?.[0] === '1';
}

export type Musikprofil = 'Bläserklasse' | 'Singklasse';

/**
 * Das Musikprofil, nach dem sich die Klasse eines Kindes richtet, siehe profilKlassenRolle.
 *
 * Wie dort nur im Gymnasium des Jahrgangs 5. In der Förderstufe gibt es keine Bläserklasse;
 * ein Häkchen in der Liste zog die Kinder trotzdem alle in die 05F1, sogar gegen eine
 * eingetragene Trennung. Der Verteiler hatte die Regel noch einmal für sich, ohne den Zweig.
 */
export function musikprofil(
    s: Pick<Student, 'customTags' | 'schulform'>, profileId: string | undefined
): Musikprofil | null {
    if (profileId !== 'j5' || s.schulform !== 'R') return null;
    if (s.customTags?.['Bläserklasse']) return 'Bläserklasse';
    if (s.customTags?.['Singklasse']) return 'Singklasse';
    return null;
}

/**
 * Im J5-Profil sind die ersten beiden Gymnasialklassen für die Musikprofile
 * reserviert: 05G1 ist die Bläserklasse, 05G2 die Singklasse. Eine Bläserklasse ist
 * ein ganzer Klassenverband mit Instrumentalunterricht, kein Merkmal einzelner Kinder
 * — deshalb hält die Bewertung diese Klassen für Nicht-Profil-Schüler frei.
 *
 * Diese Regel steht hier als einzige Quelle, damit Bewertung und Anzeige nicht
 * auseinanderlaufen: Wer die Zuordnung ändert, ändert sie für beide.
 */
export function profilKlassenRolle(klasse: Klasse, profileId: string | undefined): Musikprofil | null {
    if (profileId !== 'j5' || klasse.typ !== 'R') return null;
    const nummer = klasse.name.match(/\d+$/);
    if (!nummer) return null;
    if (nummer[0] === '1') return 'Bläserklasse';
    if (nummer[0] === '2') return 'Singklasse';
    return null;
}
