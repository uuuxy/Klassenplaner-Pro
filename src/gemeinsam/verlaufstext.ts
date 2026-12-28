import type { Teil } from './dokument';
import { mehrzahl } from '../lib/utils/stringUtils';

export interface Person {
    p: number;
    name: string;
    kuerzel: string;
}

/** Eine Zeile aus dem Verlauf, wie sie der Server schickt (`server/verlauf.go`). */
export interface Verlaufszeile {
    nr: number;
    zeit: string;
    art?: string;
    zweig?: string;
    /** Bei mehr als zwölf Kindern nur zum Zählen: `alt` und `neu` sagen dann, ob es den Eintrag gab. */
    teile?: Teil[];
    namen?: Record<string, string>;
    kinder?: number;
    davor?: boolean;
    /** Der Plan von davor liegt noch da, also der vom Ende des letzten Arbeitstags. */
    ersteAmTag?: boolean;
    person: Person;
    anzahl: number;
}

/** Was die Texte vom geöffneten Plan wissen müssen. */
export interface Benennung {
    klasse: (schluessel: string) => string;
    zweig: Record<string, string>;
}

/** Was jemand getan hat, hinter „hat …“. */
const GETAN: Record<string, string> = {
    wuerfeln: 'neu gewürfelt',
    wurf: 'einen früheren Wurf zurückgeholt',
    liste: 'die Schülerliste aktualisiert',
    'neue-liste': 'eine neue Schülerliste geladen',
    projekt: 'eine Projektdatei geladen',
    davor: 'den früheren Plan zurückgeholt',
    loeschen: 'den Plan für alle gelöscht',
    abschliessen: 'den Plan abgeschlossen',
    oeffnen: 'den Plan wieder geöffnet',
    zurueck: 'einen eigenen Schritt zurückgenommen',
    vor: 'einen eigenen Schritt wiederhergestellt'
};

export function getan(art: string | undefined, zweig: string | undefined, b: Benennung): string {
    const was = GETAN[art ?? ''];
    if (!was) return '';
    return zweig && b.zweig[zweig] ? `${was} (${b.zweig[zweig]})` : was;
}

const KINDFELD: Record<string, string> = {
    nachname: 'Nachname', vorname: 'Vorname', geschlecht: 'Geschlecht', alteKlasse: 'Bisherige Klasse',
    rawW1: 'Wunsch 1', rawW2: 'Wunsch 2', rawW3: 'Wunsch 3', rawDn1: 'Trennung 1', rawDn2: 'Trennung 2',
    bku: 'BKU', spanisch: 'Spanisch', hasFSP: 'Förderschwerpunkt', grundschule: 'Grundschule',
    schulzweigempfehlung: 'Empfehlung', schulform: 'Zweig'
};

const EINSTELLUNG: Record<string, string> = {
    prioritaetWuensche: 'Gewicht der Wünsche', strengesBkuLimit: 'Strenges BKU-Limit',
    geschlechtAusgleichen: 'Geschlechter mischen', spanischAusgleichen: 'Spanisch ausgleichen'
};

function wert(x: unknown): string {
    if (x === true) return 'ja';
    return x == null || x === '' || x === false ? 'nein' : String(x);
}

function kindzeile(name: string, teile: Teil[], b: Benennung): string {
    const ganz = teile.find(t => !t.f);
    if (ganz) return ganz.alt == null ? `${name} kam dazu` : `${name} wurde entfernt`;
    const ort = (x: unknown) => (x ? b.klasse(String(x)) : 'unverteilt');
    const platz = teile.find(t => t.f === 'zugewiesenZu');
    const was: string[] = [];
    if (platz) was.push(`${ort(platz.alt)} → ${ort(platz.neu)}`);
    for (const { f, alt, neu } of teile) {
        if (f === 'isLocked') {
            // Verschieben fixiert von selbst, das braucht keinen eigenen Satz.
            if (!platz) was.push(neu ? 'fixiert' : 'Fixierung gelöst');
        } else if (f === 'schulform') {
            was.push(`${b.zweig[String(alt)] ?? 'Zweig offen'} → ${b.zweig[String(neu)] ?? 'Zweig offen'}`);
        } else if (f?.startsWith('merkmal:')) {
            was.push(`${f.slice(8)}: ${wert(neu)}`);
        } else if (f && KINDFELD[f]) {
            was.push(typeof (neu ?? alt) === 'boolean' ? `${KINDFELD[f]}: ${wert(neu)}` : `${KINDFELD[f]}: ${alt || '–'} → ${neu || '–'}`);
        }
    }
    return `${name}: ${was.join(', ') || 'weitere Angaben geändert'}`;
}

function planzeile({ f = '', neu }: Teil, b: Benennung): string {
    const [vorsatz, name = ''] = f.split(/:(.*)/s);
    const zweig = b.zweig[/(R|Gym)$/.test(vorsatz) ? 'R' : 'H'];
    switch (vorsatz) {
        case 'numR': case 'numH': return `Klassen in ${zweig}: ${neu}`;
        case 'defaultMaxGym': case 'defaultMaxFoe': return `Plätze je Klasse in ${zweig}: ${neu}`;
        case 'fspSplitModeR': case 'fspSplitModeH': return `IB-Kinder in ${zweig} aufteilen: ${wert(neu)}`;
        case 'settingsR': case 'settingsH': return EINSTELLUNG[name] ? `${EINSTELLUNG[name]} in ${zweig}: ${wert(neu)}` : '';
        case 'name': return neu ? `${name} heißt jetzt ${neu}` : `${name} heißt wieder ${name}`;
        case 'platz': return neu ? `${b.klasse(name)}: ${mehrzahl(Number(neu), 'Platz', 'Plätze')}` : `${b.klasse(name)}: übliche Größe`;
        default: return '';
    }
}

/** Was eine Zeile im Einzelnen geändert hat, bei vielen Kindern zusammengezählt. */
export function einzelheiten(z: Verlaufszeile, b: Benennung): string[] {
    if (z.kinder) return [mehrzahl(z.kinder, 'Kind', 'Kinder')];
    const jeKind = new Map<string, Teil[]>();
    const zeilen: string[] = [];
    for (const t of z.teile ?? []) {
        if (t.b === 'kind') jeKind.set(t.id, [...(jeKind.get(t.id) ?? []), t]);
        else if (t.b === 'plan') zeilen.push(planzeile(t, b));
    }
    if (z.namen) {
        for (const [id, teile] of jeKind) zeilen.push(kindzeile(z.namen[id] ?? 'Ein Kind', teile, b));
    } else {
        const zaehle = (passt: (t: Teil[]) => boolean) => [...jeKind.values()].filter(passt).length;
        const dazu = zaehle(t => t.some(x => !x.f && !x.alt));
        const weg = zaehle(t => t.some(x => !x.f && !x.neu));
        const umgesetzt = zaehle(t => t.some(x => x.f === 'zugewiesenZu'));
        const sonst = jeKind.size - dazu - weg - umgesetzt;
        if (dazu) zeilen.push(mehrzahl(dazu, 'Kind kam dazu', 'Kinder kamen dazu'));
        if (weg) zeilen.push(mehrzahl(weg, 'Kind wurde entfernt', 'Kinder wurden entfernt'));
        if (umgesetzt) zeilen.push(mehrzahl(umgesetzt, 'Kind sitzt', 'Kinder sitzen') + ' jetzt woanders');
        if (sonst) zeilen.push(mehrzahl(sonst, 'Kind', 'Kinder') + ' geändert');
    }
    return zeilen.filter(Boolean);
}
