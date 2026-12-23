import type { Student, Klasse } from '../types';
import { platzbedarf } from './klassen';

export interface GeruestEingaben {
    /** 'j5' oder 'j7' – bestimmt Klassennamen und Kapazitätsvorgaben. */
    profileId: string | undefined;
    /** Gewünschte Anzahl Klassen je Zweig. */
    numR: number;
    numH: number;
    schueler: Student[];
    /** Von Hand gesetzte Kapazitäten, Schlüssel ist der Klassenname. */
    customCapacities: Record<string, number>;
    defaultMaxGym?: number | null;
    defaultMaxFoe?: number | null;
}

/**
 * Baut das leere Klassengerüst eines Zweigs: Namen, Kapazitäten und Spanisch-Sollwert.
 *
 * Diese Berechnung stand zweimal im Projekt – einmal in rebuildKlassenFromData und
 * einmal in shuffleAndDistribute – und war bereits auseinandergelaufen: Nur die
 * Verteiler-Fassung prüfte, ob defaultMaxGym überhaupt gesetzt ist. Übernommen ist
 * die geprüfte Variante, denn ohne sie könnte eine Klasse mit Kapazität 0 entstehen.
 *
 * Zur Kapazität: Die automatische Obergrenze bekommt bewusst einen Platz Puffer.
 * Geht die Division exakt auf, ist die Summe aller Kapazitäten genau die effektive
 * Last – und weil FSP-Schüler zwei Plätze belegen und im Bündelungsmodus in derselben
 * Klasse landen, ist so eine Punktlandung meist nicht packbar. Ohne Puffer kassierten
 * einzelne Klassen zwangsläufig die Überlaufstrafe. Die Grössenbalance leidet nicht:
 * dafür sorgt der Varianzterm der Bewertung, nicht die Obergrenze.
 */
export function baueKlassenGeruest(eingaben: GeruestEingaben, typ: 'R' | 'H'): Klasse[] {
    const { profileId, schueler, customCapacities, defaultMaxGym, defaultMaxFoe } = eingaben;
    const isJ5 = profileId === 'j5';

    // Sichere Divisoren: eine 0 kann aus beschädigtem localStorage kommen.
    const anzahl = Math.max(1, typ === 'R' ? eingaben.numR : eingaben.numH);

    // Effektive Last statt Kopfzahl – und 'schwebend' (Zweig ungeklärt) zählt weder
    // zu R noch zu H und darf die Rechnung nicht aufblähen.
    const effektiveLast = schueler.reduce(
        (summe, s) => (s.schulform === typ ? summe + platzbedarf(s) : summe),
        0
    );
    const autoMax = Math.ceil(effektiveLast / anzahl) + 1;

    const spanischGesamt = isJ5 ? 0 : schueler.filter(s => s.spanisch && s.schulform === 'R').length;
    const idealSpanisch = isJ5 ? 0 : Math.ceil(spanischGesamt / Math.max(1, eingaben.numR)) || 0;

    const vorgabe = typ === 'R' ? defaultMaxGym : defaultMaxFoe;
    const klassen: Klasse[] = [];
    for (let i = 1; i <= anzahl; i++) {
        const name = typ === 'R' ? (isJ5 ? `05G${i}` : `07R${i}`) : (isJ5 ? `05F${i}` : `07H${i}`);
        const max = customCapacities[name] ?? (isJ5 && vorgabe ? vorgabe : autoMax || 99);
        klassen.push({ name, typ, max, mitglieder: [], targetSpan: typ === 'R' ? idealSpanisch : 0 });
    }
    return klassen;
}
