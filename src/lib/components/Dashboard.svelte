<script lang="ts">
    import { uiState, domainState } from '../state/index';
    import { speichereKlassenlisten, speichereListe } from '../ausgabe';
    import { jahrgang } from '../profile';
    import ConfirmModal from './ConfirmModal.svelte';
    import Einlesen from './Einlesen.svelte';
    import ExportModal from './ExportModal.svelte';
    import Herkunft from './Herkunft.svelte';
    import Knopfgruppe from './Knopfgruppe.svelte';
    import Kopfleiste from './Kopfleiste.svelte';
    import Menue from './Menue.svelte';
    import Menuepunkt from './Menuepunkt.svelte';
    import Speicherstand from './Speicherstand.svelte';
    import ThemeSchalter from './ThemeSchalter.svelte';

    let einlesen: ReturnType<typeof Einlesen>;

    /** Nur im gerade gewählten Zweig – die Aktion wirkt auch nur dort. */
    let hatFixierteImZweig = $derived(
        domainState.rawStudentsData.some(s => s.isLocked && s.schulform === uiState.activeTab)
    );

    let confirmReset = $state(false);
    let fragtAbschluss = $state(false);
    /** Welche Ausgabe gerade nach ihren Spalten fragt. */
    let ausgabe = $state<'liste' | 'klassen' | null>(null);

    const gefundene = () => domainState.rawStudentsData.filter(s => uiState.passt(s.fullname));

    // Bleibt beim Tippen nur ein Kind übrig, führt die Suche gleich zu ihm, aber nicht bei jedem Buchstaben neu.
    let gezeigt: number | null = null;
    $effect(() => {
        const treffer = uiState.searchQuery.trim().length < 2 ? [] : gefundene();
        if (treffer.length !== 1) gezeigt = null;
        else if (treffer[0].id !== gezeigt) {
            gezeigt = treffer[0].id;
            uiState.scrollToStudent(treffer[0]);
        }
    });

    function sucheMitEingabe(e: KeyboardEvent) {
        if (e.key !== 'Enter' || uiState.suchworte.length === 0) return;
        const [erstes] = gefundene();
        if (!erstes) return;
        gezeigt = erstes.id;
        uiState.scrollToStudent(erstes);
    }
</script>

<Einlesen bind:this={einlesen} />

<Kopfleiste zusatz={jahrgang(domainState.selectedProfile?.id)}>
    <Knopfgruppe name="Seite" class="max-sm:*:flex-1">
        <button type="button" aria-pressed={uiState.currentView === 'board'} onclick={() => uiState.currentView = 'board'}>
            <span aria-hidden="true" class="material-symbols-rounded max-lg:hidden">groups</span>Klassen
        </button>
        <button type="button" aria-pressed={uiState.currentView === 'dashboard'} onclick={() => uiState.currentView = 'dashboard'}>
            <span aria-hidden="true" class="material-symbols-rounded max-lg:hidden">bar_chart</span>Auswertung
        </button>
    </Knopfgruppe>
    <div class="suchfeld flex-1 min-w-32 max-w-lg">
        <span aria-hidden="true" class="material-symbols-rounded">search</span>
        <input type="search" placeholder="Kind suchen" aria-label="Kind suchen" bind:value={uiState.searchQuery} onkeydown={sucheMitEingabe}>
    </div>

    {#snippet rechts()}
        <Speicherstand />
        {#if domainState.anschluss}<domainState.anschluss.Kopf />{/if}
        <ThemeSchalter />
        <Menue>
            {#snippet knopf(angaben)}
                <button type="button" class="symbolknopf" aria-label="Menü" title="Menü" {...angaben}>
                    <span aria-hidden="true" class="material-symbols-rounded">more_vert</span>
                </button>
            {/snippet}
            <Menuepunkt icon="upload_file" text="Schülerliste laden" aus={domainState.abgeschlossen} tu={() => einlesen.waehleListe()} />
            {#if domainState.darfEinteilen}<Menuepunkt icon="folder_open" text="Plan aus Datei öffnen" aus={domainState.abgeschlossen} tu={() => einlesen.waehlePlan()} />{/if}
            <hr>
            <Menuepunkt icon="print" text="Drucken" tu={() => window.print()} />
            <Menuepunkt icon="table_view" text="Klassenlisten für Excel" tu={() => ausgabe = 'klassen'} />
            <Menuepunkt icon="download" text="Liste für LUSD und LANIS" tu={() => ausgabe = 'liste'} />
            <Menuepunkt icon="save" text="Plan als Datei sichern" tu={() => domainState.exportProject()} />
            <!-- Neben den Klassen ist erst ab dieser Breite Platz für die Zahlen. -->
            <hr class="max-xl:hidden">
            <Menuepunkt
                class="max-xl:hidden" icon="monitoring" text="Zahlen am Rand {uiState.showStatsPane ? 'ausblenden' : 'zeigen'}"
                aus={uiState.currentView !== 'board'} tu={() => uiState.showStatsPane = !uiState.showStatsPane}
            />
            {#if domainState.darfEinteilen}
                <hr>
                <Menuepunkt
                    icon="lock_open" text="Alle Fixierungen aufheben" zusatz="Nur {domainState.zweige[uiState.activeTab]}, verteilt neu" aus={!hatFixierteImZweig || domainState.abgeschlossen}
                    tu={() => domainState.nachRueckfrage('Alle Fixierungen aufheben und neu verteilen', () => domainState.unlockAllStudents(uiState.activeTab))}
                />
                {#if domainState.abgeschlossen}
                    <Menuepunkt icon="edit" text="Plan wieder öffnen" tu={() => domainState.setzeAbgeschlossen(false)} />
                {:else}
                    <Menuepunkt
                        icon="task_alt" text="Plan abschließen" zusatz="Danach lässt sich nichts mehr ändern"
                        tu={() => { if (domainState.anschluss?.werNochDa) fragtAbschluss = true; else domainState.setzeAbgeschlossen(true); }}
                    />
                {/if}
                <Menuepunkt
                    icon="delete" text={domainState.anschluss ? 'Plan für alle löschen' : 'Plan löschen'}
                    zusatz={domainState.abgeschlossen ? 'Erst wieder öffnen' : ''} aus={domainState.abgeschlossen} tu={() => confirmReset = true}
                />
            {/if}
            {#snippet fuss()}
                <hr>
                <div class="px-3 py-2"><Herkunft /></div>
            {/snippet}
        </Menue>
    {/snippet}
</Kopfleiste>

{#if ausgabe}
    <ExportModal
        title={ausgabe === 'klassen' ? 'Welche Spalten sollen in die Klassenlisten?' : 'Welche Spalten sollen in die Liste für LUSD und LANIS?'}
        onConfirm={ausgabe === 'klassen' ? speichereKlassenlisten : speichereListe}
        onClose={() => ausgabe = null}
    />
{/if}

<ConfirmModal
    show={fragtAbschluss}
    title="Plan abschließen?"
    message={`${domainState.anschluss?.werNochDa ?? ''} Danach kann niemand mehr etwas ändern, bis ihn jemand wieder öffnet.`}
    confirmText="Abschließen"
    onConfirm={() => { fragtAbschluss = false; domainState.setzeAbgeschlossen(true); }}
    onCancel={() => fragtAbschluss = false}
/>

<ConfirmModal
    show={confirmReset}
    title={domainState.anschluss ? 'Plan für alle löschen?' : 'Plan löschen?'}
    message={domainState.anschluss
        ? `Schülerliste, Klassen, Einstellungen und Verlauf dieses Jahrgangs werden auf dem Server gelöscht. Das lässt sich nicht zurücknehmen. ${domainState.anschluss.werNochDa}`
        : 'Schülerliste, Klassen und Einstellungen werden aus diesem Browser gelöscht. Solange das Fenster offen ist, holt Rückgängig sie zurück.'}
    confirmText={domainState.anschluss ? 'Endgültig löschen' : 'Löschen'}
    loescht
    onConfirm={() => { confirmReset = false; domainState.resetData(); }}
    onCancel={() => confirmReset = false}
/>
