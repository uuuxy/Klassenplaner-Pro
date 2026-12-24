import type { Student } from '../types';
import { MAX_BKU_PER_CLASS } from '../types';
import { domainState } from './domain.svelte';
import { sammleWarnungen } from './warnungen.svelte';
import { mehrzahl } from '../utils/stringUtils';

/** Eine Zeile unter einem Hinweis. Mit `kind` führt ein Klick zu diesem Kind. */
interface Eintrag {
    kind?: Student;
    titel: string;
    text?: string;
}

export interface Hinweis {
    /** Falsch, nicht nur auffällig. */
    schwer: boolean;
    titel: string;
    text: string;
    eintraege: Eintrag[];
    /** Wie viele Hinweise das sind. */
    anzahl: number;
}

/**
 * Was an der Einteilung oder an der Liste nicht stimmt, in Sätzen für die Lehrkraft und das Schwerste
 * zuerst. Werkzeugleiste und Auswertung lesen beide hier, sonst nennten sie verschiedene Zahlen.
 */
export function sammleHinweise(): Hinweis[] {
    const w = sammleWarnungen();
    const klasse = (name: string) => domainState.anzeigeName(name);
    const mitKlasse = (s: Student) => (s.alteKlasse ? `${s.fullname}, ${s.alteKlasse}` : s.fullname);
    const liste: Hinweis[] = [];
    const melde = (schwer: boolean, titel: string, text: string, eintraege: Eintrag[], anzahl = eintraege.length) => {
        if (anzahl > 0) liste.push({ schwer, titel, text, eintraege, anzahl });
    };

    melde(true, 'Trennungs-Konflikte', 'Diese Kinder sollen getrennt sein, sitzen aber in derselben Klasse.',
        w.separationConflicts.map(({ s1, s2, klasse: k, grund }) => ({
            kind: s1, titel: `${s1.fullname} und ${s2.fullname}`, text: [klasse(k), grund].filter(Boolean).join('. ')
        })));
    melde(true, 'Überfüllte Klassen', 'Hier sitzen mehr Kinder, als es Plätze gibt. Ein Kind mit Förderschwerpunkt braucht zwei.',
        w.overloadWarnings.map(x => ({ titel: klasse(x.name), text: `${x.effSize} von ${x.max} Plätzen belegt, ${mehrzahl(x.size, 'Kind', 'Kinder')}` })));
    melde(true, 'Zu viele BKU-Kinder', `In einer Klasse sollen höchstens ${MAX_BKU_PER_CLASS} Kinder am Bekenntnisunterricht teilnehmen.`,
        w.bkuUeberlast.map(x => ({ titel: klasse(x.name), text: `${x.anzahl} Kinder` })));
    melde(true, 'Wunsch und Trennung zugleich', 'Bei diesen Kindern widersprechen sich die Angaben.',
        w.contradictionWarnings.map(({ s1, s2, type }) => ({
            kind: s1,
            titel: `${s1.fullname} wünscht sich ${s2.fullname}`,
            text: type === 'self' ? 'Zugleich ist für dieses Kind eine Trennung von ihm eingetragen.' : `${s2.fullname} soll aber von ${s1.fullname} getrennt sein.`
        })));

    // Ursache vor Wirkung: Reichen die Plätze rechnerisch nicht, ist eine überfüllte Klasse kein Fehler
    // der Verteilung, sondern unvermeidlich.
    for (const b of w.kapazitaetsbedarf) {
        melde(false, `Zu wenige Plätze im Zweig ${b.zweig}`,
            `${b.klassenAnzahl === 1 ? 'Die Klasse hat' : `Die ${b.klassenAnzahl} Klassen haben zusammen`} ${mehrzahl(b.summeKapazitaet, 'Platz', 'Plätze')}, gebraucht werden ${b.effektiveLast}. ` +
            `Abhilfe: ${b.noetigProKlasse} Plätze je Klasse oder eine ${b.klassenAnzahl + 1}. Klasse.`, [], 1);
    }
    melde(false, 'IB-Klasse größer als eingestellt', 'Alle IB-Kinder kommen in diese Klasse, auch wenn die Plätze nicht reichen. Jedes belegt zwei.',
        w.grosseSammelklasse.map(x => ({ titel: klasse(x.name), text: `${x.effSize} von ${x.max} Plätzen belegt, ${mehrzahl(x.size, 'Kind', 'Kinder')}` })));
    melde(false, 'IB-Kinder nicht in der IB-Klasse', 'Sie gehören alle in dieselbe Klasse. Woanders sitzt eines nur, wenn es dort fixiert ist oder von einem anderen Kind getrennt sein soll.',
        w.ibAusserhalb.map(({ schueler, sitztIn, gehoertIn, getrenntVon }) => ({
            kind: schueler, titel: schueler.fullname,
            text: `Gehört in ${klasse(gehoertIn)}, sitzt in ${klasse(sitztIn)}${schueler.isLocked ? ' (fixiert)' : ''}${getrenntVon ? `. Soll von ${getrenntVon} getrennt sein` : ''}`
        })));
    melde(false, 'Zweig steht nicht fest', 'Verteilt werden diese Kinder erst, wenn ihr Schulzweig eingetragen ist.',
        w.schwebendStudents.map(s => ({ kind: s, titel: mitKlasse(s) })));
    // Ein Name, der auf mehrere Kinder passt, gehört zu keinem und stünde sonst in beiden Listen.
    const mehrdeutig = new Set(w.ambiguityWarnings.map(({ s, field }) => `${s.id} ${field}`));
    melde(false, 'Unbekannte Namen', 'Diese Namen stehen bei einem Wunsch oder einer Trennung, aber nicht in der Schülerliste. Meist ist es ein Tippfehler.',
        w.typoWarnings.filter(({ s, field }) => !mehrdeutig.has(`${s.id} ${field}`)).map(({ s, field, name }) => ({ kind: s, titel: mitKlasse(s), text: `${field}: ${name}` })));
    melde(false, 'Mehrdeutige Namen', 'Diese Angaben passen auf mehrere Kinder und zählen deshalb nicht. Trage Vor- und Nachnamen genauer ein.',
        w.ambiguityWarnings.map(({ s, field, name, candidates }) => ({
            kind: s, titel: mitKlasse(s), text: `${field}: ${name}. Passt auf ${candidates.join(', ')}`
        })));
    melde(false, 'Wunsch auf sich selbst', 'Diese Kinder wünschen sich den eigenen Namen. Der Wunsch zählt nicht, vermutlich ist jemand anderes gemeint.',
        w.selbstwunschWarnings.map(({ s, field }) => ({ kind: s, titel: mitKlasse(s), text: field })));
    melde(false, 'Wunschkind im anderen Zweig', 'Diese Wünsche kann keine Verteilung erfüllen.',
        w.trackWarnings.map(({ s, field, name, targetTrack }) => ({ kind: s, titel: mitKlasse(s), text: `${field}: ${name} (${targetTrack})` })));
    melde(false, 'Musikprofil nicht in seiner Klasse', 'Meist wurden diese Kinder von Hand dorthin gezogen. Das fixiert sie, und die nächste Verteilung lässt sie dort.',
        w.profilWarnungen.map(({ schueler, profil, sitztIn }) => ({
            kind: schueler, titel: schueler.fullname, text: `Gehört in die ${profil}, sitzt in ${klasse(sitztIn)}${schueler.isLocked ? ' (fixiert)' : ''}`
        })));
    if (w.spanischSpanne > 2) {
        melde(false, 'Spanisch ungleich verteilt', `Zwischen der Klasse mit den meisten und der mit den wenigsten Spanisch-Kindern liegen ${w.spanischSpanne}.`, [], 1);
    }
    melde(false, 'Leere Klassen', 'In diesen Klassen sitzt niemand. Meist ist unter „Einstellungen“ eine Klasse zu viel eingestellt.',
        w.emptyClassWarnings.map(x => ({ titel: klasse(x.name) })));
    melde(false, 'Geschlecht geschätzt',
        'Die Liste hat dafür keine brauchbare Spalte. Das Programm hat es aus dem Vornamen geschlossen, und das liegt bei Namen wie Andrea, Luca oder Noah oft daneben. Bitte prüfen.',
        w.geratenesGeschlecht.map(s => ({ kind: s, titel: mitKlasse(s), text: s.geschlecht === 'W' ? 'weiblich' : 'männlich' })),
        w.geratenesGeschlecht.length > 0 ? 1 : 0);
    return liste;
}
