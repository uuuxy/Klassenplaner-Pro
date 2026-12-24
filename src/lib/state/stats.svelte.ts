import { domainState } from './domain.svelte.js';
import { musikprofil, platzbedarf, profilKlassenRolle } from '../algorithm/klassen';
import { beurteileWunsch, koennenZusammen } from '../algorithm/wunschstand';
import type { Student, Klasse } from '../types';

/**
 * Rundet eine Aufteilung (die Zähler summieren sich zu total) so auf ganze
 * Prozente, dass die Summe exakt 100 ergibt (Largest-Remainder-Verfahren).
 * Unabhängiges Runden zeigte sonst z.B. "Voll 20% + Teil 63% + Kein 18%" = 101%
 * in der Zufriedenheits-Leiste (8/25/7 von 40: 20 + 62,5 + 17,5).
 */
export function partitionPercents(counts: number[], total: number): number[] {
    if (total <= 0) return counts.map(() => 0);
    const exakt = counts.map(c => (c * 100) / total);
    const basis = exakt.map(Math.floor);
    const rest = 100 - basis.reduce((a, b) => a + b, 0);
    const reihenfolge = exakt
        .map((wert, i) => ({ i, nachkomma: wert - basis[i] }))
        .sort((a, b) => b.nachkomma - a.nachkomma || a.i - b.i);
    for (let k = 0; k < rest; k++) basis[reihenfolge[k].i]++;
    return basis;
}

export function calculateWishStats(typeStudents: Student[], nameToStudent: Map<string, Student[]>) {
    let w1Total = 0;
    let w1Fulfilled = 0;
    let w2Total = 0;
    let w2Fulfilled = 0;
    let w3Total = 0;
    let w3Fulfilled = 0;
    let mutualTotal = 0;
    let mutualFulfilled = 0;

    let fullySatisfied = 0;
    let partiallySatisfied = 0;
    let unsatisfied = 0;
    let studentsWithWishes = 0;

    /**
     * Gezählt werden nur Wünsche, die überhaupt aufgehen können – was das heisst, steht in
     * wunschstand.ts. Unerfüllbare mitzuzählen machte die Quote von Daten abhängig, an
     * denen keine Verteilung etwas ändert: In einem Jahrgang 5 mit Bläserklasse standen
     * 47 % da, wo 82 % des Möglichen erreicht waren.
     */
    const profil = domainState.selectedProfile?.id;
    const bewerteWunsch = (s: Student, wunsch: string | undefined) => {
        const stand = beurteileWunsch(s, wunsch, nameToStudent, profil);
        return stand === 'erfuellt' || stand === 'offen' ? { erfuellt: stand === 'erfuellt' } : null;
    };
    const sitztBei = (s: Student, t: Student) =>
        !!s.zugewiesenZu && t.schulform === s.schulform && t.zugewiesenZu === s.zugewiesenZu;

    typeStudents.forEach(s => {
        const w1 = bewerteWunsch(s, s.w1);
        const w2 = bewerteWunsch(s, s.w2);
        const w3 = bewerteWunsch(s, s.w3);

        if (w1) { w1Total++; if (w1.erfuellt) w1Fulfilled++; }
        if (w2) { w2Total++; if (w2.erfuellt) w2Fulfilled++; }
        if (w3) { w3Total++; if (w3.erfuellt) w3Fulfilled++; }

        const mws = domainState.getMutualWishes(s);
        if (mws.length > 0) {
            let hasMutual = false;
            let mutualF = false;
            mws.forEach(mName => {
                // getMutualWishes liefert NAMEN. Beim Rückausdehnen zählen nur Träger,
                // die den Wunsch tatsächlich erwidern - sonst erfüllte ein zufällig
                // anwesender Namensvetter eine Partnerschaft, die es nie gab.
                const partner = (nameToStudent.get(mName.toLowerCase()) || [])
                    .filter(t => t.id !== s.id && (koennenZusammen(s, t, profil) || sitztBei(s, t))
                        && [t.w1, t.w2, t.w3].some(w => !!w && w.toLowerCase() === s.fullname.toLowerCase()));
                if (partner.length > 0) {
                    hasMutual = true;
                    if (partner.some(t => sitztBei(s, t))) {
                        mutualF = true;
                    }
                }
            });
            if (hasMutual) {
                mutualTotal++;
                if (mutualF) {
                    mutualFulfilled++;
                }
            }
        }

        // Zufriedenheit über ALLE vorhandenen Wünsche (W1-W3), nicht nur W1/W2:
        // vorher fiel ein Schüler mit ausschliesslich W3 komplett aus der Auswertung.
        const vorhandene = [w1, w2, w3].filter(w => w !== null);
        if (vorhandene.length > 0) {
            studentsWithWishes++;
            const erfuellt = vorhandene.filter(w => w!.erfuellt).length;
            if (erfuellt === vorhandene.length) fullySatisfied++;
            else if (erfuellt > 0) partiallySatisfied++;
            else unsatisfied++;
        }
    });

    const zufriedenheitProzente = partitionPercents(
        [fullySatisfied, partiallySatisfied, unsatisfied],
        studentsWithWishes
    );

    return {
        w1Total,
        w1Fulfilled,
        w1Percent: w1Total > 0 ? Math.round((w1Fulfilled / w1Total) * 100) : 0,
        w2Total,
        w2Fulfilled,
        w2Percent: w2Total > 0 ? Math.round((w2Fulfilled / w2Total) * 100) : 0,
        w3Total,
        w3Fulfilled,
        w3Percent: w3Total > 0 ? Math.round((w3Fulfilled / w3Total) * 100) : 0,
        mutualTotal,
        mutualFulfilled,
        mutualPercent: mutualTotal > 0 ? Math.round((mutualFulfilled / mutualTotal) * 100) : 0,
        fullySatisfied,
        partiallySatisfied,
        unsatisfied,
        // Als Aufteilung gerundet, damit die drei Anteile zusammen exakt 100% ergeben.
        fullyPercent: zufriedenheitProzente[0],
        partiallyPercent: zufriedenheitProzente[1],
        unsatisfiedPercent: zufriedenheitProzente[2],
        studentsWithWishes
    };
}

/**
 * Klassen, die nach einer Verteilung leer geblieben sind.
 *
 * Fast immer steht dahinter eine zu hoch eingestellte Klassenzahl. Gemeldet wird
 * erst, wenn im selben Zweig überhaupt jemand zugewiesen wurde — vor dem ersten
 * Würfeln sind alle Klassen leer, und das ist der Ausgangszustand, kein Befund.
 * Jeder Zweig wird für sich betrachtet: dass die Förderklassen noch leer sind,
 * sagt nichts über das Gymnasium aus.
 */
export function findEmptyClasses(klassen: Klasse[]): { name: string; typ: string }[] {
    const verteiltJeTyp = new Map<string, number>();
    for (const k of klassen) {
        verteiltJeTyp.set(k.typ, (verteiltJeTyp.get(k.typ) ?? 0) + k.mitglieder.length);
    }
    return klassen
        .filter(k => k.mitglieder.length === 0 && (verteiltJeTyp.get(k.typ) ?? 0) > 0)
        .map(k => ({ name: k.name, typ: k.typ }));
}

/**
 * Profilkinder, die nicht in ihrer Profilklasse sitzen.
 *
 * Die Verteilung setzt sie zuverlässig richtig (siehe profilklassen.test.ts). Übrig
 * bleiben zwei Wege, auf denen es doch passieren kann: von Hand dorthin gezogen –
 * das fixiert das Kind und die nächste Verteilung lässt es dort – oder die
 * Profilklasse war voll. Beides ist schwer zu bemerken, wenn eine Klasse dreissig
 * Karten hat, und beides gehört der Lehrkraft gesagt.
 */
export function findeProfilkinderAmFalschenPlatz(
    klassen: Klasse[],
    profileId: string | undefined
): { schueler: Student; profil: string; sitztIn: string }[] {
    const gefunden: { schueler: Student; profil: string; sitztIn: string }[] = [];
    for (const k of klassen) {
        const rolleDerKlasse = profilKlassenRolle(k, profileId);
        for (const s of k.mitglieder) {
            const eigenes = musikprofil(s, profileId);
            if (eigenes && eigenes !== rolleDerKlasse) {
                gefunden.push({ schueler: s, profil: eigenes, sitztIn: k.name });
            }
        }
    }
    return gefunden;
}

export interface Kapazitaetsbedarf {
    typ: string;
    zweig: string;
    /** Belegung in Plätzen – FSP-Schüler zählen doppelt. */
    effektiveLast: number;
    summeKapazitaet: number;
    fehlendePlaetze: number;
    klassenAnzahl: number;
    /** Kapazität je Klasse, mit der es aufginge. */
    noetigProKlasse: number;
}

/**
 * Reicht die eingestellte Kapazität überhaupt für den Jahrgang?
 *
 * Im J5-Profil stehen die Klassengrößen fest bei 30 bzw. 23 Plätzen. Sind es ein
 * paar Kinder zu viel, läuft die Verteilung zwangsläufig über – der Algorithmus
 * kann das nicht lösen, es sind schlicht zu wenige Plätze. Bisher sah die Lehrkraft
 * nur mehrere rot markierte Klassen und keinen Grund dafür.
 *
 * Gerechnet wird mit der effektiven Last, weil ein Kind mit Förderschwerpunkt zwei
 * Plätze belegt: Genau daran scheitert die Rechnung meist, denn in der Kopfzahl
 * sieht es noch aus, als würde es passen.
 */
export function pruefeKapazitaet(
    klassen: Klasse[],
    schueler: Student[],
    zweigNamen: { R: string; H: string },
    istSammelklasse: (k: Klasse) => boolean = () => false
): Kapazitaetsbedarf[] {
    const befunde: Kapazitaetsbedarf[] = [];
    for (const typ of ['R', 'H'] as const) {
        const desTyps = klassen.filter(k => k.typ === typ);
        if (desTyps.length === 0) continue;

        const effektiveLast = schueler.reduce(
            (summe, s) => (s.schulform === typ ? summe + platzbedarf(s) : summe),
            0
        );
        if (effektiveLast === 0) continue;

        // Die Sammelklasse nimmt alle IB-Kinder auf. Was sie dafür mehr braucht, fehlt den anderen nicht.
        const ibLast = schueler.reduce((summe, s) => (s.schulform === typ && s.hasFSP ? summe + platzbedarf(s) : summe), 0);
        const summeKapazitaet = desTyps.reduce((summe, k) => summe + (istSammelklasse(k) ? Math.max(k.max, ibLast) : k.max), 0);
        const fehlendePlaetze = effektiveLast - summeKapazitaet;
        if (fehlendePlaetze <= 0) continue;

        befunde.push({
            typ,
            zweig: typ === 'R' ? zweigNamen.R : zweigNamen.H,
            effektiveLast,
            summeKapazitaet,
            fehlendePlaetze,
            klassenAnzahl: desTyps.length,
            noetigProKlasse: Math.ceil(effektiveLast / desTyps.length)
        });
    }
    return befunde;
}

export function calculateClassStats(typeClasses: Klasse[]) {
    // Klassen-Kennzahlen
    const sizes = typeClasses.map(k => k.mitglieder.length);
    const effSizes = typeClasses.map(k => domainState.getEffectiveSize(k));
    const minSize = sizes.length > 0 ? Math.min(...sizes) : 0;
    const maxSize = sizes.length > 0 ? Math.max(...sizes) : 0;
    const sizeDiff = maxSize - minSize;

    const minEffSize = effSizes.length > 0 ? Math.min(...effSizes) : 0;
    const maxEffSize = effSizes.length > 0 ? Math.max(...effSizes) : 0;
    const effSizeDiff = maxEffSize - minEffSize;

    // BKU & Spanisch
    const bkuCounts = typeClasses.map(k => k.mitglieder.filter(m => m.bku).length);
    const maxBku = bkuCounts.length > 0 ? Math.max(...bkuCounts) : 0;

    const spanischCounts = typeClasses.map(k => k.mitglieder.filter(m => m.spanisch).length);
    const maxSpanisch = spanischCounts.length > 0 ? Math.max(...spanischCounts) : 0;
    const minSpanisch = spanischCounts.length > 0 ? Math.min(...spanischCounts) : 0;
    const spanDiff = maxSpanisch - minSpanisch;

    const fspCounts = typeClasses.map(k => k.mitglieder.filter(m => m.hasFSP).length);

    const classes = typeClasses.map((k, idx) => {
        const mCount = k.mitglieder.filter(m => m.geschlecht === 'M').length;
        const wCount = k.mitglieder.filter(m => m.geschlecht === 'W').length;
        const profileTags: string[] = domainState.selectedProfile?.tags ?? [];
        const customTagCounts: Record<string, number> = {};
        profileTags.forEach(tag => {
            customTagCounts[tag] = k.mitglieder.filter(m => m.customTags?.[tag]).length;
        });
        return {
            name: k.name,
            size: k.mitglieder.length,
            effSize: effSizes[idx],
            mCount,
            wCount,
            bkuCount: bkuCounts[idx],
            spanischCount: spanischCounts[idx],
            fspCount: fspCounts[idx],
            customTagCounts
        };
    });

    return {
        minSize,
        maxSize,
        sizeDiff,
        effSizeDiff,
        bkuCounts,
        maxBku,
        spanischCounts,
        maxSpanisch,
        minSpanisch,
        spanDiff,
        fspCounts,
        classes
    };
}
