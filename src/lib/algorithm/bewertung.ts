import type { Student, Klasse, SchoolFormSettings } from '../types';
import { MAX_BKU_PER_CLASS } from '../types';
import { addToMap } from './namensIndex';
import { musikprofil, platzbedarf, profilKlassenRolle, type Musikprofil } from './klassen';
import { wunschErfuellbar } from './wunschstand';

/**
 * Die Gewichte der harten Regeln. Sie sind nicht frei wählbar: Jede Stufe muss über dem
 * liegen, was die Stufen darunter zusammen aufbringen können.
 *
 *  - Wünsche: Zwei Kinder, die nur einander haben, bringen bei "absolut" 96.000
 *    (zweimal Erstwunsch samt Aufschlag, siehe wunschpunkte).
 *  - IB-Bündelung und strenges BKU-Limit liegen darüber.
 *  - Die Trennung liegt über beidem. Die Bündelung wog einmal 900.000 – damit setzte die
 *    Verteilung zwei IB-Kinder mit eingetragener Trennung IMMER zusammen, obwohl in den
 *    Nachbarklassen Platz war. Bündeln ist ein organisatorischer Wunsch, eine Trennung
 *    eine pädagogische Entscheidung.
 *  - Darüber folgen die Musikklassen (siehe profilstrafe) und die Kapazität.
 */

/** Mehr als die höchste Musikstrafe (900.000): Ein Platz zu viel erspart höchstens ein Kind am falschen Ort. */
const UEBERFUELLT = 1000000;
const TRENNUNG = 200000;
/** Beim Zuteilen je Kind ausserhalb der Sammelklasse, insgesamt je weiterer Klasse mit IB-Kindern. */
const IB_BUENDELUNG = 100000;
/** Je IB-Kind am falschen Ort: beim Aufteilen in derselben Klasse, beim Bündeln ausserhalb. */
const IB_KIND = 1000;
/** Weiche Reservierung: Kinder ohne IB sollen die Sammelklasse meiden, damit sie klein bleibt. */
const KEIN_IB_IN_SAMMELKLASSE = 5000;
/** Je BKU-Kind über dem Limit. */
const BKU_STRENG = 100000;
const BKU_LOCKER = 1000;

/** Punkte je erfülltem Wunsch. */
const WUNSCHPUNKTE = {
    ausgewogen: { w1: 400, w2: 150, w3: 60 },
    hoch: { w1: 3000, w2: 1000, w3: 400 },
    absolut: { w1: 20000, w2: 8000, w3: 3000 }
};

export function wunschpunkte(settings: SchoolFormSettings) {
    const punkte = WUNSCHPUNKTE[settings.prioritaetWuensche] ?? WUNSCHPUNKTE.ausgewogen;
    return {
        ...punkte,
        /**
         * Aufschlag für ein Kind, das mit keinem seiner Wunschkinder zusammensitzt, obwohl
         * es möglich wäre. Ohne ihn kennt die Bewertung das Ziel "jedes Kind wenigstens ein
         * Freund" nicht: Eines mit Erst- und Zweitwunsch neben einem ganz ohne stand dann
         * besser da als zwei mit je einem Wunsch.
         *
         * Mehr als Erst- und Zweitwunsch zusammen lohnt nicht. Der doppelte Wert liess in
         * Messungen kaum weniger Kinder leer ausgehen und kostete nur Erstwünsche.
         */
        leer: punkte.w1 + punkte.w2
    };
}

/** Gehört das Kind in die IB-Sammelklasse? Ein Musikprofil bindet stärker. */
function wirdGebuendelt(s: Student, profile: string): boolean {
    return s.hasFSP && !musikprofil(s, profile);
}

/**
 * Wie schlecht passen Kind und Klasse zusammen, wenn es Musikklassen gibt? Welche Klasse
 * welches Profil trägt, legt profilKlassenRolle() fest – dieselbe Quelle beschriftet die
 * Spalte auf dem Board.
 *
 * Alle drei Werte liegen UNTER der Kapazitätsstrafe: Ist die Bläserklasse voll, soll ein
 * überzähliges Bläserkind weichen und sie nicht überfüllen. Dann ist die gemischte Klasse
 * günstiger als die fremde Musikklasse.
 *
 * Die Reservierung ist der Grund, warum 05G1 und 05G2 bei einem kleinen Musikjahrgang
 * deutlich leerer bleiben als die übrigen: Sie liegt so weit über allen Misch-Kriterien,
 * dass dort praktisch nur Musikkinder landen. Auf dem Board steht deshalb der Profilname
 * am Spaltenkopf, sonst wirkt die halbleere Klasse wie ein Fehler.
 */
function profilstrafe(eigenes: Musikprofil | null, rolle: Musikprofil | null): number {
    if (eigenes === rolle) return 0;
    if (!eigenes) return 500000;
    return rolle ? 900000 : 600000;
}

export function scoreKlasseForStudent(
    s: Student,
    k: Klasse,
    designatedFspClass: string,
    settings: SchoolFormSettings,
    fspSplitModeR: boolean,
    fspSplitModeH: boolean,
    nameMap: Map<string, Student[]>,
    profile: string = 'j7',
    grundschuleGroups: Map<string, number> = new Map()
): number {
    // PERF: Ein einziger Durchlauf über k.mitglieder statt bis zu 11 separaten
    // filter()/some()-Pässen. Diese Funktion ist der heisseste Pfad der Anwendung
    // (Monte-Carlo-Pässe × Schüler × Klassen); m.fullname.toLowerCase() wurde
    // vorher bis zu 4× pro Mitglied berechnet, jetzt genau einmal.
    const sFullnameLower = s.fullname.toLowerCase();
    const sDn1 = s.dn1 ? s.dn1.toLowerCase() : '';
    const sDn2 = s.dn2 ? s.dn2.toLowerCase() : '';
    const sW1 = s.w1 ? s.w1.toLowerCase() : '';
    const sW2 = s.w2 ? s.w2.toLowerCase() : '';
    const sW3 = s.w3 ? s.w3.toLowerCase() : '';

    let currentEffSize = 0;
    let hasTrennung = false;
    let hasW1 = false, hasW2 = false, hasW3 = false;
    let bkuCount = 0, spanischCount = 0, mCount = 0, wCount = 0, fspCount = 0, gsCount = 0;

    for (let i = 0; i < k.mitglieder.length; i++) {
        const m = k.mitglieder[i];
        currentEffSize += platzbedarf(m);
        if (m.hasFSP) fspCount++;
        if (m.bku) bkuCount++;
        if (m.spanisch) spanischCount++;
        if (m.geschlecht === 'M') mCount++;
        else if (m.geschlecht === 'W') wCount++;
        if (s.grundschule && m.grundschule === s.grundschule) gsCount++;

        const mLower = m.fullname.toLowerCase();
        if (sW1 && mLower === sW1) hasW1 = true;
        if (sW2 && mLower === sW2) hasW2 = true;
        if (sW3 && mLower === sW3) hasW3 = true;

        if (!hasTrennung) {
            if ((sDn1 && sDn1 === mLower) || (sDn2 && sDn2 === mLower)) hasTrennung = true;
            else if (m.dn1 && m.dn1.toLowerCase() === sFullnameLower) hasTrennung = true;
            else if (m.dn2 && m.dn2.toLowerCase() === sFullnameLower) hasTrennung = true;
        }
    }

    let addedSize = platzbedarf(s);

    let sc = currentEffSize * 10;

    // Strafpunkte bei Überschreiten des Klassengrößen-Limits (strikte Grenze k.max, K.O.-Kriterium)
    if (currentEffSize + addedSize > k.max) {
        const overLimit = currentEffSize + addedSize - k.max;
        sc += UEBERFUELLT + overLimit * 50000 + Math.pow(overLimit, 2) * 10000;
    }

    // Trennungen sind ein K.O.-Kriterium
    if (hasTrennung) {
        sc += TRENNUNG;
    }

    const boni = wunschpunkte(settings);
    if (hasW1) sc -= boni.w1;
    // Ist der Erstwunsch unmöglich, rückt der Zweitwunsch auf dessen Rang.
    if (hasW2) sc -= s.w1 && !wunschErfuellbar(s, s.w1, nameMap, profile) ? boni.w1 : boni.w2;
    if (hasW3) sc -= boni.w3;

    if (s.bku && k.typ === 'R' && bkuCount + 1 > MAX_BKU_PER_CLASS) {
        // W2-Fix: Schwellenwert war '>= 15', globaler Score nutzte '> 15' → jetzt einheitlich '> 15'.
        // Strafe greift, wenn die Klasse bereits 15 BKU-Schüler hat und der neue Schüler (+1) dazukommt.
        sc += settings.strengesBkuLimit ? BKU_STRENG : BKU_LOCKER;
    }

    // Spanisch-Verteilung (nur Realschule) - Quadratische Delta-Bewertung
    if (s.spanisch && k.typ === 'R' && settings.spanischAusgleichen) {
        sc += (2 * (spanischCount - k.targetSpan) + 1) * 50;
    }

    // Geschlechtsverteilung - Quadratische Delta-Bewertung
    // Nur für M/W bewerten: 'D'/divers oder leere Angaben würden sonst pauschal als
    // weiblich gezählt werden, obwohl calculateGlobalScore() sie gar nicht berücksichtigt.
    if (settings.geschlechtAusgleichen && (s.geschlecht === 'M' || s.geschlecht === 'W')) {
        const sameGenderCount = s.geschlecht === 'M' ? mCount : wCount;
        const otherGenderCount = s.geschlecht === 'M' ? wCount : mCount;
        sc += (2 * (sameGenderCount - otherGenderCount) + 1) * 30;
    }

    if (wirdGebuendelt(s, profile)) {
        const currentFSP = fspCount;
        const isSplitActive = s.schulform === 'R' ? fspSplitModeR : fspSplitModeH;
        if (isSplitActive) {
            // Wenn aufteilen aktiv, bestrafe die Konzentration von IB-Schülern in einer Klasse
            sc += currentFSP * IB_KIND;
        } else {
            // Wenn aufteilen inaktiv, in EINE Klasse bündeln – als weicher Überlauf: Ist die
            // Sammelklasse voll oder sitzt dort jemand, von dem das Kind getrennt sein soll,
            // geht es in die nächste.
            if (designatedFspClass) {
                if (k.name !== designatedFspClass) {
                    sc += IB_BUENDELUNG; // Strafe, wenn nicht in der ausgewählten IB-Klasse
                }
            } else if (currentFSP > 0) {
                sc -= IB_BUENDELUNG; // Bonus für die erste Klasse mit bestehenden IB-Schülern
            }
        }
    }

    if (profile === 'j5') {
        sc += profilstrafe(musikprofil(s, profile), profilKlassenRolle(k, profile));

        if (!s.hasFSP && istSammelklasse(k, profile, fspSplitModeH)) sc += KEIN_IB_IN_SAMMELKLASSE;

        if (s.grundschule) {
            const key = s.schulform + '_' + s.grundschule;
            const groupSize = grundschuleGroups.get(key);
            if (groupSize && groupSize <= 4 && gsCount > 0) {
                sc -= 1000 * gsCount;
            }
        }
    }

    return sc;
}

/** 05F1 -> 1 */
function klassenNummer(k: Klasse): number {
    return parseInt(k.name.match(/\d+$/)?.[0] ?? '-1', 10);
}

/**
 * In der Förderstufe ist die 05F1 die Sammelklasse der IB-Kinder – aber nur, solange gebündelt
 * wird. Beim Aufteilen hielt dieselbe Regel alle anderen Kinder aus ihr fern, und übrig blieb
 * eine Klasse aus fünf IB-Kindern neben dreien mit siebzehn.
 */
function istSammelklasse(k: Klasse, profile: string, fspSplitModeH: boolean): boolean {
    return profile === 'j5' && k.typ === 'H' && !fspSplitModeH && klassenNummer(k) === 1;
}

/** Alles, was die Bewertung ausser der Besetzung selbst wissen muss. */
export interface Bewertungsrahmen {
    settingsR: SchoolFormSettings;
    settingsH: SchoolFormSettings;
    fspSplitModeR: boolean;
    fspSplitModeH: boolean;
    profile: string;
    grundschuleGroups: Map<string, number>;
    /**
     * Kleingeschriebener Name -> Schüler, für die Frage, ob ein Wunsch erfüllbar ist. Hängt
     * nur davon ab, WER verteilt ist, nicht wo – beim Tauschen ändert sie sich also nie.
     */
    nameMap: Map<string, Student[]>;
    /** Zwischenspeicher der Bewertung, wird bei Bedarf angelegt. */
    steckbriefe?: Map<Student, Steckbrief>;
}

/** Ergänzt die Einstellungen um das, was sich aus der Schülerliste ergibt. */
export function erstelleRahmen(
    schueler: Student[],
    einstellungen: Pick<Bewertungsrahmen, 'settingsR' | 'settingsH' | 'fspSplitModeR' | 'fspSplitModeH' | 'profile'>
): Bewertungsrahmen {
    const nameMap = new Map<string, Student[]>();
    const grundschuleGroups = new Map<string, number>();
    for (const s of schueler) {
        addToMap(nameMap, s);
        if (!s.grundschule) continue;
        const key = s.schulform + '_' + s.grundschule;
        grundschuleGroups.set(key, (grundschuleGroups.get(key) ?? 0) + 1);
    }
    return { ...einstellungen, nameMap, grundschuleGroups };
}

/**
 * Gesamtbewertung einer Einteilung – niedriger ist besser.
 *
 * Zerfällt in Punkte je Klasse und Punkte des Vergleichs. Wer nur zwei Klassen verändert,
 * muss deshalb nur diese beiden neu rechnen (siehe nachoptimierung.ts).
 */
export function calculateGlobalScore(
    klassen: Klasse[],
    settingsR: SchoolFormSettings,
    settingsH: SchoolFormSettings,
    fspSplitModeR: boolean,
    fspSplitModeH: boolean,
    profile: string = 'j7',
    grundschuleGroups: Map<string, number> = new Map(),
    vorberechneteNameMap?: Map<string, Student[]>
): number {
    if (!klassen || klassen.length === 0) return 0;

    let nameMap = vorberechneteNameMap;
    if (!nameMap) {
        nameMap = new Map<string, Student[]>();
        for (const k of klassen) for (const m of k.mitglieder) addToMap(nameMap, m);
    }
    const rahmen = { settingsR, settingsH, fspSplitModeR, fspSplitModeH, profile, grundschuleGroups, nameMap };
    return klassen.reduce(
        (summe, k) => summe + bewerteKlasse(k, rahmen),
        bewerteVerbund(klassen.map(k => verbundwerte(k, profile)), rahmen)
    );
}

/** Was eine Klasse zum Vergleich mit den anderen beiträgt. */
export interface Verbundwerte {
    typ: string;
    plaetze: number;
    ibKinder: number;
}

export function verbundwerte(k: Klasse, profile: string): Verbundwerte {
    let plaetze = 0;
    let ibKinder = 0;
    for (const m of k.mitglieder) {
        plaetze += platzbedarf(m);
        if (wirdGebuendelt(m, profile)) ibKinder++;
    }
    return { typ: k.typ, plaetze, ibKinder };
}

/** Punkte, die erst im Vergleich der Klassen entstehen: Größenunterschiede und IB-Bündelung. */
export function bewerteVerbund(werte: Verbundwerte[], rahmen: Bewertungsrahmen): number {
    let plaetze = 0;
    let plaetzeQuadrat = 0;
    for (const w of werte) {
        plaetze += w.plaetze;
        plaetzeQuadrat += w.plaetze * w.plaetze;
    }

    let score = (plaetzeQuadrat - (plaetze * plaetze) / (werte.length || 1)) * 100;
    if (!rahmen.fspSplitModeR) score += bewerteBuendelung(werte, 'R');
    if (!rahmen.fspSplitModeH) score += bewerteBuendelung(werte, 'H');
    return score;
}

/**
 * Schwer wiegt, wie viele KLASSEN eine Förderung brauchen, leicht jedes Kind ausserhalb der
 * grössten Gruppe. Beides wird gebraucht: Ohne den kleinen Betrag löste sich die ganze
 * Gruppe auf, sobald zwei IB-Kinder zu trennen sind. Und mit dem grossen Betrag je Kind –
 * ausprobiert – rissen Freundesgruppen auseinander, wenn die IB-Kinder ohnehin nicht in
 * eine Klasse passen (J7: 6 statt 2 Kinder ohne jedes Wunschkind).
 */
function bewerteBuendelung(werte: Verbundwerte[], typ: string): number {
    let klassen = 0, gesamt = 0, groesste = 0;
    for (const w of werte) {
        if (w.typ !== typ || w.ibKinder === 0) continue;
        klassen++;
        gesamt += w.ibKinder;
        groesste = Math.max(groesste, w.ibKinder);
    }
    return klassen > 1 ? IB_BUENDELUNG * (klassen - 1) + IB_KIND * (gesamt - groesste) : 0;
}

/** Was von einem Kind in die Bewertung eingeht und nicht davon abhängt, wo es sitzt. */
interface Steckbrief {
    name: string;
    w1: string;
    w2: string;
    w3: string;
    dn1: string;
    dn2: string;
    /** Der Erstwunsch ist unmöglich, der zweite rückt auf dessen Rang. */
    zweiterRuecktAuf: boolean;
    /** Wenigstens einer der Wünsche liesse sich erfüllen. */
    hatErfuellbaren: boolean;
    /** Aus der eigenen Grundschule kommen so wenige, dass sie zusammenbleiben sollen. */
    kleineGruppe: boolean;
}

/**
 * PERF: einmal je Kind statt bei jeder Bewertung. Allein das Kleinschreiben der Namen machte
 * sonst den grössten Teil der Laufzeit der Nachoptimierung aus.
 */
function steckbrief(s: Student, rahmen: Bewertungsrahmen): Steckbrief {
    rahmen.steckbriefe ??= new Map();
    let b = rahmen.steckbriefe.get(s);
    if (!b) {
        const geht = (wunsch: string | undefined) => wunschErfuellbar(s, wunsch, rahmen.nameMap, rahmen.profile);
        const gruppe = rahmen.grundschuleGroups.get(s.schulform + '_' + s.grundschule);
        b = {
            name: s.fullname.toLowerCase(),
            w1: s.w1?.toLowerCase() ?? '',
            w2: s.w2?.toLowerCase() ?? '',
            w3: s.w3?.toLowerCase() ?? '',
            dn1: s.dn1?.toLowerCase() ?? '',
            dn2: s.dn2?.toLowerCase() ?? '',
            zweiterRuecktAuf: !!s.w1 && !geht(s.w1),
            hatErfuellbaren: geht(s.w1) || geht(s.w2) || geht(s.w3),
            kleineGruppe: rahmen.profile === 'j5' && !!s.grundschule && !!gruppe && gruppe <= 4
        };
        rahmen.steckbriefe.set(s, b);
    }
    return b;
}

/** Punkte, die allein von der Besetzung dieser Klasse abhängen. */
export function bewerteKlasse(k: Klasse, rahmen: Bewertungsrahmen): number {
    const { profile } = rahmen;
    const settings = k.typ === 'R' ? rahmen.settingsR : rahmen.settingsH;
    let score = 0;

    // PERF: ein Durchlauf für alle Zähler. Die Nachoptimierung ruft diese Funktion
    // zehntausendfach auf.
    let belegt = 0, bku = 0, spanisch = 0, jungen = 0, maedchen = 0, fsp = 0;
    const namen = new Map<string, number>();
    const jeGrundschule = new Map<string, number>();
    for (const m of k.mitglieder) {
        belegt += platzbedarf(m);
        if (m.hasFSP) fsp++;
        if (m.bku) bku++;
        if (m.spanisch) spanisch++;
        if (m.geschlecht === 'M') jungen++;
        else if (m.geschlecht === 'W') maedchen++;
        const { name } = steckbrief(m, rahmen);
        namen.set(name, (namen.get(name) ?? 0) + 1);
        if (profile === 'j5' && m.grundschule) jeGrundschule.set(m.grundschule, (jeGrundschule.get(m.grundschule) ?? 0) + 1);
    }

    // Kapazität (strikte Grenze k.max, K.O.-Kriterium). Je Platz, nicht je Klasse: Mit einer
    // Pauschale war jeder weitere Platz fast umsonst. Eine Klasse mit 39 belegten von 30
    // Plätzen kostete weniger als fünf Kinder ohne Instrument in den Musikklassen. Der zweite
    // Summand verteilt den Überhang gleichmässig, wenn die Plätze insgesamt nicht reichen.
    if (belegt > k.max) {
        const zuViel = belegt - k.max;
        score += zuViel * UEBERFUELLT + zuViel * zuViel * 10000;
    }

    if (k.typ === 'R' && bku > MAX_BKU_PER_CLASS) {
        // Je Kind über dem Limit, wie beim einzelnen Zuteilen. Eine Pauschale je Klasse
        // machte jedes weitere Kind umsonst: 54 BKU-Kinder auf drei Klassen ergaben
        // 20/19/15 statt 18/18/18. Der kleine zweite Summand verteilt den Überhang
        // gleichmässig, wenn die Plätze insgesamt nicht reichen.
        const zuViel = bku - MAX_BKU_PER_CLASS;
        score += zuViel * (settings.strengesBkuLimit ? BKU_STRENG : BKU_LOCKER) + zuViel * (zuViel - 1) * 500;
    }

    if (k.typ === 'R' && settings.spanischAusgleichen) {
        score += Math.pow(spanisch - k.targetSpan, 2) * 50;
    }

    if (settings.geschlechtAusgleichen) {
        score += Math.pow(jungen - maedchen, 2) * 30;
    }

    // Aufteilen aktiv: Jedes IB-Kind kostet umso mehr, je mehr schon da sind, wie beim einzelnen
    // Zuteilen. Mit demselben Betrag für jedes weitere wäre 9/5/3/3 so gut wie 5/5/5/5.
    if (k.typ === 'R' ? rahmen.fspSplitModeR : rahmen.fspSplitModeH) {
        score += fsp * (fsp - 1) / 2 * IB_KIND;
    }

    const boni = wunschpunkte(settings);
    const rolle = profilKlassenRolle(k, profile);
    const sammelklasse = istSammelklasse(k, profile, rahmen.fspSplitModeH);

    for (const s of k.mitglieder) {
        const b = steckbrief(s, rahmen);
        /** Sitzt ein ANDERES Kind dieses Namens in der Klasse? */
        const istDabei = (name: string) => name !== '' && (namen.get(name) ?? 0) > (name === b.name ? 1 : 0);

        if (istDabei(b.dn1)) score += TRENNUNG;
        if (istDabei(b.dn2)) score += TRENNUNG;

        const w1 = istDabei(b.w1), w2 = istDabei(b.w2), w3 = istDabei(b.w3);
        if (w1) score -= boni.w1;
        if (w2) score -= b.zweiterRuecktAuf ? boni.w1 : boni.w2;
        if (w3) score -= boni.w3;
        if (b.hatErfuellbaren && !w1 && !w2 && !w3) score += boni.leer;

        if (profile === 'j5') {
            score += profilstrafe(musikprofil(s, profile), rolle);

            if (!s.hasFSP && sammelklasse) score += KEIN_IB_IN_SAMMELKLASSE;

            if (b.kleineGruppe) score -= 1000 * (jeGrundschule.get(s.grundschule!)! - 1);
        }
    }

    return score;
}
