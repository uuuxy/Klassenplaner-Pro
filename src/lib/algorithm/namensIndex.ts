import type { Student } from '../types';

/**
 * Index über die Schülerliste: kleingeschriebener Vollname -> alle Namensträger.
 *
 * Mehrere Einträge je Name sind der Normalfall, nicht die Ausnahme: Namensgleiche
 * kommen in einem Jahrgang regelmässig vor, und ein Wunsch auf "Müller Leon" muss
 * dann den im eigenen Zweig treffen. Deshalb liefert getFromMap immer schulform-genau.
 */
export function addToMap(map: Map<string, Student[]>, s: Student) {
    const key = s.fullname.toLowerCase();
    let arr = map.get(key);
    if (!arr) {
        arr = [];
        map.set(key, arr);
    }
    arr.push(s);
}

export function getFromMap(map: Map<string, Student[]>, name: string, schulform: string): Student | null {
    const val = map.get(name.toLowerCase());
    if (!val) return null;
    return val.find(s => s.schulform === schulform) || null;
}
