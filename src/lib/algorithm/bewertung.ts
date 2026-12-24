import type { Student, Klasse, SchoolFormSettings } from '../types';
import { MAX_BKU_PER_CLASS } from '../types';
import { addToMap } from './namensIndex';
import { hatSammelklasse, istSammelklasse, musikprofil, platzbedarf, profilKlassenRolle, type Musikprofil } from './klassen';
import { wunschErfuellbar } from './wunschstand';

/**
 * Die Gewichte der harten Regeln. Sie sind nicht frei wählbar: Jede Stufe muss über dem
 * liegen, was die Stufen darunter zusammen aufbringen können.
 *
 *  - Wünsche: Auf ein einziges Kind kann die ganze Klasse warten. Bei "absolut" bringt jedes,
 *    das nur dieses eine zum Freund hat, 48.000 (Erstwunsch samt Aufschlag, siehe
 *    wunschpunkte). Das sind bei 35 Kindern 1,7 Millionen, und ein Tausch bewegt zwei.
 *  - IB-Bündelung und strenges BKU-Limit liegen darüber.
 *  - Die Trennung liegt über beidem: Bündeln ist ein organisatorischer Wunsch, eine Trennung
 *    eine pädagogische Entscheidung.
 *  - Darüber folgen die Musikklassen (siehe profilstrafe) und die Kapazität.
 *  - Nur in der Förderstufe geht noch etwas vor: Alle IB-Kinder gehören in die 05F1, gleich wie
 *    viele Plätze sie hat, und allein eine Trennung hält eines von ihnen draußen. Beides steht
 *    deshalb über der Kapazität. Läge es darunter, teilte sich die Gruppe ab dem zwölften Kind,
 *    und ein von Hand in die 05F1 gezogenes Kind verdrängte dort eines mit IB.
 *
 * Eine Trennung wog einmal 200.000, gerechnet war mit zwei Kindern, die nur einander haben.
 * Saßen aber vier Fixierte mit demselben einzigen Freund in einer Klasse, holten sie ihn sich,
 * auch wenn er dort von jemandem getrennt sein sollte. Aus demselben Grund verteilten sich die
 * IB-Kinder bei "absolut" fast immer auf mehrere Klassen.
 */

/** Je Platz zu viel. Ein Vielfaches der höchsten Musikstrafe: Ein Platz kann mehr als ein Kind verdrängen. */
export const UEBERFUELLT = 10_000_000_000;
/** Je eingetragener Trennung, die verletzt ist. */
const TRENNUNG = 100_000_000;
/** Förderstufe: je IB-Kind ausserhalb der 05F1. Mehr, als seine zwei Plätze dort je kosten. */
const IB_NICHT_IN_05F1 = 100_000_000_000;
/** Förderstufe: je verletzter Trennung, an der ein IB-Kind beteiligt ist. */
const TRENNUNG_VON_IB = 1_000_000_000_000;
/** Beim Zuteilen je Kind ausserhalb der Sammelklasse, insgesamt je weiterer Klasse mit IB-Kindern. */
const IB_BUENDELUNG = 10_000_000;
/** Je IB-Kind am falschen Ort: beim Aufteilen in derselben Klasse, beim Bündeln ausserhalb. */
const IB_KIND = 1000;
/** Weiche Reservierung: Kinder ohne IB sollen die Sammelklasse meiden, damit sie klein bleibt. */
const KEIN_IB_IN_SAMMELKLASSE = 5000;
/** Je BKU-Kind über dem Limit. */
const BKU_STRENG = 10_000_000;
const BKU_LOCKER = 1000;

/**
 * Punkte je erfülltem Wunsch. `leer` ist der Aufschlag für ein Kind, das mit keinem seiner
 * Wunschkinder zusammensitzt, obwohl es möglich wäre. Ohne ihn kennt die Bewertung das Ziel
 * "jedes Kind wenigstens ein Freund" nicht: Eines mit Erst- und Zweitwunsch neben einem ganz
 * ohne stand dann besser da als zwei mit je einem Wunsch.
 *
 * Mehr als Erst- und Zweitwunsch zusammen lohnt dafür nicht. Der doppelte Wert liess in
 * Messungen kaum weniger Kinder leer ausgehen und kostete nur Erstwünsche.
 */
const WUNSCHPUNKTE = {
    ausgewogen: { w1: 400, w2: 150, w3: 60, leer: 550 },
    hoch: { w1: 3000, w2: 1000, w3: 400, leer: 4000 },
    absolut: { w1: 20000, w2: 8000, w3: 3000, leer: 28000 }
};

export function wunschpunkte(settings: SchoolFormSettings) {
    return WUNSCHPUNKTE[settings.prioritaetWuensche] ?? WUNSCHPUNKTE.ausgewogen;
}

/**
 * Kapazität (strikte Grenze k.max, K.O.-Kriterium). Je Platz, nicht je Klasse: Mit einer
 * Pauschale war jeder weitere Platz fast umsonst. Eine Klasse mit 39 belegten von 30 Plätzen
 * kostete weniger als fünf Kinder ohne Instrument in den Musikklassen. Der zweite Summand
 * verteilt den Überhang gleichmässig, wenn die Plätze insgesamt nicht reichen.
 */
function ueberlauf(belegt: number, max: number): number {
    const zuViel = Math.max(0, belegt - max);
    return zuViel * UEBERFUELLT + zuViel * zuViel * (UEBERFUELLT / 100);
}

/** Was die Klasse an Plätzen zu viel kostet. In der Sammelklasse kostet nur, was zu den IB-Kindern hinzukommt. */
function platzstrafe(belegt: number, durchIb: number, max: number, sammelklasse: boolean): number {
    return ueberlauf(belegt, max) - (sammelklasse ? ueberlauf(durchIb, max) : 0);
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
    if (!eigenes) return 500_000_000;
    return rolle ? 900_000_000 : 600_000_000;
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

    const foerderstufe = hatSammelklasse(k.typ, profile, fspSplitModeH);
    const sammelklasse = istSammelklasse(k, profile, fspSplitModeH);

    let currentEffSize = 0, durchIb = 0;
    let trennungen = 0, trennungenVonIb = 0;
    let dn1Ib = false, dn2Ib = false;
    let hasDn1 = false, hasDn2 = false;
    let hasW1 = false, hasW2 = false, hasW3 = false;
    let bkuCount = 0, spanischCount = 0, mCount = 0, wCount = 0, fspCount = 0, gsCount = 0;

    for (let i = 0; i < k.mitglieder.length; i++) {
        const m = k.mitglieder[i];
        currentEffSize += platzbedarf(m);
        if (m.hasFSP) { fspCount++; durchIb += platzbedarf(m); }
        if (m.bku) bkuCount++;
        if (m.spanisch) spanischCount++;
        if (m.geschlecht === 'M') mCount++;
        else if (m.geschlecht === 'W') wCount++;
        if (s.grundschule && m.grundschule === s.grundschule) gsCount++;

        const mLower = m.fullname.toLowerCase();
        if (sW1 && mLower === sW1) hasW1 = true;
        if (sW2 && mLower === sW2) hasW2 = true;
        if (sW3 && mLower === sW3) hasW3 = true;

        const mitIb = foerderstufe && (s.hasFSP || m.hasFSP);
        if (sDn1 && mLower === sDn1) { hasDn1 = true; dn1Ib ||= mitIb; }
        if (sDn2 && mLower === sDn2) { hasDn2 = true; dn2Ib ||= mitIb; }
        for (const name of [m.dn1, m.dn2]) {
            if (!name || name.toLowerCase() !== sFullnameLower) continue;
            if (mitIb) trennungenVonIb++; else trennungen++;
        }
    }

    let addedSize = platzbedarf(s);

    let sc = currentEffSize * 10;

    sc += platzstrafe(currentEffSize + addedSize, durchIb + (s.hasFSP ? addedSize : 0), k.max, sammelklasse)
        - platzstrafe(currentEffSize, durchIb, k.max, sammelklasse);

    // Je Trennung, nicht einmal je Klasse: Sitzt überall jemand, von dem das Kind getrennt sein
    // soll, dann wenigstens dort, wo es die wenigsten sind.
    if (hasDn1) { if (dn1Ib) trennungenVonIb++; else trennungen++; }
    if (hasDn2) { if (dn2Ib) trennungenVonIb++; else trennungen++; }
    sc += trennungen * TRENNUNG + trennungenVonIb * TRENNUNG_VON_IB;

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
        } else if (foerderstufe) {
            if (!sammelklasse) sc += IB_NICHT_IN_05F1;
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

        if (!s.hasFSP && sammelklasse) sc += KEIN_IB_IN_SAMMELKLASSE;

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
    merkzettel?: Merkzettel;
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
        bewerteVerbund(klassen.map(k => verbundwerte(k, rahmen)), rahmen)
    );
}

/** Was eine Klasse zum Vergleich mit den anderen beiträgt. */
export interface Verbundwerte {
    typ: string;
    plaetze: number;
    ibKinder: number;
    /** Hierhin sollen die IB-Kinder, auch wenn noch keines da ist (siehe istSammelklasse). */
    sammelklasse: boolean;
}

export function verbundwerte(k: Klasse, rahmen: Bewertungsrahmen, besetzung = steckbriefe(k, rahmen)): Verbundwerte {
    let plaetze = 0;
    let ibKinder = 0;
    for (const b of besetzung) {
        plaetze += b.plaetze;
        if (b.gebuendelt) ibKinder++;
    }
    return { typ: k.typ, plaetze, ibKinder, sammelklasse: istSammelklasse(k, rahmen.profile, rahmen.fspSplitModeH) };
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
 *
 * Steht die Sammelklasse fest, zählt sie immer mit, und an ihr wird gemessen, dann aber schwer:
 * Muss eines wegen einer Trennung weichen, sollen die übrigen bleiben und nicht ihren Freunden folgen.
 */
function bewerteBuendelung(werte: Verbundwerte[], typ: string): number {
    let klassen = 0, gesamt = 0, groesste = 0, inSammelklasse: number | null = null;
    for (const w of werte) {
        if (w.typ !== typ) continue;
        if (w.sammelklasse) inSammelklasse = w.ibKinder;
        if (w.ibKinder > 0 || w.sammelklasse) klassen++;
        gesamt += w.ibKinder;
        groesste = Math.max(groesste, w.ibKinder);
    }
    if (klassen <= 1 || gesamt === 0) return 0;
    const ausserhalb = inSammelklasse === null ? IB_KIND * (gesamt - groesste) : IB_NICHT_IN_05F1 * (gesamt - inSammelklasse);
    return IB_BUENDELUNG * (klassen - 1) + ausserhalb;
}

/** Was von einem Kind in die Bewertung eingeht und nicht davon abhängt, wo es sitzt. */
export interface Steckbrief {
    /** Namen und Grundschulen als Nummern, gleiche haben dieselbe. 0 heißt: nichts eingetragen. */
    name: number;
    w1: number;
    w2: number;
    w3: number;
    dn1: number;
    dn2: number;
    grundschule: number;
    plaetze: number;
    foerderung: boolean;
    /** Gehört in die IB-Sammelklasse, siehe wirdGebuendelt. */
    gebuendelt: boolean;
    bku: boolean;
    spanisch: boolean;
    /** Jungen 1, Mädchen -1, alle anderen 0: Die Summe ist der Überhang der Klasse. */
    geschlecht: number;
    musik: Musikprofil | null;
    /** Der Erstwunsch ist unmöglich, der zweite rückt auf dessen Rang. */
    zweiterRuecktAuf: boolean;
    /** Wenigstens einer der Wünsche liesse sich erfüllen. */
    hatErfuellbaren: boolean;
    /** Aus der eigenen Grundschule kommen so wenige, dass sie zusammenbleiben sollen. */
    kleineGruppe: boolean;
}

/** Was sich die Bewertung zwischen zwei Aufrufen merkt. */
interface Merkzettel {
    steckbriefe: Map<Student, Steckbrief>;
    nummern: Map<string, number>;
    /** Nummer -> wie viele Kinder dieses Namens gerade in der Klasse sitzen, zwischen zwei Aufrufen 0. */
    anwesend: number[];
}

const merkzettelVon = (rahmen: Bewertungsrahmen): Merkzettel =>
    rahmen.merkzettel ??= { steckbriefe: new Map(), nummern: new Map(), anwesend: [0] };

/**
 * PERF: einmal je Kind statt bei jeder Bewertung, und mit Nummern statt Namen. Das Vergleichen
 * von Texten machte sonst den grössten Teil der Laufzeit der Nachoptimierung aus.
 */
export function steckbrief(s: Student, rahmen: Bewertungsrahmen): Steckbrief {
    const { steckbriefe, nummern, anwesend } = merkzettelVon(rahmen);
    let b = steckbriefe.get(s);
    if (!b) {
        const nummer = (text: string | undefined) => {
            if (!text) return 0;
            let nr = nummern.get(text);
            if (nr === undefined) {
                nr = anwesend.push(0) - 1;
                nummern.set(text, nr);
            }
            return nr;
        };
        const geht = (wunsch: string | undefined) => wunschErfuellbar(s, wunsch, rahmen.nameMap, rahmen.profile);
        const gruppe = rahmen.grundschuleGroups.get(s.schulform + '_' + s.grundschule);
        const mitGrundschule = rahmen.profile === 'j5' && !!s.grundschule;
        b = {
            name: nummer(s.fullname.toLowerCase()),
            w1: nummer(s.w1?.toLowerCase()),
            w2: nummer(s.w2?.toLowerCase()),
            w3: nummer(s.w3?.toLowerCase()),
            dn1: nummer(s.dn1?.toLowerCase()),
            dn2: nummer(s.dn2?.toLowerCase()),
            // Die Namen sind alle kleingeschrieben, der Vorsatz hält beides auseinander.
            grundschule: mitGrundschule ? nummer('Grundschule ' + s.grundschule) : 0,
            plaetze: platzbedarf(s),
            foerderung: s.hasFSP,
            gebuendelt: wirdGebuendelt(s, rahmen.profile),
            bku: s.bku,
            spanisch: s.spanisch,
            geschlecht: s.geschlecht === 'M' ? 1 : s.geschlecht === 'W' ? -1 : 0,
            musik: musikprofil(s, rahmen.profile),
            zweiterRuecktAuf: !!s.w1 && !geht(s.w1),
            hatErfuellbaren: geht(s.w1) || geht(s.w2) || geht(s.w3),
            kleineGruppe: mitGrundschule && !!gruppe && gruppe <= 4
        };
        steckbriefe.set(s, b);
    }
    return b;
}

const steckbriefe = (k: Klasse, rahmen: Bewertungsrahmen): Steckbrief[] => k.mitglieder.map(m => steckbrief(m, rahmen));

/**
 * Punkte, die allein von der Besetzung dieser Klasse abhängen.
 *
 * Die Nachoptimierung führt die Besetzung selbst und reicht sie herein; sonst gelten die
 * Mitglieder der Klasse.
 */
export function bewerteKlasse(k: Klasse, rahmen: Bewertungsrahmen, besetzung = steckbriefe(k, rahmen)): number {
    const { profile } = rahmen;
    const { anwesend } = merkzettelVon(rahmen);
    const settings = k.typ === 'R' ? rahmen.settingsR : rahmen.settingsH;

    // PERF: ein Durchlauf für alle Zähler. Die Nachoptimierung ruft diese Funktion
    // eine Million Mal auf.
    let belegt = 0, durchIb = 0, bku = 0, spanisch = 0, ueberhang = 0, foerderung = 0;
    for (const b of besetzung) {
        belegt += b.plaetze;
        if (b.foerderung) { foerderung++; durchIb += b.plaetze; }
        if (b.bku) bku++;
        if (b.spanisch) spanisch++;
        ueberhang += b.geschlecht;
        anwesend[b.name]++;
        anwesend[b.grundschule]++;
    }

    const sammelklasse = istSammelklasse(k, profile, rahmen.fspSplitModeH);
    let score = platzstrafe(belegt, durchIb, k.max, sammelklasse);

    if (k.typ === 'R' && bku > MAX_BKU_PER_CLASS) {
        // Je Kind über dem Limit, wie beim einzelnen Zuteilen. Eine Pauschale je Klasse
        // machte jedes weitere Kind umsonst: 54 BKU-Kinder auf drei Klassen ergaben
        // 20/19/15 statt 18/18/18. Der kleine zweite Summand verteilt den Überhang
        // gleichmässig, wenn die Plätze insgesamt nicht reichen.
        const zuViel = bku - MAX_BKU_PER_CLASS;
        score += zuViel * (settings.strengesBkuLimit ? BKU_STRENG : BKU_LOCKER) + zuViel * (zuViel - 1) * 500;
    }

    if (k.typ === 'R' && settings.spanischAusgleichen) {
        score += (spanisch - k.targetSpan) ** 2 * 50;
    }

    if (settings.geschlechtAusgleichen) {
        score += ueberhang ** 2 * 30;
    }

    // Aufteilen aktiv: Jedes IB-Kind kostet umso mehr, je mehr schon da sind, wie beim einzelnen
    // Zuteilen. Mit demselben Betrag für jedes weitere wäre 9/5/3/3 so gut wie 5/5/5/5.
    if (k.typ === 'R' ? rahmen.fspSplitModeR : rahmen.fspSplitModeH) {
        score += foerderung * (foerderung - 1) / 2 * IB_KIND;
    }

    if (sammelklasse) {
        score += (besetzung.length - foerderung) * KEIN_IB_IN_SAMMELKLASSE;
    }

    const boni = wunschpunkte(settings);
    const rolle = profilKlassenRolle(k, profile);
    const foerderstufe = hatSammelklasse(k.typ, profile, rahmen.fspSplitModeH);
    const trennung = (b: Steckbrief, name: number) =>
        foerderstufe && (b.foerderung || besetzung.some(m => m !== b && m.name === name && m.foerderung)) ? TRENNUNG_VON_IB : TRENNUNG;

    for (const b of besetzung) {
        /** Sitzt ein ANDERES Kind dieses Namens in der Klasse? */
        const istDabei = (name: number) => name !== 0 && anwesend[name] > (name === b.name ? 1 : 0);

        if (istDabei(b.dn1)) score += trennung(b, b.dn1);
        if (istDabei(b.dn2)) score += trennung(b, b.dn2);

        const w1 = istDabei(b.w1), w2 = istDabei(b.w2), w3 = istDabei(b.w3);
        if (w1) score -= boni.w1;
        if (w2) score -= b.zweiterRuecktAuf ? boni.w1 : boni.w2;
        if (w3) score -= boni.w3;
        if (b.hatErfuellbaren && !w1 && !w2 && !w3) score += boni.leer;

        if (profile === 'j5') {
            score += profilstrafe(b.musik, rolle);
            if (b.kleineGruppe) score -= 1000 * (anwesend[b.grundschule] - 1);
        }
    }

    for (const b of besetzung) anwesend[b.name] = anwesend[b.grundschule] = 0;
    return score;
}
