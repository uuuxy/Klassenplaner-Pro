<script lang="ts">
    import { domainState } from '../state/index';
    import type { ProjectData, Student } from '../types';
    import { liesProjektdatei, liesSchuelerliste } from '../dateien';
    import { analysiereDatei, decodeCSVBuffer, type SpaltenZuordnung } from '../parser/csvParser';
    import { zaehleAuf } from '../utils/stringUtils';
    import ConfirmModal from './ConfirmModal.svelte';
    import Dialog from './Dialog.svelte';
    import ImportAssistent from './ImportAssistent.svelte';

    /**
     * Schülerliste laden und Plan aus Datei öffnen, vom Startbildschirm und aus dem Menü. Ist schon ein Plan offen,
     * fragt es vorher, was aus ihm werden soll.
     */

    let listenfeld: HTMLInputElement;
    let planfeld: HTMLInputElement;
    export function waehleListe() { listenfeld.click(); }
    export function waehlePlan() { planfeld.click(); }

    /** Eingelesen, aber noch nicht übernommen. */
    let datei = $state.raw<ArrayBuffer | null>(null);
    let fragtNach = $state(false);
    /** Aktualisieren statt neu anfangen. */
    let aktualisiert = false;
    /** Welche Spalte wofür gehalten wird. Solange es dasteht, lässt sich das im Fenster berichtigen. */
    let analyse = $state.raw<ReturnType<typeof analysiereDatei> | null>(null);
    /** Kinder, die beim Aktualisieren aus dem Plan fielen; solange die Zuordnung wartet, fragt das Programm nach. */
    let fehlende = $state.raw<Student[]>([]);
    let wartendeZuordnung = $state.raw<SpaltenZuordnung | null>(null);
    /** Geprüft und bereit, aber noch nicht geladen: Es würde den offenen Plan ersetzen. */
    let wartenderPlan = $state.raw<ProjectData | null>(null);

    /** Wer es gleich mit abbekommt, wenn sich der ganze Plan ändert. */
    let mitarbeitende = $derived(domainState.anschluss?.werNochDa ?? '');

    function gewaehlte(e: Event & { currentTarget: HTMLInputElement }): File | undefined {
        const gewaehlt = e.currentTarget.files?.[0];
        e.currentTarget.value = ''; // sonst löst dieselbe Datei beim zweiten Mal nichts aus
        return gewaehlt;
    }

    async function nimmListe(e: Event & { currentTarget: HTMLInputElement }) {
        const gewaehlt = gewaehlte(e);
        const inhalt = gewaehlt && await liesSchuelerliste(gewaehlt);
        if (!inhalt) return;
        datei = inhalt;
        if (domainState.isDataLoaded) fragtNach = true;
        else zeigeSpalten(false);
    }

    async function nimmPlan(e: Event & { currentTarget: HTMLInputElement }) {
        const gewaehlt = gewaehlte(e);
        const plan = gewaehlt && await liesProjektdatei(gewaehlt, domainState.selectedProfile?.id);
        if (!plan) return;
        if (domainState.isDataLoaded) wartenderPlan = plan;
        else domainState.importProject(plan);
    }

    function zeigeSpalten(nurAktualisieren: boolean) {
        fragtNach = false;
        aktualisiert = nurAktualisieren;
        if (datei) analyse = analysiereDatei(decodeCSVBuffer(datei), domainState.selectedProfile?.tags ?? []);
    }

    function uebernimm(zuordnung: SpaltenZuordnung) {
        analyse = null;
        if (datei && aktualisiert) {
            fehlende = domainState.fehlenAufListe(datei, zuordnung);
            if (fehlende.length > 0) {
                wartendeZuordnung = zuordnung;
                return;
            }
        }
        schliesseAb(zuordnung);
    }

    function schliesseAb(zuordnung: SpaltenZuordnung) {
        wartendeZuordnung = null;
        if (!datei) return;
        if (aktualisiert) domainState.smartSyncCSVFromBuffer(datei, zuordnung);
        else domainState.importCSVFromBuffer(datei, zuordnung);
        datei = null;
    }

    function brichAb() {
        fragtNach = false;
        analyse = null;
        wartendeZuordnung = null;
        datei = null;
    }
</script>

<input type="file" accept=".csv,.xlsx,.xls" class="hidden" bind:this={listenfeld} onchange={nimmListe}>
<input type="file" accept=".json" class="hidden" bind:this={planfeld} onchange={nimmPlan}>

{#snippet moeglichkeit(icon: string, titel: string, text: string, tu: () => void)}
    <button type="button" class="antippbar w-full flex gap-4 p-4 rounded-md-large bg-md-surface text-left" onclick={tu}>
        <span aria-hidden="true" class="material-symbols-rounded text-md-primary">{icon}</span>
        <span>
            <span class="block text-title-medium text-md-on-surface">{titel}</span>
            <span class="block mt-0.5 text-md-on-surface-variant">{text}</span>
        </span>
    </button>
{/snippet}

{#if fragtNach}
    <Dialog titel="Was soll mit dem jetzigen Plan geschehen?" breite="max-w-lg" onZu={brichAb}>
        <div class="flex flex-col gap-2">
            {@render moeglichkeit('sync', 'Aktualisieren', 'Übernimmt neue Kinder und was sich auf der Liste geändert hat. Klassen, Fixierungen und was du von Hand eingetragen hast, bleiben. Fehlen Kinder auf der neuen Liste, wirst du vor dem Entfernen gefragt.', () => zeigeSpalten(true))}
            {#if domainState.darfEinteilen}
                {@render moeglichkeit('restart_alt', 'Neu anfangen', 'Verwirft den jetzigen Plan mit allem, was von Hand gesetzt ist, und beginnt mit der neuen Liste von vorn.', () => zeigeSpalten(false))}
            {/if}
        </div>
        {#if mitarbeitende}<p class="mt-4">{mitarbeitende}</p>{/if}
        {#snippet knoepfe()}<button type="button" class="knopf" onclick={brichAb}>Abbrechen</button>{/snippet}
    </Dialog>
{/if}

<ImportAssistent
    show={analyse !== null}
    headers={analyse?.headers ?? []}
    vorschau={analyse?.vorschau ?? []}
    zeilen={analyse?.zeilen ?? 0}
    zuordnung={analyse?.zuordnung!}
    profileTags={domainState.selectedProfile?.tags ?? []}
    onConfirm={uebernimm}
    onCancel={brichAb}
/>

<ConfirmModal
    show={wartendeZuordnung !== null}
    title={fehlende.length === 1 ? 'Ein Kind entfernen?' : `${fehlende.length} Kinder entfernen?`}
    message={`Auf der neuen Liste ${fehlende.length === 1 ? 'fehlt' : 'fehlen'}: ${zaehleAuf(fehlende)}. Enthält sie nur Nachzügler, brich ab und nimm die vollständige Liste.`}
    confirmText="Entfernen"
    loescht
    onConfirm={() => schliesseAb(wartendeZuordnung!)}
    onCancel={brichAb}
/>

<ConfirmModal
    show={wartenderPlan !== null}
    title="Offenen Plan ersetzen?"
    message={`Die Datei ersetzt Schülerliste, Klassen und Einstellungen, die gerade geöffnet sind. Rückgängig holt sie zurück. ${mitarbeitende}`}
    confirmText="Ersetzen"
    onConfirm={() => { domainState.importProject(wartenderPlan!); wartenderPlan = null; }}
    onCancel={() => wartenderPlan = null}
/>
