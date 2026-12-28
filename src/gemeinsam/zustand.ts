import type { DomainState } from '../lib/state/domain.svelte';
import type { Kennzahlen, Klasse, Student, Wurf } from '../lib/types';
import { cleanName } from '../lib/utils/stringUtils';
import { leeresDokument, type Dokument, type Eintrag, type Teil } from './dokument';

/**
 * Übersetzt zwischen dem Zustand des Programms und dem Dokument des Servers.
 *
 * Nicht im Dokument steht, was sich ableiten lässt: der volle Name, die aufgelösten Wünsche und
 * wer in welcher Klasse sitzt (das steht beim Kind). Zwei Angaben zu derselben Sache könnten sich
 * sonst widersprechen, wenn zwei Personen sie gleichzeitig ändern.
 */

/** Felder eines Kindes, die eins zu eins ins Dokument gehen, und was gilt, wenn sie fehlen. */
const KIND = {
    nachname: '', vorname: '', geschlecht: 'M', geschlechtGeraten: undefined, alteKlasse: '',
    rawW1: '', rawW2: '', rawW3: '', rawDn1: '', rawDn2: '',
    bku: false, spanisch: false, hasFSP: false, statusUngeklaert: undefined,
    grundschule: undefined, schulzweigempfehlung: undefined,
    schulform: 'R', zugewiesenZu: null, isLocked: false
} as const satisfies Partial<Student>;

/** Ändert sich eines davon, löst das Programm die Wünsche neu auf. */
const FUER_WUENSCHE = new Set(['nachname', 'vorname', 'schulform', 'rawW1', 'rawW2', 'rawW3', 'rawDn1', 'rawDn2']);

const PLAN = [
    'csvHeaders', 'csvSeparator', 'numR', 'numH', 'fspSplitModeR', 'fspSplitModeH', 'defaultMaxGym', 'defaultMaxFoe'
] as const;

/** Angaben, die der Plan je Klasse, Einstellung oder Spalte führt: `platz:07R1`, `settingsR:strengesBkuLimit`, `spalte:vorname`. */
const SAMMLUNGEN = {
    settingsR: 'settingsR', settingsH: 'settingsH', platz: 'customCapacities', name: 'klassenNamen', aktiverWurf: 'aktiverWurf', spalte: 'spalten'
} as const;

// ── Zustand → Dokument ────────────────────────────────────────────────────────

function ohneLeere(e: Eintrag): Eintrag {
    for (const k in e) if (e[k] == null) delete e[k];
    return e;
}

function kindEintrag(s: Student): Eintrag {
    const e: Eintrag = { rawData: { ...s.rawData } };
    for (const feld in KIND) e[feld] = s[feld as keyof typeof KIND];
    for (const [tag, an] of Object.entries(s.customTags ?? {})) e[`merkmal:${tag}`] = !!an;
    return ohneLeere(e);
}

/** Ein Wurf ändert sich nie, er wird nur durch einen neuen ersetzt. Einmal übersetzen genügt. */
const wurfEintraege = new WeakMap<Wurf, Eintrag>();

function wurfEintrag(w: Wurf): Eintrag {
    let e = wurfEintraege.get(w);
    if (!e) {
        e = {
            typ: w.typ, nr: w.nr, klassen: w.klassen, kennzahlen: { ...w.kennzahlen },
            plaetze: Object.fromEntries([...w.plaetze].map(([id, p]) => [id, [p.klasse, p.fixiert]]))
        };
        wurfEintraege.set(w, e);
    }
    return e;
}

export function liesZustand(ds: DomainState): Dokument {
    const dok = leeresDokument();
    // Vor der ersten Liste gibt es keinen Plan. Die Vorgaben des Jahrgangs kennt jedes Fenster selbst.
    if (!ds.isDataLoaded && ds.klassen.length === 0) return dok;
    for (const s of ds.rawStudentsData) dok.kind[s.id] = kindEintrag(s);
    for (const k of ds.klassen) dok.klasse[k.name] = ohneLeere({ typ: k.typ, max: k.max, targetSpan: k.targetSpan });
    for (const w of ds.wuerfe) dok.wurf[w.typ + w.nr] = wurfEintrag(w);
    const plan: Eintrag = {};
    for (const feld of PLAN) plan[feld] = ds[feld];
    for (const [vorsatz, sammlung] of Object.entries(SAMMLUNGEN)) {
        for (const [name, wert] of Object.entries(ds[sammlung])) plan[`${vorsatz}:${name}`] = wert;
    }
    // Offen ist das Übliche und steht nicht da: Ein Plan von früher wiche sonst schon beim Öffnen von sich selbst ab.
    if (ds.abgeschlossen) plan.abgeschlossen = true;
    dok.plan.plan = ohneLeere(plan);
    return dok;
}

// ── Dokument → Zustand ────────────────────────────────────────────────────────

function setzeFeld(s: Student, feld: string, wert: unknown) {
    if (feld === 'rawData') s.rawData = { ...(wert as Record<string, string>) };
    else if (feld.startsWith('merkmal:')) {
        const { [feld.slice(8)]: _, ...uebrige } = s.customTags ?? {};
        s.customTags = wert == null ? uebrige : { ...uebrige, [feld.slice(8)]: wert as boolean };
    } else if (feld in KIND) (s as Eintrag)[feld] = wert ?? KIND[feld as keyof typeof KIND];
}

function alsSchueler(id: string, e: Eintrag): Student {
    const s: Student = {
        ...KIND, id: Number(id), fullname: '', w1: '', w2: '', w3: '', dn1: '', dn2: '', customTags: {}, rawData: {}
    };
    for (const feld in e) setzeFeld(s, feld, e[feld]);
    s.fullname = vollerName(s);
    return s;
}

const vollerName = (s: Student) => cleanName(`${s.nachname} ${s.vorname}`, false);

function alsWurf(e: Eintrag): Wurf {
    const wurf: Wurf = {
        typ: e.typ as 'R' | 'H', nr: e.nr as number, klassen: e.klassen as string[], kennzahlen: e.kennzahlen as Kennzahlen,
        plaetze: new Map(Object.entries(e.plaetze as Record<string, [string | null, boolean]>)
            .map(([id, [klasse, fixiert]]) => [Number(id), { klasse, fixiert }]))
    };
    wurfEintraege.set(wurf, e);
    return wurf;
}

/** Erst der obere Zweig, darin 07R2 vor 07R10. */
const nachReihe = (a: Klasse, b: Klasse) =>
    Number(a.typ === 'H') - Number(b.typ === 'H') || a.name.localeCompare(b.name, 'de', { numeric: true });

/**
 * Bringt den Zustand auf den Stand `dok`. Geändert wird nur, was `teile` nennt: Alles andere
 * behält seine Objekte, sonst baute der Browser bei jeder fremden Änderung das ganze Board neu.
 */
export function zeigeZustand(ds: DomainState, dok: Dokument, teile: readonly Teil[]) {
    if (Object.keys(dok.kind).length === 0 && Object.keys(dok.klasse).length === 0) {
        const jahrgang = ds.selectedProfile?.id === 'j5' ? 'j5' : 'j7';
        ds.leere();
        ds.selectProfile(jahrgang);
        return;
    }

    const kinder = new Map(ds.rawStudentsData.map(s => [String(s.id), s]));
    let listeNeu = false, klassenNeu = false, wuenscheNeu = false, plaetzeNeu = false, wuerfeNeu = false;

    for (const { b, id, f, neu } of teile) {
        if (b === 'wurf') {
            wuerfeNeu = true;
        } else if (b === 'klasse') {
            klassenNeu = true;
        } else if (b === 'plan') {
            setzePlanfeld(ds, f!, neu);
        } else if (f === undefined) {
            listeNeu = true;
            if (neu == null) kinder.delete(id);
            else kinder.set(id, alsSchueler(id, neu as Eintrag));
        } else {
            const s = kinder.get(id);
            if (!s) continue;
            setzeFeld(s, f, neu);
            if (f === 'nachname' || f === 'vorname') s.fullname = vollerName(s);
            wuenscheNeu ||= FUER_WUENSCHE.has(f);
            plaetzeNeu ||= f === 'zugewiesenZu';
        }
    }

    if (klassenNeu) {
        ds.klassen = Object.entries(dok.klasse).map(([name, k]) => ({
            name, typ: k.typ as string, max: k.max as number, targetSpan: (k.targetSpan as number) ?? 0, mitglieder: []
        })).sort(nachReihe);
    }
    if (wuerfeNeu) ds.wuerfe = Object.values(dok.wurf).map(alsWurf).sort((a, b) => a.nr - b.nr);
    // Überall dieselbe Reihenfolge, damit zwei Fenster dasselbe zeigen.
    if (listeNeu) ds.rawStudentsData = [...kinder.values()].sort((a, b) => a.id - b.id);

    if (listeNeu || wuenscheNeu) ds.baueAbgeleitetes();
    else if (klassenNeu || plaetzeNeu) ds.verknuepfeKlassenMitSchuelern();
}

function setzePlanfeld(ds: DomainState, feld: string, wert: unknown) {
    const [vorsatz, name] = feld.split(/:(.*)/s);
    if (feld === 'abgeschlossen') ds.abgeschlossen = wert === true;
    else if (vorsatz in SAMMLUNGEN && name) {
        const sammlung = SAMMLUNGEN[vorsatz as keyof typeof SAMMLUNGEN];
        const { [name]: _, ...uebrige } = ds[sammlung] as Record<string, unknown>;
        (ds as unknown as Record<string, unknown>)[sammlung] = wert == null ? uebrige : { ...uebrige, [name]: wert };
    } else if ((PLAN as readonly string[]).includes(feld) && wert != null) {
        (ds as unknown as Record<string, unknown>)[feld] = wert;
    }
}
