import { secureRandom } from '../utils/mathUtils';
import type { Student, Klasse } from '../types';
import { musikprofil, profilKlassenRolle } from './klassen';
import { moeglichePartner } from './wunschstand';
import { bewerteKlasse, bewerteVerbund, verbundwerte, wunschpunkte, type Bewertungsrahmen } from './bewertung';

/**
 * Nachoptimierung: verbessert eine fertige Einteilung durch Tauschen und Versetzen.
 *
 * Das Zuteilen in distributor.ts geht Kind für Kind vor und nimmt nichts zurück. Hier wird
 * das Ergebnis im Ganzen betrachtet, nach dem Verfahren der "simulierten Abkühlung": Am
 * Anfang werden auch Züge angenommen, die etwas verschlechtern, mit sinkender Temperatur
 * immer seltener, am Ende nur noch Verbesserungen.
 *
 * Vorher wurde ausschliesslich getauscht, was sofort besser war. Das bleibt an der ersten
 * Stelle hängen, an der kein einzelner Tausch mehr hilft. Um eine Freundesgruppe
 * zusammenzuführen, müssen aber oft zwei Kinder nacheinander umziehen, und der erste
 * Umzug allein macht es schlechter.
 */

/** Schritte je beweglichem Kind. Darüber hinaus brachten Messungen kaum noch etwas. */
const SCHRITTE_JE_KIND = 600;

/** Obergrenze je Zweig für langsame Rechner. Dort kühlt es schneller ab, statt abzubrechen. */
const HOECHSTDAUER_MS = 1500;

/** Anteil der Züge, die ein einzelnes Kind versetzen statt zwei zu tauschen. */
const ANTEIL_VERSETZEN = 0.3;

/** Anteil der Züge, die in die Klasse eines Wunschkindes führen statt in irgendeine. */
const ANTEIL_GEZIELT = 0.5;

/**
 * Schneller Zufall (mulberry32), einmal aus der sicheren Quelle gestartet. Hier fallen
 * hunderttausende Ziehungen an; secureRandom() je Ziehung kostete mehr als die Bewertung.
 */
function zufallsquelle(): () => number {
    let a = Math.floor(secureRandom() * 4294967296);
    return () => {
        a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/**
 * Verbessert die Einteilung an Ort und Stelle. Fixierte Kinder bleiben sitzen, niemand
 * wechselt den Zweig, und das Ergebnis ist nie schlechter als die Vorlage.
 *
 * Es werden genau die übergebenen Klassen verändert. Wer nur einen Zweig neu würfelt,
 * darf deshalb auch nur dessen Klassen übergeben.
 */
export function nachoptimiere(klassen: Klasse[], rahmen: Bewertungsrahmen): void {
    const zufall = zufallsquelle();
    for (const typ of new Set(klassen.map(k => k.typ))) {
        const zweig = klassen.filter(k => k.typ === typ);
        const beweglich = (wer: (s: Student, k: Klasse) => boolean) =>
            zweig.flatMap(k => k.mitglieder.filter(m => !m.isLocked && wer(m, k)));

        // Zuerst nur die Kinder, an denen die schweren Regeln hängen, und so heiss, dass sich
        // auch die Bündelung noch umwerfen lässt (100.000 Punkte je Klasse mit IB-Kindern).
        // Bei Temperaturen, die zu den Wünschen passen, ist das nicht mehr möglich. Ohne diese
        // Stufe hatte oft eine Klasse mehr als nötig Förderkinder.
        //
        // Dazu gehört auch, wer in einer fremden Musikklasse sitzt: Ein Förderkind braucht dort
        // zwei Plätze. Stecken die letzten beiden Ausweichkinder in verschiedenen Klassen,
        // müssen sie sich dafür selbst bewegen dürfen. Sonst blieb bei "absolut" in etwa jedem
        // achten Lauf ein Kind zu viel in der fremden Klasse.
        kuehleAb(zweig, beweglich((s, k) => s.hasFSP
            || musikprofil(s, rahmen.profile) !== profilKlassenRolle(k, rahmen.profile)), 100000, 1000, rahmen, zufall);

        // Dann alle. Zu Beginn darf ein Zug etwa anderthalb Erstwünsche kosten, am Ende nur
        // noch, was unter der kleinsten Regel liegt (Geschlecht: 30 Punkte).
        const { w1 } = wunschpunkte(typ === 'R' ? rahmen.settingsR : rahmen.settingsH);
        kuehleAb(zweig, beweglich(() => true), w1 * 1.5, 3, rahmen, zufall);
    }
}

/**
 * Eine Abkühlung. Jeder Zug geht von einem Kind aus `auswahl` aus und versetzt es allein oder
 * im Tausch, von `start` bis `ende` mit sinkender Bereitschaft zu Umwegen (in Strafpunkten).
 */
function kuehleAb(
    klassen: Klasse[], auswahl: Student[], start: number, ende: number,
    rahmen: Bewertungsrahmen, zufall: () => number
): void {
    if (klassen.length < 2 || auswahl.length === 0) return;

    /** Schüler-ID -> Index der Klasse, auch für die fixierten. */
    const ort = new Map(klassen.flatMap((k, i) => k.mitglieder.map(m => [m.id, i] as const)));
    const profil = new Map(klassen.flatMap(k => k.mitglieder.map(m => [m.id, musikprofil(m, rahmen.profile)] as const)));
    const rolle = klassen.map(k => profilKlassenRolle(k, rahmen.profile));
    const wunschkinder = new Map(auswahl.map(s => [s.id, [s.w1, s.w2, s.w3]
        .flatMap(w => moeglichePartner(s, w, rahmen.nameMap, rahmen.profile))
        .map(t => t.id)
        .filter(id => ort.has(id))]));
    const eines = <T,>(liste: T[]): T => liste[Math.floor(zufall() * liste.length)];

    const punkte = klassen.map(k => bewerteKlasse(k, rahmen));
    const werte = klassen.map(k => verbundwerte(k, rahmen.profile));
    let verbund = bewerteVerbund(werte, rahmen);
    // Gezählt wird nur der Abstand zur Vorlage, nicht die Punktzahl selbst.
    let abstand = 0;
    let besterAbstand = 0;
    let besterOrt = new Map(ort);

    const setze = (s: Student, nach: number) => {
        const liste = klassen[ort.get(s.id)!].mitglieder;
        liste.splice(liste.indexOf(s), 1);
        klassen[nach].mitglieder.push(s);
        ort.set(s.id, nach);
    };

    let temperatur = start;
    const schritte = SCHRITTE_JE_KIND * auswahl.length;
    const beginn = performance.now();
    for (let i = 0; i < schritte; i++) {
        if (i % 64 === 0) {
            const fortschritt = Math.max(i / schritte, (performance.now() - beginn) / HOECHSTDAUER_MS);
            if (fortschritt >= 1) break;
            temperatur = start * Math.pow(ende / start, fortschritt);
        }

        const s = eines(auswahl);
        const freunde = wunschkinder.get(s.id)!;
        const a = ort.get(s.id)!;
        const b = freunde.length > 0 && zufall() < ANTEIL_GEZIELT
            ? ort.get(eines(freunde))!
            : Math.floor(zufall() * klassen.length);
        if (a === b) continue;

        /** Wer bei diesem Zug die Seite wechselt. */
        const beteiligt = [s];
        if (zufall() >= ANTEIL_VERSETZEN) {
            // Nur mit Kindern, die danach nicht schlechter sitzen als dieses jetzt: gleiches
            // Musikprofil, oder die Klasse ist ihre eigene. Jeder andere Tausch scheitert ohnehin.
            const dort = klassen[b].mitglieder.filter(m => !m.isLocked
                && (profil.get(m.id) === profil.get(s.id) || profil.get(m.id) === rolle[a]));
            if (dort.length === 0) continue;
            const partner = eines(dort);
            beteiligt.push(partner);
            // Ein Förderkind belegt zwei Plätze. In eine volle Klasse passt es nur, wenn
            // dafür zwei andere Kinder gehen.
            if (s.hasFSP && !partner.hasFSP) {
                const zweites = eines(dort);
                if (zweites !== partner && !zweites.hasFSP) beteiligt.push(zweites);
            }
        }
        const wechsle = () => beteiligt.forEach(m => setze(m, ort.get(m.id) === a ? b : a));
        wechsle();

        const punkteA = bewerteKlasse(klassen[a], rahmen);
        const punkteB = bewerteKlasse(klassen[b], rahmen);
        const [vorherA, vorherB] = [werte[a], werte[b]];
        werte[a] = verbundwerte(klassen[a], rahmen.profile);
        werte[b] = verbundwerte(klassen[b], rahmen.profile);
        const neuerVerbund = bewerteVerbund(werte, rahmen);
        const aenderung = punkteA - punkte[a] + punkteB - punkte[b] + neuerVerbund - verbund;

        if (aenderung <= 0 || zufall() < Math.exp(-aenderung / temperatur)) {
            punkte[a] = punkteA;
            punkte[b] = punkteB;
            verbund = neuerVerbund;
            abstand += aenderung;
            // Die winzige Schwelle verhindert, dass Rundungsreste als Verbesserung zählen.
            if (abstand < besterAbstand - 1e-6) {
                besterAbstand = abstand;
                besterOrt = new Map(ort);
            }
        } else {
            wechsle();
            werte[a] = vorherA;
            werte[b] = vorherB;
        }
    }

    // Den besten gesehenen Stand herstellen, nicht den letzten – notfalls die Vorlage.
    for (const s of klassen.flatMap(k => k.mitglieder)) {
        const nach = besterOrt.get(s.id)!;
        if (ort.get(s.id) !== nach) setze(s, nach);
        s.zugewiesenZu = klassen[nach].name;
    }
}
