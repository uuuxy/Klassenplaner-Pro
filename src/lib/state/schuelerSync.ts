import type { Student } from '../types';
import { generateStudentKey } from '../utils/stringUtils';

/**
 * Verschmilzt eine neu eingelesene Schülerliste mit dem laufenden Stand.
 *
 * Der Anwendungsfall ist die Aktualisierung mitten in der Arbeit: Die Sekretärin
 * schickt eine korrigierte Liste, aber ein Teil der Einteilung steht schon und
 * einzelne Kinder sind fixiert. Das darf nicht verloren gehen.
 *
 * Drei Regeln, nach dem Schlüssel aus Nach- und Vorname:
 *  1. Bekannt: Die Sachdaten werden aus der Datei übernommen, Klassenzuweisung und
 *     Fixierung bleiben, wie sie sind.
 *  2. Neu: Wird ohne Zuweisung und ohne Fixierung aufgenommen und nimmt damit an der
 *     nächsten Verteilung teil.
 *  3. Nicht mehr enthalten: Fällt weg – wer die Schule verlässt, verschwindet aus
 *     der Einteilung.
 *
 * Die Rohfelder (rawW1 usw.) werden bewusst mitgeführt: Die Namensauflösung läuft
 * nach dem Verschmelzen erneut und braucht die Eingabewerte aus der Datei, nicht
 * die bereits aufgelösten Namen des alten Stands.
 *
 * `neueId` vergibt in der Serverfassung die Nummern der Neuzugänge, sonst wird weitergezählt.
 */
export function verschmelzeSchueler(vorhandene: Student[], ausDatei: Student[], neueId?: () => number): Student[] {
    const bekannt = new Map<string, Student>();
    for (const s of vorhandene) {
        bekannt.set(generateStudentKey(s.nachname, s.vorname), s);
    }

    let hoechsteId = vorhandene.reduce((max, s) => (s.id > max ? s.id : max), 0);
    const ergebnis: Student[] = [];

    for (const ausCsv of ausDatei) {
        const treffer = bekannt.get(generateStudentKey(ausCsv.nachname, ausCsv.vorname));

        if (treffer) {
            // Regel 1: Sachdaten übernehmen, Zuweisung und Fixierung behalten.
            treffer.nachname = ausCsv.nachname;
            treffer.vorname = ausCsv.vorname;
            treffer.fullname = ausCsv.fullname;
            treffer.geschlecht = ausCsv.geschlecht;
            treffer.alteKlasse = ausCsv.alteKlasse;
            treffer.w1 = ausCsv.w1;
            treffer.w2 = ausCsv.w2;
            treffer.w3 = ausCsv.w3;
            treffer.dn1 = ausCsv.dn1;
            treffer.dn2 = ausCsv.dn2;
            treffer.rawW1 = ausCsv.rawW1 ?? ausCsv.w1;
            treffer.rawW2 = ausCsv.rawW2 ?? ausCsv.w2;
            treffer.rawW3 = ausCsv.rawW3 ?? ausCsv.w3;
            treffer.rawDn1 = ausCsv.rawDn1 ?? ausCsv.dn1;
            treffer.rawDn2 = ausCsv.rawDn2 ?? ausCsv.dn2;
            treffer.schulform = ausCsv.schulform;
            treffer.bku = ausCsv.bku;
            treffer.spanisch = ausCsv.spanisch;
            treffer.hasFSP = ausCsv.hasFSP;
            treffer.grundschule = ausCsv.grundschule;
            treffer.customTags = ausCsv.customTags;
            ergebnis.push(treffer);
        } else {
            // Regel 2: Neuzugang, noch keiner Klasse zugewiesen.
            ergebnis.push({ ...ausCsv, id: neueId?.() ?? ++hoechsteId, zugewiesenZu: null, isLocked: false });
        }
    }

    // Regel 3 ergibt sich von selbst: Wer nicht in der Datei stand, ist nicht im Ergebnis.
    return ergebnis;
}

/**
 * Stellt gegenüber, wer auf der neuen Liste dazukommt und wer dort fehlt.
 *
 * Wer fehlt, fällt nach Regel 3 heraus. Schickt das Sekretariat nur die Nachzügler, leert das
 * den ganzen Plan; früher meldete das Programm dazu Erfolg. Deshalb fragt es jetzt vorher nach.
 */
export function vergleicheListen(vorhandene: Student[], ausDatei: Student[]) {
    const schluessel = (s: Student) => generateStudentKey(s.nachname, s.vorname);
    const imPlan = new Set(vorhandene.map(schluessel));
    const inDatei = new Set(ausDatei.map(schluessel));
    return {
        neu: ausDatei.filter(s => !imPlan.has(schluessel(s))),
        fehlen: vorhandene.filter(s => !inDatei.has(schluessel(s)))
    };
}
