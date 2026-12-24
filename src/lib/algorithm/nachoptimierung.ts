import { secureRandom } from '../utils/mathUtils';
import type { Student, Klasse } from '../types';
import { profilKlassenRolle } from './klassen';
import { moeglichePartner } from './wunschstand';
import {
    bewerteKlasse, bewerteVerbund, steckbrief, verbundwerte, wunschpunkte, UEBERFUELLT,
    type Bewertungsrahmen, type Steckbrief, type Verbundwerte
} from './bewertung';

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

/** Schritte je beweglichem Kind für Wünsche und Mischung. Mehr brachte in Messungen kaum noch etwas. */
const SCHRITTE_JE_KIND = 3000;

/** Schritte je Durchgang für die schweren Regeln. Mit 20.000 blieb ab und zu eine IB-Klasse zu viel. */
const SCHRITTE_SCHWER = 60_000;

/** Obergrenze je Durchgang für langsame Rechner. Dort kühlt es schneller ab, statt abzubrechen. */
const HOECHSTDAUER_MS = 1500;

/** Anteil der Züge, die ein einzelnes Kind versetzen statt zwei zu tauschen. */
const ANTEIL_VERSETZEN = 0.3;

/** Anteil der Züge, die in die Klasse eines Wunschkindes führen statt in irgendeine. */
const ANTEIL_GEZIELT = 0.5;

/** Anteil der Züge, bei denen ein Freund aus derselben Klasse mitkommt. Einzeln verlöre ihn das Kind erst. */
const ANTEIL_ZU_ZWEIT = 0.5;

/**
 * Wie stark die IB-Kinder zueinander finden, solange die schweren Regeln an der Reihe sind.
 *
 * Die Bewertung zählt Klassen mit IB-Kindern und merkt deshalb erst beim letzten Kind, dass sich
 * das Leeren einer Klasse lohnt. Dieser Wegweiser belohnt schon den Weg dorthin. Er lenkt nur die
 * Suche; welcher Stand der beste ist, entscheidet allein die Bewertung.
 */
const WEGWEISER = 300_000;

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

/** Ein Kind während der Suche. */
interface Figur extends Steckbrief {
    kind: Student;
    /** Nummer der Klasse, in der es gerade sitzt. */
    ort: number;
    /** Kinder, mit denen einer seiner Wünsche aufginge. */
    freunde: Figur[];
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
        optimiereZweig(klassen.filter(k => k.typ === typ), rahmen, zufall);
    }
}

function optimiereZweig(klassen: Klasse[], rahmen: Bewertungsrahmen, zufall: () => number): void {
    if (klassen.length < 2) return;

    const besetzung: Figur[][] = klassen.map((k, ort) =>
        k.mitglieder.map(kind => ({ ...steckbrief(kind, rahmen), kind, ort, freunde: [] })));
    const alle = besetzung.flat();
    const nachId = new Map(alle.map(f => [f.kind.id, f]));
    for (const f of alle) {
        f.freunde = [f.kind.w1, f.kind.w2, f.kind.w3]
            .flatMap(w => moeglichePartner(f.kind, w, rahmen.nameMap, rahmen.profile))
            .flatMap(t => nachId.get(t.id) ?? []);
    }
    const rolle = klassen.map(k => profilKlassenRolle(k, rahmen.profile));
    const beweglich = alle.filter(f => !f.kind.isLocked);

    // Zuerst die schweren Regeln, und so heiß, dass sich jede noch einmal umwerfen lässt. Bei
    // Temperaturen, die zu den Wünschen passen, ist das nicht mehr möglich.
    //
    // Einmal ziehen dabei nur die Kinder um, an denen diese Regeln hängen: IB-Kinder und alle in
    // einer fremden Musikklasse. Unter allen anderen kämen sie zu selten an die Reihe, und eine
    // Klasse mehr als nötig behielte IB-Kinder. Dann alle, denn wo viele fixiert sind, muss
    // manchmal erst ein anderes Kind Platz machen.
    const { fspSplitModeR, fspSplitModeH } = rahmen;
    const wegweiser = (klassen[0].typ === 'R' ? fspSplitModeR : fspSplitModeH) ? 0 : WEGWEISER;
    for (const auswahl of [beweglich.filter(f => f.foerderung || f.musik !== rolle[f.ort]), beweglich]) {
        kuehleAb(auswahl, UEBERFUELLT, 1000, SCHRITTE_SCHWER, wegweiser);
    }

    // Dann Wünsche und Mischung. Zu Beginn darf ein Zug etwa anderthalb Erstwünsche kosten, am
    // Ende nur noch, was unter der kleinsten Regel liegt (Geschlecht: 30 Punkte).
    const { w1 } = wunschpunkte(klassen[0].typ === 'R' ? rahmen.settingsR : rahmen.settingsH);
    kuehleAb(beweglich, w1 * 1.5, 3, SCHRITTE_JE_KIND * beweglich.length, 0);

    klassen.forEach((k, i) => {
        k.mitglieder = besetzung[i].map(f => f.kind);
        for (const s of k.mitglieder) s.zugewiesenZu = k.name;
    });

    /**
     * Eine Abkühlung. Jeder Zug geht von einem Kind aus `auswahl` aus und versetzt es allein oder
     * im Tausch, von `start` bis `ende` mit sinkender Bereitschaft zu Umwegen (in Strafpunkten).
     */
    function kuehleAb(auswahl: Figur[], start: number, ende: number, schritte: number, wegweiser: number): void {
        if (auswahl.length === 0) return;

        const punkte = klassen.map((k, i) => bewerteKlasse(k, rahmen, besetzung[i]));
        const werte = klassen.map((k, i) => verbundwerte(k, rahmen, besetzung[i]));
        let verbund = bewerteVerbund(werte, rahmen);
        let naehe = ibNaehe(werte);
        // Gezählt wird nur der Abstand zur Vorlage, nicht die Punktzahl selbst.
        let abstand = 0;
        let besterAbstand = 0;
        let besterOrt = alle.map(f => f.ort);

        let temperatur = start;
        const beginn = performance.now();
        for (let i = 0; i < schritte; i++) {
            if (i % 64 === 0) {
                const fortschritt = Math.max(i / schritte, (performance.now() - beginn) / HOECHSTDAUER_MS);
                if (fortschritt >= 1) break;
                temperatur = start * Math.pow(ende / start, fortschritt);
            }

            const s = eines(auswahl);
            const a = s.ort;
            const b = s.freunde.length > 0 && zufall() < ANTEIL_GEZIELT
                ? eines(s.freunde).ort
                : Math.floor(zufall() * klassen.length);
            if (a === b) continue;
            const beteiligt = waehleBeteiligte(s, b);
            if (!beteiligt) continue;
            const wechsle = () => { for (const f of beteiligt) setze(f, f.ort === a ? b : a); };
            wechsle();

            const punkteA = bewerteKlasse(klassen[a], rahmen, besetzung[a]);
            const punkteB = bewerteKlasse(klassen[b], rahmen, besetzung[b]);
            const [vorherA, vorherB] = [werte[a], werte[b]];
            werte[a] = verbundwerte(klassen[a], rahmen, besetzung[a]);
            werte[b] = verbundwerte(klassen[b], rahmen, besetzung[b]);
            const neuerVerbund = bewerteVerbund(werte, rahmen);
            const neueNaehe = ibNaehe(werte);
            const aenderung = punkteA - punkte[a] + punkteB - punkte[b] + neuerVerbund - verbund;
            const gelenkt = aenderung - wegweiser * (neueNaehe - naehe);

            if (gelenkt <= 0 || zufall() < Math.exp(-gelenkt / temperatur)) {
                punkte[a] = punkteA;
                punkte[b] = punkteB;
                verbund = neuerVerbund;
                naehe = neueNaehe;
                abstand += aenderung;
                // Echte Unterschiede sind ganze Zahlen. Alles darunter ist ein Rundungsrest.
                if (abstand < besterAbstand - 0.5) {
                    besterAbstand = abstand;
                    besterOrt = alle.map(f => f.ort);
                }
            } else {
                wechsle();
                werte[a] = vorherA;
                werte[b] = vorherB;
            }
        }

        // Den besten gesehenen Stand herstellen, nicht den letzten – notfalls die Vorlage.
        alle.forEach((f, i) => { if (f.ort !== besterOrt[i]) setze(f, besterOrt[i]); });
    }

    /**
     * Wer bei diesem Zug die Klasse wechselt: das Kind, vielleicht ein Freund, und beim Tauschen
     * so viele von drüben, wie die beiden Plätze brauchen. Ein Förderkind belegt zwei, in eine
     * volle Klasse passt es nur, wenn dafür zwei andere gehen.
     */
    function waehleBeteiligte(s: Figur, ziel: number): Figur[] | null {
        const beteiligt = [s];
        let plaetze = s.plaetze;
        if (s.freunde.length > 0 && zufall() < ANTEIL_ZU_ZWEIT) {
            const freund = eines(s.freunde);
            if (freund.ort === s.ort && !freund.kind.isLocked) {
                beteiligt.push(freund);
                plaetze += freund.plaetze;
            }
        }
        if (zufall() < ANTEIL_VERSETZEN) return beteiligt;

        for (let versuch = 0, geholt = 0; versuch < 12 && plaetze > 0; versuch++) {
            const m = eines(besetzung[ziel]);
            // Nur Kinder, die danach nicht schlechter sitzen als dieses jetzt: gleiches Musikprofil,
            // oder die Klasse ist ihre eigene. Jeder andere Tausch scheitert ohnehin.
            if (!m || m.kind.isLocked || (m.musik !== s.musik && m.musik !== rolle[s.ort])) continue;
            if (beteiligt.includes(m) || (geholt > 0 && m.plaetze > plaetze)) continue;
            beteiligt.push(m);
            plaetze -= m.plaetze;
            geholt++;
        }
        return beteiligt.some(f => f.ort === ziel) ? beteiligt : null;
    }

    function setze(f: Figur, nach: number): void {
        const bisher = besetzung[f.ort];
        // Das letzte rückt auf den freien Platz, die Reihenfolge in der Klasse spielt keine Rolle.
        const letztes = bisher.pop()!;
        if (letztes !== f) bisher[bisher.indexOf(f)] = letztes;
        besetzung[nach].push(f);
        f.ort = nach;
    }

    function eines<T>(liste: T[]): T {
        return liste[Math.floor(zufall() * liste.length)];
    }
}

/**
 * Wie nah die IB-Kinder beieinander sind: je Klasse das Quadrat ihrer Zahl, in der Sammelklasse
 * so viel mehr, dass jeder Umzug dorthin zählt.
 */
function ibNaehe(werte: Verbundwerte[]): number {
    let gesamt = 0;
    for (const w of werte) gesamt += w.ibKinder;
    let naehe = 0;
    for (const w of werte) naehe += w.ibKinder * (w.ibKinder + (w.sammelklasse ? 2 * gesamt : 0));
    return naehe;
}
