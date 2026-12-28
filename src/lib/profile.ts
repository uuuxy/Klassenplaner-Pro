import type { Profile, Student } from './types';

/** Die beiden Jahrgänge. */
export const PROFILE = {
    j7: { id: 'j7', title: 'Jahrgang 7 (R/H)', tags: ['BKU', 'Spanisch'], showGS: false, defaultMaxGym: null, defaultMaxFoe: null },
    j5: { id: 'j5', title: 'Jahrgang 5 (Gym/Fö)', tags: ['Bläserklasse', 'Singklasse', 'VM', 'THA'], showGS: true, defaultMaxGym: 30, defaultMaxFoe: 23 }
} satisfies Record<string, Profile>;

export const jahrgang = (profilId: string | undefined) => (profilId === 'j5' ? 'Jahrgang 5' : 'Jahrgang 7');

/** Im Quelltext heißt der obere Zweig R und der untere H. Zu lesen bekommt man diese Namen. */
export const zweignamen = (profilId: string | undefined) => (profilId === 'j5'
    ? { R: 'Gymnasium', H: 'Förderklasse' }
    : { R: 'Realschule', H: 'Hauptschule' });

/**
 * BKU und Spanisch führt das Programm nur für die Realschule. Steht der Zweig noch nicht fest, bleibt beides stehen: Beim
 * Laden fiel es einmal weg, und als das Kind dann in die Realschule kam, fehlte es in der Mischung.
 */
export function kurseNachZweig<T extends Pick<Student, 'schulform' | 'bku' | 'spanisch'>>(s: T): T {
    if (s.schulform === 'H') s.bku = s.spanisch = false;
    return s;
}
