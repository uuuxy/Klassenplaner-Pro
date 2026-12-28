// Die schlanke Fassung: Das ganze zod bringt 100 KB in die Einzeldatei, diese hier 26.
import * as z from 'zod/mini';
import { jahrgang } from './profile';
import type { ProjectData } from './types';

const SchoolFormSettingsSchema = z.object({
    prioritaetWuensche: z.enum(['ausgewogen', 'hoch', 'absolut']),
    strengesBkuLimit: z.boolean(),
    geschlechtAusgleichen: z.boolean(),
    spanischAusgleichen: z.boolean(),
});

const ProjectDataSchema = z.object({
    profileId: z.optional(z.string()),
    // We allow an array of 'any' for students as domainState.importProject calls repairStudentData for each item, handling imperfect data shape.
    students: z.array(z.any()),
    klassen: z.optional(z.array(
        z.object({
            name: z.string(),
            typ: z.string(),
            max: z.number(),
            targetSpan: z.number(),
        })
    )),
    numR: z.optional(z.number()),
    numH: z.optional(z.number()),
    fspSplitModeR: z.optional(z.boolean()),
    fspSplitModeH: z.optional(z.boolean()),
    fspSplitMode: z.optional(z.boolean()), // Fallback for old projects
    selectedProfile: z.optional(z.any()),
    defaultMaxGym: z.optional(z.nullable(z.number())),
    defaultMaxFoe: z.optional(z.nullable(z.number())),
    settingsR: z.optional(SchoolFormSettingsSchema),
    settingsH: z.optional(SchoolFormSettingsSchema),
    prioritaetWuensche: z.optional(z.enum(['ausgewogen', 'hoch', 'absolut'])),
    strengesBkuLimit: z.optional(z.boolean()),
    geschlechtAusgleichen: z.optional(z.boolean()),
    spanischAusgleichen: z.optional(z.boolean()),
    csvHeaders: z.optional(z.string()),
    csvSeparator: z.optional(z.string()),
    spalten: z.optional(z.record(z.string(), z.string())),
    customCapacities: z.optional(z.record(z.string(), z.number())),
    klassenNamen: z.optional(z.record(z.string(), z.string())),
    abgeschlossen: z.optional(z.boolean()),
}); // Using default behavior (strip) to silently drop unknown keys, preventing prototype pollution while remaining backward-compatible.

export function validateProjectData(data: unknown): ProjectData {
    return ProjectDataSchema.parse(data) as ProjectData;
}

/**
 * Gehört die Projektdatei zum anderen Jahrgang? Dann die Meldung dafür, sonst null.
 * Gebraucht vor der Rückfrage "Plan ersetzen?" und noch einmal beim Laden selbst.
 */
export function jahrgangsKonflikt(data: ProjectData, profilId: string | undefined): string | null {
    const dateiProfil = data.profileId || data.selectedProfile?.id || 'j7';
    if (!profilId || dateiProfil === profilId) return null;
    return `Fehler: Diese Datei gehört zum Profil '${jahrgang(dateiProfil)}'. Bitte wähle das passende Profil im Startbildschirm, um diese Datei zu laden.`;
}
