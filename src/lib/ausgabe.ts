import { ladeHerunter } from './dateien';
import { erkenneSpalten, liesWieInDerDatei, type Spaltennamen } from './parser/csvParser';
import { domainState } from './state/index';
import type { Student } from './types';
import { baueMappe, zellname, type Tabellenblatt } from './utils/excelUtils';
import { nachName, nachSchluessel } from './utils/reihenfolge';
import { cleanName, sanitizeCSVField } from './utils/stringUtils';

/**
 * Die Klassenlisten für Excel und die Liste für LUSD und LANIS.
 *
 * Beide zeigen die Spalten der eingelesenen Liste. Deren Zeilen kennen aber nur den Stand der Datei: Was danach im
 * Programm berichtigt wurde, fehlte früher in jeder Ausgabe, und ein von Hand hinzugefügtes Kind stand dort als leere
 * Zeile mit einer Klasse. Deshalb schreibt `zeilenVonHeute` beides nach.
 */

export const NEUE_KLASSE = 'Klasse_neu';

type Lies = (s: Student) => string | boolean;

const WUENSCHE = [['w1', 'rawW1'], ['w2', 'rawW2'], ['w3', 'rawW3'], ['dn1', 'rawDn1'], ['dn2', 'rawDn2']] as const;
const TEXTE = ['alteKlasse', 'grundschule', 'schulzweigempfehlung'] as const;

/** Was die Liste ankreuzt oder abkürzt. */
const angaben = (tags: string[]): Record<string, Lies> => ({
    // Ein geratenes Geschlecht hat niemand eingetragen, also steht es auch nicht in der Liste.
    geschlecht: s => (s.geschlechtGeraten ? '' : s.geschlecht),
    schulform: s => s.schulform,
    gym: s => s.schulform === 'R',
    bku: s => s.bku,
    spanisch: s => s.spanisch,
    fsp: s => s.hasFSP,
    ...Object.fromEntries(tags.map((t): [string, Lies] => [
        `merkmal:${t}`, t === 'BKU' ? s => s.bku : t === 'Spanisch' ? s => s.spanisch : s => !!s.customTags?.[t]
    ]))
});

/** Führt das Programm nur für die Realschule. Was die Liste bei anderen Kindern dazu sagt, bleibt stehen. */
const NUR_OBEN = ['bku', 'spanisch', 'merkmal:BKU', 'merkmal:Spanisch'];

/** Ein Kreuz, wie es für jedes Kind gelten kann. „IB Sprache“ wäre keins: Das sagt etwas über ein bestimmtes Kind. */
const KREUZ = /^(x|ja?|1|true|wahr|y(es)?|ib|nein|n|no|0|false|falsch|-|)$/i;

/** Die Spalten der Liste in ihrer Reihenfolge. */
export function spaltenDerListe(): string[] {
    const spalten = new Set(domainState.rawStudentsData.flatMap(s => Object.keys(s.rawData ?? {})));
    // Aus einer früheren Ausgabe eingelesen, stünde sie sonst zweimal zur Wahl.
    spalten.delete(NEUE_KLASSE);
    return spalten.size > 0 ? [...spalten] : ['Nachname', 'Vorname'];
}

/**
 * Welche Spalte welche Angabe trägt. Pläne aus Fassungen vor 1.2.5 haben sich das nicht gemerkt. Dort hilft die
 * Überschrift und bei den Namen der Inhalt: In ihrer Spalte steht, wie die meisten Kinder heißen.
 */
function spaltennamen(kopf: string[], tags: string[]): Spaltennamen {
    if (Object.keys(domainState.spalten).length > 0) return domainState.spalten;
    const { tags: merkmale, geraten, ...felder } = erkenneSpalten(kopf, tags);
    const erkannt = Object.fromEntries([
        ...Object.entries(felder).filter(([feld]) => !geraten.includes(feld)),
        ...Object.entries(merkmale).map(([t, i]): [string, number] => [`merkmal:${t}`, i])
    ].filter(([, i]) => i >= 0).map(([feld, i]) => [feld, kopf[i]]));

    const kinder = domainState.rawStudentsData;
    const beiDenMeisten = (passt: (s: Student, zelle: string) => boolean) =>
        kopf.find(k => kinder.filter(s => passt(s, cleanName(s.rawData?.[k] ?? '', false))).length > kinder.length / 2);
    for (const feld of ['nachname', 'vorname'] as const) {
        const spalte = beiDenMeisten((s, zelle) => zelle === s[feld]) ?? beiDenMeisten((s, zelle) => zelle === `${s.nachname}, ${s.vorname}`);
        if (spalte) erkannt[feld] = spalte;
    }
    return erkannt;
}

/**
 * Je Kind seine Zeile der Liste, auf dem Stand des Plans.
 *
 * Verglichen wird mit dem, was in der Datei stand. Stimmt es noch, bleibt die Zelle Zeichen für Zeichen, wie sie war.
 * Sonst gilt das Kind, in der Schreibweise der Liste.
 */
export function zeilenVonHeute(): Map<number, Record<string, string>> {
    const kinder = domainState.rawStudentsData;
    const tags = domainState.selectedProfile?.tags ?? [];
    const kopf = spaltenDerListe();
    const spalten = spaltennamen(kopf, tags);
    const inDerDatei = liesWieInDerDatei(kinder, kopf, spalten, tags);
    const ausgewaehlt = Object.entries(angaben(tags)).filter(([feld]) => spalten[feld]);

    /** „w“ oder „weiblich“, „x“ oder „ja“: Es gilt, was die Liste am häufigsten schreibt. */
    function schreibweise(spalte: string, lies: Lies, wert: string | boolean): string {
        const anzahl = new Map<string, number>();
        for (const s of kinder) {
            const alt = inDerDatei.get(s.id), zelle = s.rawData?.[spalte] ?? '';
            if (alt && lies(alt) === wert && (typeof wert === 'string' || KREUZ.test(zelle))) anzahl.set(zelle, (anzahl.get(zelle) ?? 0) + 1);
        }
        const ueblich = [...anzahl].sort((a, b) => b[1] - a[1])[0]?.[0];
        if (ueblich !== undefined) return ueblich;
        if (typeof wert === 'boolean') return wert ? 'x' : '';
        return wert === 'schwebend' ? '' : domainState.zweige[wert as 'R' | 'H'] ?? wert;
    }

    return new Map(kinder.map(s => {
        const zeile = { ...s.rawData }, alt = inDerDatei.get(s.id);

        const { nachname, vorname } = spalten;
        if (nachname && nachname === vorname) {
            if (alt?.nachname !== s.nachname || alt?.vorname !== s.vorname) zeile[nachname] = `${s.nachname}, ${s.vorname}`;
        } else {
            if (nachname && alt?.nachname !== s.nachname) zeile[nachname] = s.nachname;
            if (vorname && alt?.vorname !== s.vorname) zeile[vorname] = s.vorname;
        }

        for (const feld of TEXTE) {
            if (spalten[feld] && (alt?.[feld] ?? '') !== (s[feld] ?? '')) zeile[spalten[feld]] = s[feld] ?? '';
        }
        for (const [feld, lies] of ausgewaehlt) {
            if (alt && s.schulform === 'H' && NUR_OBEN.includes(feld)) continue;
            if (!alt || lies(alt) !== lies(s)) zeile[spalten[feld]] = schreibweise(spalten[feld], lies, lies(s));
        }
        for (const [feld, getippt] of WUENSCHE) {
            const name = spalten[`${feld}Name`], vor = spalten[`${feld}Vorname`], text = s[getippt] ?? '';
            if (!name || cleanName(alt?.[getippt] ?? '') === cleanName(text)) continue;
            // Zwei Spalten füllt nur, wer das Kind kennt. Ein freier Name lässt sich nicht sicher teilen.
            const wer = vor && vor !== name ? domainState.studentByLowerName.get((s[feld] ?? '').toLowerCase()) : undefined;
            zeile[name] = wer?.nachname ?? text;
            if (vor && vor !== name) zeile[vor] = wer?.vorname ?? '';
        }
        return [s.id, zeile];
    }));
}

/** Liest für die gewählten Spalten, was in eine Zelle gehört. */
function zellen(): (s: Student, spalte: string) => string {
    const zeilen = zeilenVonHeute();
    return (s, spalte) => spalte === NEUE_KLASSE
        ? (s.zugewiesenZu ? domainState.anzeigeName(s.zugewiesenZu) : '')
        : zeilen.get(s.id)?.[spalte] ?? '';
}

export function listeAlsCsv(spalten: string[]): string {
    const zelle = zellen();
    return [spalten, ...[...domainState.rawStudentsData].sort(nachName).map(s => spalten.map(sp => zelle(s, sp)))]
        .map(zeile => zeile.map(z => sanitizeCSVField(z, ';')).join(';') + '\n').join('');
}

/** Pastelltöne: Wer aus derselben Grundschule kommt, ist gleich hinterlegt. */
const FARBEN = ['FFB3BA', 'FFDFBA', 'FFFFBA', 'BAFFC9', 'BAE1FF', 'E8BAFF', 'FFBAE1', 'E2F0CB', 'FFB7B2', 'FFDAC1'];

/** Je Zweig ein Blatt, darauf alle Klassen nebeneinander. */
export function klassenlisten(spalten: string[]): Tabellenblatt[] {
    const zelle = zellen();
    const breite = spalten.length + 1; // samt der leeren Spalte bis zur nächsten Klasse
    const farbe = new Map<string, string>();

    return (['R', 'H'] as const).map(typ => {
        const name = domainState.zweige[typ];
        const klassen = domainState.klassen.filter(k => k.typ === typ).sort(nachSchluessel);
        if (klassen.length === 0) return { name, rows: [['Keine Klassen vorhanden']] };

        const styles: NonNullable<Tabellenblatt['styles']> = [];
        const gestalte = (zeile: number, spalte: number, style: object) => styles.push({ cell: zellname(zeile, spalte), style });

        // Neben dem Klassennamen bleibt frei: Neben einer Zelle mit leerem Text schnitte Excel einen langen ab.
        const titel: string[] = [];
        klassen.forEach((k, i) => {
            titel[i * breite] = domainState.anzeigeName(k.name);
            gestalte(0, i * breite, { font: { bold: true, sz: 14 } });
        });
        const kopf = klassen.flatMap(() => [...spalten, '']);
        kopf.forEach((_, i) => gestalte(1, i, { font: { bold: true } }));

        const kinder = klassen.map(k => [...k.mitglieder].sort(nachName));
        const zeilen = Array.from({ length: Math.max(...kinder.map(l => l.length)) }, (_, r) => kinder.flatMap((liste, i) => {
            const s = liste[r];
            if (!s) return Array<string>(breite).fill('');
            if (s.grundschule) {
                if (!farbe.has(s.grundschule)) farbe.set(s.grundschule, FARBEN[farbe.size % FARBEN.length]);
                spalten.forEach((_, c) => gestalte(r + 2, i * breite + c, { fill: { fgColor: { rgb: farbe.get(s.grundschule!) } } }));
            }
            return [...spalten.map(sp => zelle(s, sp)), ''];
        }));
        return { name, rows: [titel, kopf, ...zeilen], styles, spaltenJeKlasse: breite };
    });
}

export function speichereListe(spalten: string[]) {
    ladeHerunter('\ufeff' + listeAlsCsv(spalten), 'Klassenliste_Export.csv', 'text/csv;charset=utf-8;');
}

export function speichereKlassenlisten(spalten: string[]) {
    ladeHerunter(
        baueMappe(klassenlisten(spalten)),
        `klassenlisten_druckversion_${domainState.selectedProfile?.id === 'j5' ? '05' : '07'}.xlsx`,
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
}
