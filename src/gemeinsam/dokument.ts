/**
 * Der Plan als Dokument, wie ihn der Server kennt: Bereich, darin Einträge (ein Kind, eine
 * Klasse), darin Felder. Gegenstück zu `server/dokument.go`; dort steht, was gültig ist und wer
 * was ändern darf.
 *
 * Ein leeres Feld fehlt im Dokument. `null` steht nur in Änderungen und heißt dort „nichts".
 */
export type Eintrag = Record<string, unknown>;
export type Bereich = 'kind' | 'klasse' | 'plan' | 'wurf';
export type Dokument = Record<Bereich, Record<string, Eintrag>>;

/** Die kleinste Änderung: ein Feld eines Eintrags. Ohne `f` ist der ganze Eintrag gemeint. */
export interface Teil {
    b: Bereich;
    id: string;
    f?: string;
    alt: unknown;
    neu: unknown;
}

export const BEREICHE: readonly Bereich[] = ['plan', 'klasse', 'kind', 'wurf'];

export function leeresDokument(): Dokument {
    return { kind: {}, klasse: {}, plan: {}, wurf: {} };
}

/** Der Server lässt leere Bereiche weg. */
export function alsDokument(roh: Partial<Dokument> | undefined): Dokument {
    return { ...leeresDokument(), ...roh };
}

/** Kopie, in der sich Felder ändern lassen. Die Werte selbst ändert niemand, sie werden ersetzt. */
export function kopie(dok: Dokument): Dokument {
    const neu = leeresDokument();
    for (const b of BEREICHE) {
        for (const id in dok[b]) neu[b][id] = { ...dok[b][id] };
    }
    return neu;
}

export function gleich(a: unknown, b: unknown): boolean {
    if (a === b || (a == null && b == null)) return true;
    if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
    const x = a as Record<string, unknown>, y = b as Record<string, unknown>;
    for (const k in x) if (!gleich(x[k], y[k])) return false;
    for (const k in y) if (!(k in x) && y[k] != null) return false;
    return true;
}

/** Was sich ändern muss, damit aus `alt` `neu` wird. */
export function unterschied(alt: Dokument, neu: Dokument): Teil[] {
    const teile: Teil[] = [];
    for (const b of BEREICHE) {
        for (const id in alt[b]) {
            if (!(id in neu[b])) teile.push({ b, id, alt: alt[b][id], neu: null });
        }
        for (const id in neu[b]) {
            const vorher = alt[b][id], nachher = neu[b][id];
            // Der Plan selbst ist kein Eintrag, der dazukommt: Seine Felder zählen einzeln.
            if (!vorher && b !== 'plan') {
                teile.push({ b, id, alt: null, neu: nachher });
                continue;
            }
            for (const f of new Set([...Object.keys(vorher ?? {}), ...Object.keys(nachher)])) {
                if (!gleich(vorher?.[f], nachher[f])) {
                    teile.push({ b, id, f, alt: vorher?.[f] ?? null, neu: nachher[f] ?? null });
                }
            }
        }
    }
    return teile;
}

/** Setzt die neuen Werte ins Dokument, ohne zu fragen, was vorher dort stand. */
export function wendeAn(dok: Dokument, teile: readonly Teil[]) {
    for (const { b, id, f, neu } of teile) {
        if (f === undefined) {
            if (neu == null) delete dok[b][id];
            else dok[b][id] = { ...(neu as Eintrag) };
        } else if (dok[b][id] || b === 'plan') {
            const eintrag = (dok[b][id] ??= {});
            if (neu == null) delete eintrag[f];
            else eintrag[f] = neu;
        }
    }
}

export function umgekehrt(teile: readonly Teil[]): Teil[] {
    return teile.map(t => ({ ...t, alt: t.neu, neu: t.alt })).reverse();
}

/**
 * Die Teile, bei denen noch gilt, wovon sie ausgingen. So nimmt Rückgängig nie etwas zurück, das
 * inzwischen jemand anders gesetzt hat. Dieselbe Regel wendet der Server mit `sanft` an.
 */
export function wasNochGilt(dok: Dokument, teile: readonly Teil[]): Teil[] {
    const stand = kopie(dok);
    return teile.filter(t => {
        const eintrag = stand[t.b][t.id];
        const gilt = t.f === undefined
            ? gleich(eintrag, t.alt)
            : (!!eintrag || t.b === 'plan') && gleich(eintrag?.[t.f], t.alt);
        if (gilt) wendeAn(stand, [t]);
        return gilt;
    });
}
