import type { Student, Klasse } from '../types';
import { bewerteKlasse, bewerteVerbund, verbundwerte, type Bewertungsrahmen } from './bewertung';
import { getEffectiveSize, istSammelklasse, musikprofil, platzbedarf, profilKlassenRolle } from './klassen';
import { beurteileWunsch, bliebOhneWunsch, sindGetrennt } from './wunschstand';

/** Was geschähe, wenn das gefragte Kind in diese Klasse wechselte? */
export interface Vorschlag {
    klasse: string;
    /** Wer dafür herüberkommt. Null, wenn in der Klasse Platz ist oder niemand frei. */
    partner: { id: number; name: string } | null;
    /** Änderung der Zahl erfüllter Wünsche, über alle Kinder gerechnet. */
    wuensche: number;
    /** Änderung der Zahl der Kinder, die ohne jedes Wunschkind dasitzen. */
    ohneWunsch: number;
    /** Paare, die trotz Trennung zusammenkämen. */
    konflikte: string[];
    /** Kein Platz, und niemand in der Klasse ist zum Tauschen frei. */
    ueberfuellt: boolean;
    /** Die Klasse ist einem anderen Musikprofil vorbehalten, oder das Kind verliesse sein eigenes. */
    fremdesProfil: boolean;
}

/**
 * Bewertet für ein Kind jede andere Klasse seines Zweigs, die aussichtsreichste zuerst.
 *
 * Ist dort kein Platz mehr, wird der beste Tausch gesucht. Nach dem Würfeln sind fast alle
 * Klassen voll; die Auskunft "voll" allein lässt genau dann im Stich, wenn man sie braucht.
 *
 * Es gelten dieselben Regeln wie beim Verteilen. Die Kinder in `klassen` und in
 * `rahmen.nameMap` müssen dieselben Objekte sein, und zwar Kopien: Für die Auswertung
 * werden sie vorübergehend umgesetzt.
 */
export function schlageVor(id: number, klassen: Klasse[], rahmen: Bewertungsrahmen): Vorschlag[] {
    const kind = [...rahmen.nameMap.values()].flat().find(s => s.id === id);
    if (!kind) return [];
    const quelle = klassen.find(k => k.mitglieder.includes(kind)) ?? null;
    const werte = klassen.map(k => verbundwerte(k, rahmen));

    const punkte = (geaendert: Klasse[]) => bewerteVerbund(
        klassen.map((k, i) => {
            const neu = geaendert.find(g => g.name === k.name);
            return neu ? verbundwerte(neu, rahmen) : werte[i];
        }), rahmen
    ) + geaendert.reduce((summe, k) => summe + bewerteKlasse(k, rahmen), 0);

    /** Die beiden Klassen, wie sie nach dem Wechsel besetzt wären. */
    const nachWechsel = (ziel: Klasse, partner: Student | null): Klasse[] => [
        { ...ziel, mitglieder: [...ziel.mitglieder.filter(m => m !== partner), kind] },
        ...(quelle ? [{ ...quelle, mitglieder: [...quelle.mitglieder.filter(m => m !== kind), ...(partner ? [partner] : [])] }] : [])
    ];

    /** Für ein IB-Kind ist in der Sammelklasse immer Platz. */
    const immerPlatz = (k: Klasse, s: Student) => s.hasFSP && istSammelklasse(k, rahmen.profile, rahmen.fspSplitModeH);

    /** Kein Platz zu viel – oder wenigstens nicht mehr als vorher. */
    const passt = (k: Klasse, raus: Student, rein: Student) => immerPlatz(k, rein)
        || platzbedarf(rein) <= platzbedarf(raus) || getEffectiveSize(k) - platzbedarf(raus) + platzbedarf(rein) <= k.max;

    const zaehle = (kinder: Student[]) => {
        let erfuellt = 0, ohne = 0;
        for (const s of kinder) {
            const staende = [s.w1, s.w2, s.w3].map(w => beurteileWunsch(s, w, rahmen.nameMap, rahmen.profile));
            erfuellt += staende.filter(stand => stand === 'erfuellt').length;
            // Wer noch in keiner Klasse sitzt, zählt auch in der Kopfzeile nicht mit.
            if (s.zugewiesenZu && bliebOhneWunsch(staende)) ohne++;
        }
        return { erfuellt, ohne };
    };

    const bewertet = klassen.filter(k => k !== quelle).map(ziel => {
        const hatPlatz = immerPlatz(ziel, kind) || getEffectiveSize(ziel) + platzbedarf(kind) <= ziel.max;
        const tauschbar = hatPlatz || !quelle ? [] : ziel.mitglieder.filter(p =>
            !p.isLocked && passt(ziel, p, kind) && passt(quelle, kind, p)
        );
        let partner: Student | null = null;
        let beste = Infinity;
        for (const kandidat of tauschbar.length > 0 ? tauschbar : [null]) {
            const p = punkte(nachWechsel(ziel, kandidat));
            if (p < beste) { beste = p; partner = kandidat; }
        }

        const [neuesZiel, neueQuelle] = nachWechsel(ziel, partner);
        const betroffen = [...neuesZiel.mitglieder, ...(neueQuelle?.mitglieder ?? [])];
        const vorher = zaehle(betroffen);
        const bisher = kind.zugewiesenZu;
        kind.zugewiesenZu = ziel.name;
        if (partner) partner.zugewiesenZu = bisher;
        const nachher = zaehle(betroffen);
        kind.zugewiesenZu = bisher;
        if (partner) partner.zugewiesenZu = ziel.name;

        const konflikte = [
            ...neuesZiel.mitglieder.filter(m => m !== kind && sindGetrennt(m, kind)).map(m => `${kind.vorname} und ${m.vorname} ${m.nachname}`),
            ...(partner ? neueQuelle.mitglieder.filter(m => m !== partner && sindGetrennt(m, partner!)).map(m => `${partner!.vorname} und ${m.vorname} ${m.nachname}`) : [])
        ];
        const rolle = profilKlassenRolle(ziel, rahmen.profile);
        const vorschlag: Vorschlag = {
            klasse: ziel.name,
            partner: partner && { id: partner.id, name: `${partner.vorname} ${partner.nachname}` },
            wuensche: nachher.erfuellt - vorher.erfuellt,
            ohneWunsch: nachher.ohne - vorher.ohne,
            konflikte,
            ueberfuellt: !hatPlatz && !partner,
            fremdesProfil: rolle !== musikprofil(kind, rahmen.profile)
        };
        // Gegenüber dem heutigen Stand derselben zwei Klassen, sonst wären die Zahlen
        // verschiedener Ziele nicht vergleichbar.
        return { vorschlag, gewinn: beste - punkte(quelle ? [ziel, quelle] : [ziel]) };
    });

    return bewertet.sort((a, b) => a.gewinn - b.gewinn).map(b => b.vorschlag);
}
