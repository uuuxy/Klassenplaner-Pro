import { jahrgang } from '../lib/profile';

/** Wer an diesem Fenster sitzt, und Anfragen an den Server. */

export type PlanId = 'j5' | 'j7';

export interface Start {
    schule: string;
    /** Zum Ausprobieren: Die Schulkonten sind nachgestellt, siehe `server/probe.go`. */
    probe: boolean;
}

export interface Ich {
    konto: string;
    name: string;
    plaene: { id: PlanId; einteilen: boolean }[];
    vergibtRollen: boolean;
}

export const PLANNAME: Record<PlanId, string> = { j5: jahrgang('j5'), j7: jahrgang('j7') };

export const sitzung = $state({
    start: null as Start | null,
    ich: null as Ich | null,
    /** Was neben dem Plan offen ist. */
    blatt: null as 'verlauf' | null,
    /** Abgemeldet, die Seite lädt gleich neu. Was jetzt noch kommt, geht niemanden mehr an. */
    geht: false
});

const angaben = new URLSearchParams(location.search);
export const gewuenschterPlan = angaben.get('plan');
export const zuDenRollen = angaben.has('rollen');
/** Hier hat sich gerade jemand abgemeldet. Beim nächsten Laden soll das nicht noch einmal dastehen. */
export const abgemeldet = angaben.has('abgemeldet');
if (abgemeldet) history.replaceState(null, '', '/');

export class Absage extends Error {
    constructor(readonly code: number, meldung: string) {
        super(meldung);
    }
}

export async function frage<T>(pfad: string, inhalt?: object): Promise<T> {
    let antwort: Response;
    try {
        antwort = await fetch(pfad, {
            method: inhalt ? 'POST' : 'GET',
            headers: { 'X-Klassenplaner': '1' },
            body: inhalt && JSON.stringify(inhalt)
        });
    } catch {
        throw new Absage(0, 'Der Server ist gerade nicht zu erreichen.');
    }
    const daten = await antwort.json().catch(() => null);
    if (!antwort.ok) throw new Absage(antwort.status, daten?.fehler ?? 'Der Server antwortet gerade nicht richtig. Bitte noch einmal versuchen.');
    return daten;
}

/** Scheitert das, ist man noch angemeldet. Wer hier ruft, muss das sagen: Am Schulrechner sitzt gleich jemand anders. */
export async function meldeAb() {
    await frage('/api/abmelden', {});
    sitzung.geht = true;
    // Neu laden statt umschalten: Danach steht kein Name mehr im Speicher dieses Rechners.
    location.assign('/?abgemeldet');
}
