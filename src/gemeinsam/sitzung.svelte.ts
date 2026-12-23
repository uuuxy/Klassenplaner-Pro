/** Wer an diesem Fenster sitzt, und Anfragen an den Server. */

export type PlanId = 'j5' | 'j7';

export interface Start {
    schule: string;
    /** Zum Ausprobieren: erfundene Leute statt einer Anmeldung. */
    probe: boolean;
    leute: { konto: string; name: string; rollen: string[] }[];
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
    blatt: null as 'verlauf' | 'personen' | null
});

const angaben = new URLSearchParams(location.search);
/** Im Probebetrieb sagt die Adresse, wer dieses Fenster ist: So sind zwei Fenster zwei Personen. */
export const als = angaben.get('als') ?? '';
export const gewuenschterPlan = angaben.get('plan');
export const nebeneinander = angaben.has('nebeneinander');

export function adresse(plan?: PlanId, person = als): string {
    const a = new URLSearchParams();
    if (plan) a.set('plan', plan);
    if (person) a.set('als', person);
    return `/?${a}`;
}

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
            headers: { 'X-Klassenplaner': '1', ...(als && { 'X-Als': als }) },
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
