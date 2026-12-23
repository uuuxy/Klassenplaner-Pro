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
    rollen: string[];
    plaene: { id: PlanId; einteilen: boolean }[];
    vergibtRollen: boolean;
}

export const PLANNAME: Record<PlanId, string> = { j5: 'Jahrgang 5', j7: 'Jahrgang 7' };

export const sitzung = $state({
    start: null as Start | null,
    ich: null as Ich | null,
    /** Was neben dem Plan offen ist. */
    blatt: null as 'verlauf' | null
});

const angaben = new URLSearchParams(location.search);
export const gewuenschterPlan = angaben.get('plan');
export const zurVerwaltung = angaben.has('verwaltung');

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

export async function meldeAb() {
    await frage('/api/abmelden', {}).catch(() => {});
    // Neu laden statt umschalten: Danach steht kein Name mehr im Speicher dieses Rechners.
    location.assign('/');
}
