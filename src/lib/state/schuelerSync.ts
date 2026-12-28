import type { ParsedCSVResult, Spaltennamen } from '../parser/csvParser';
import { kurseNachZweig } from '../profile';
import type { Student } from '../types';
import { generateStudentKey } from '../utils/stringUtils';

/** Die neue Liste: ihre Kinder und unter welcher Überschrift welche Angabe steht. */
type Liste = Pick<ParsedCSVResult, 'students' | 'quellen'>;

const NAME = ['nachname', 'vorname'];
const ZWEIG = ['schulform', 'gym', 'schulzweigempfehlung', 'merkmal:Bläserklasse', 'merkmal:Singklasse'];
const wunsch = (feld: string) => [`${feld}Name`, `${feld}Vorname`];

/**
 * In welchen Spalten steht, was wir von einem Kind wissen. Ist eine davon anders als auf der letzten Liste, gilt die neue.
 * Fehlt hier eine Angabe, käme keine Änderung an ihr je an. Deshalb besteht der Typ auf jeder.
 */
const STEHT_IN: Record<Exclude<keyof Student, 'id' | 'zugewiesenZu' | 'isLocked' | 'customTags' | 'rawData'>, string[]> = {
    nachname: NAME, vorname: NAME, fullname: NAME,
    geschlecht: ['geschlecht'], geschlechtGeraten: ['geschlecht'],
    alteKlasse: ['alteKlasse'], grundschule: ['grundschule'], schulzweigempfehlung: ['schulzweigempfehlung'],
    schulform: ZWEIG, statusUngeklaert: ZWEIG,
    // Beides hängt am Zweig: Kommt ein Kind in die Realschule, zählt wieder, was dazu in der Liste steht.
    bku: ['bku', 'merkmal:BKU', ...ZWEIG], spanisch: ['spanisch', 'merkmal:Spanisch', ...ZWEIG],
    hasFSP: ['fsp'],
    w1: wunsch('w1'), w2: wunsch('w2'), w3: wunsch('w3'), dn1: wunsch('dn1'), dn2: wunsch('dn2'),
    rawW1: wunsch('w1'), rawW2: wunsch('w2'), rawW3: wunsch('w3'), rawDn1: wunsch('dn1'), rawDn2: wunsch('dn2')
};

const zelle = (s: Student, spalte: string | undefined) => (spalte && s.rawData?.[spalte]) || '';

/** Pläne aus Fassungen vor 1.2.5 wissen nicht mehr, was wo stand. Dort zählen die Überschriften der neuen Liste. */
const spaltenBisher = (gemerkt: Spaltennamen, liste: Liste) => (Object.keys(gemerkt).length > 0 ? gemerkt : liste.quellen);

/**
 * Wer auf der neuen Liste wer im Plan ist: nach dem Namen im Plan, sonst nach dem auf der letzten Liste. Wurde er im
 * Programm berichtigt, steht er auf der neuen oft noch falsch. Heißen zwei Kinder gleich, entscheiden die übrigen
 * Spalten. Jedes wird nur einmal vergeben: Einmal verschmolzen zwei, und eines war ohne Meldung weg.
 */
function ordneZu(plan: Student[], bisher: Spaltennamen, liste: Liste): Map<Student, Student> {
    const wer = new Map<Student, Student>(), vergeben = new Set<Student>();
    const einig = (neu: Student, kind: Student) => Object.entries(neu.rawData).filter(([spalte, z]) => z && z === zelle(kind, spalte)).length;

    function vergib(heisst: (neu: Student) => string, hiess: (kind: Student) => string) {
        const gleichnamige = new Map<string, Student[]>();
        for (const kind of plan) {
            const name = hiess(kind);
            if (name && !vergeben.has(kind)) gleichnamige.set(name, [...(gleichnamige.get(name) ?? []), kind]);
        }
        const paare = liste.students.filter(neu => !wer.has(neu))
            .flatMap(neu => (gleichnamige.get(heisst(neu)) ?? []).map(kind => ({ neu, kind, einig: einig(neu, kind) })));
        for (const { neu, kind } of paare.sort((a, b) => b.einig - a.einig)) {
            if (wer.has(neu) || vergeben.has(kind)) continue;
            wer.set(neu, kind);
            vergeben.add(kind);
        }
    }
    const imPlan = (s: Student) => generateStudentKey(s.nachname, s.vorname);
    // Leer, wenn es keine Zeile gibt oder die Spalte keine Überschrift hat. Dann passt es auf niemanden.
    const aufDerListe = (spalten: Spaltennamen) => (s: Student) =>
        zelle(s, spalten.nachname) && generateStudentKey(zelle(s, spalten.nachname), zelle(s, spalten.vorname));
    vergib(imPlan, imPlan);
    vergib(aufDerListe(liste.quellen), aufDerListe(bisher));
    return wer;
}

/**
 * Verschmilzt eine neu eingelesene Schülerliste mit dem laufenden Stand.
 *
 * Der Anwendungsfall ist die Aktualisierung mitten in der Arbeit: Das Sekretariat schickt eine korrigierte Liste, aber
 * ein Teil der Einteilung steht schon, einzelne Kinder sind fixiert, und die Wünsche hat jemand von Hand eingetragen.
 * Das darf nicht verloren gehen.
 *
 *  1. Bekannt: Übernommen wird, was sich seit der letzten Liste geändert hat. Sonst bleibt, was im Plan steht. Früher galt
 *     immer die Liste, und hatte sie keine Spalte für Wünsche, waren danach alle eingetragenen weg.
 *  2. Neu: Wird ohne Zuweisung und ohne Fixierung aufgenommen und nimmt damit an der nächsten Verteilung teil.
 *  3. Nicht mehr enthalten: Fällt weg – wer die Schule verlässt, verschwindet aus der Einteilung.
 *
 * `gemerkt` sind die Spalten der letzten Liste. `neueId` vergibt in der Serverfassung die Nummern der Neuzugänge,
 * sonst wird weitergezählt.
 */
export function verschmelzeSchueler(plan: Student[], gemerkt: Spaltennamen, liste: Liste, neueId?: () => number): Student[] {
    const bisher = spaltenBisher(gemerkt, liste);
    const wer = ordneZu(plan, bisher, liste);
    let hoechsteId = plan.reduce((max, s) => Math.max(max, s.id), 0);

    return liste.students.map(neu => {
        const kind = wer.get(neu);
        if (!kind) return { ...neu, id: neueId?.() ?? ++hoechsteId, zugewiesenZu: null, isLocked: false };

        const geaendert = (angaben: string[]) =>
            angaben.some(a => liste.quellen[a] && zelle(neu, liste.quellen[a]) !== zelle(kind, bisher[a]));
        const uebernommen = Object.entries(STEHT_IN).filter(([, spalten]) => geaendert(spalten)).map(([feld]) => [feld, neu[feld as keyof Student]]);
        const merkmale = Object.entries(neu.customTags ?? {}).filter(([tag]) => geaendert([`merkmal:${tag}`]));
        return kurseNachZweig(Object.assign(kind, Object.fromEntries(uebernommen), {
            customTags: { ...kind.customTags, ...Object.fromEntries(merkmale) },
            rawData: neu.rawData
        }));
    });
}

/**
 * Stellt gegenüber, wer auf der neuen Liste dazukommt und wer dort fehlt.
 *
 * Wer fehlt, fällt nach Regel 3 heraus. Schickt das Sekretariat nur die Nachzügler, leert das
 * den ganzen Plan; früher meldete das Programm dazu Erfolg. Deshalb fragt es jetzt vorher nach.
 */
export function vergleicheListen(plan: Student[], gemerkt: Spaltennamen, liste: Liste): { neu: Student[]; fehlen: Student[] } {
    const wer = ordneZu(plan, spaltenBisher(gemerkt, liste), liste);
    const geblieben = new Set(wer.values());
    return { neu: liste.students.filter(s => !wer.has(s)), fehlen: plan.filter(s => !geblieben.has(s)) };
}
