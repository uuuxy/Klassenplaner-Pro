<script lang="ts">
    import { uiState, domainState } from '../state/index';
    import type { BoardAnsicht } from '../state/ui.svelte';

    const ANSICHTEN: { ansicht: BoardAnsicht; icon: string; text: string; hinweis: string }[] = [
        { ansicht: 'uebersicht', icon: 'view_week', text: 'Übersicht', hinweis: 'Alle Klassen nebeneinander, Einzelheiten zum angeklickten Kind' },
        { ansicht: 'ausfuehrlich', icon: 'view_agenda', text: 'Ausführlich', hinweis: 'Ganze Karten mit Wünschen und Trennungen' },
        { ansicht: 'kompakt', icon: 'density_small', text: 'Kompakt', hinweis: 'Breite Spalten, eine Zeile je Kind' }
    ];

    let searchMatchesR = $derived.by(() => {
        const query = uiState.searchQuery.trim().toLowerCase();
        if (!query) return 0;
        return domainState.rawStudentsData.filter(s =>
            s.schulform === 'R' && s.fullname.toLowerCase().includes(query)
        ).length;
    });

    let searchMatchesH = $derived.by(() => {
        const query = uiState.searchQuery.trim().toLowerCase();
        if (!query) return 0;
        return domainState.rawStudentsData.filter(s =>
            s.schulform === 'H' && s.fullname.toLowerCase().includes(query)
        ).length;
    });

    let branchLabels = $derived.by(() => {
        const isJ5 = domainState.selectedProfile?.id === 'j5';
        return {
            R: isJ5 ? 'Gymnasium' : 'Realschule',
            H: isJ5 ? 'Förderklasse' : 'Hauptschule'
        };
    });

    // Weicht eine Verteilungs-Einstellung vom Standard ab, bekommt der
    // Einstellungen-Knopf einen Punkt - so bleibt die Abweichung sichtbar,
    // auch wenn das Panel eingeklappt ist.
    let einstellungenAbweichend = $derived.by(() => {
        const s = uiState.activeTab === 'R' ? domainState.settingsR : domainState.settingsH;
        return s.prioritaetWuensche !== 'ausgewogen'
            || !s.strengesBkuLimit
            || !s.geschlechtAusgleichen
            || !s.spanischAusgleichen
            || domainState.fspSplitModeR
            || domainState.fspSplitModeH;
    });
</script>

<!-- Werkzeugleiste: links die Zweig-Auswahl, rechts die Tagesaktionen.
     Alle Einstellungen (Klassenzahl, Wunsch-Priorität, Mix, IB) liegen im
     einklappbaren Panel darunter - "Neu würfeln" ist die einzige Primäraktion. -->
<div class="bg-md-surface-lowest rounded-md-large xl:rounded-md-full shadow-sm px-4 py-2 border border-md-outline-variant/30 mt-3 flex flex-wrap gap-3 items-center">
    <div class="inline-flex p-1 bg-md-surface-low rounded-md-full border border-md-outline-variant/30 shadow-inner" role="group" aria-label="Schulform-Auswahl">
        <button
            class="flex items-center gap-1.5 px-5 py-2 rounded-md-full text-xs font-semibold transition-all duration-200 cursor-pointer {uiState.activeTab === 'R' ? 'bg-md-primary-container text-md-on-primary-container shadow-sm' : 'text-md-on-surface-variant hover:bg-md-surface-high/30'}"
            onclick={() => uiState.activeTab = 'R'}
        >
            {#if uiState.activeTab === 'R'}
                <span class="material-symbols-rounded text-[14px]">check</span>
            {/if}
            {branchLabels.R}
            {#if searchMatchesR > 0}
                <span class="ml-1 bg-md-primary text-md-on-primary text-[10px] px-1.5 py-0.5 rounded-md-full font-extrabold">{searchMatchesR}</span>
            {/if}
        </button>
        <button
            class="flex items-center gap-1.5 px-5 py-2 rounded-md-full text-xs font-semibold transition-all duration-200 cursor-pointer {uiState.activeTab === 'H' ? 'bg-md-primary-container text-md-on-primary-container shadow-sm' : 'text-md-on-surface-variant hover:bg-md-surface-high/30'}"
            onclick={() => uiState.activeTab = 'H'}
        >
            {#if uiState.activeTab === 'H'}
                <span class="material-symbols-rounded text-[14px]">check</span>
            {/if}
            {branchLabels.H}
            {#if searchMatchesH > 0}
                <span class="ml-1 bg-md-primary text-md-on-primary text-[10px] px-1.5 py-0.5 rounded-md-full font-extrabold">{searchMatchesH}</span>
            {/if}
        </button>
    </div>

    <div class="flex flex-wrap items-center gap-2 ml-auto">
        <button
            class="bg-md-secondary-container hover:bg-md-secondary-container/90 text-md-on-secondary-container font-semibold py-2 px-4 rounded-md-full transition-all active:scale-95 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed print:hidden flex items-center gap-1.5 text-xs"
            onclick={() => uiState.openEditor()}
            disabled={!domainState.isDataLoaded}
            title="Neuen Schüler hinzufügen"
        >
            <span class="material-symbols-rounded text-[16px]">person_add</span>
            Schüler
        </button>

        <!-- Rückgängig und Wiederherstellen sind Hilfsaktionen und stehen deshalb als
             reine Icon-Knöpfe da. Vorher waren es zwei beschriftete Pillen unter fünf
             gleich aussehenden – damit hatte die Leiste keine Rangfolge mehr. -->
        <div class="inline-flex items-center gap-0.5 print:hidden" role="group" aria-label="Rückgängig und Wiederherstellen">
            <button
                class="w-10 h-10 rounded-md-full flex items-center justify-center text-md-primary hover:bg-md-primary/8 active:scale-95 transition-all cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent"
                onclick={() => domainState.undo()}
                disabled={!domainState.canUndo}
                aria-label="Rückgängig"
                title="Rückgängig (Strg+Z)"
            >
                <span class="material-symbols-rounded text-[20px]">undo</span>
            </button>
            <button
                class="w-10 h-10 rounded-md-full flex items-center justify-center text-md-primary hover:bg-md-primary/8 active:scale-95 transition-all cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent"
                onclick={() => domainState.redo()}
                disabled={!domainState.canRedo}
                aria-label="Wiederherstellen"
                title="Wiederherstellen (Strg+Umschalt+Z)"
            >
                <span class="material-symbols-rounded text-[20px]">redo</span>
            </button>
        </div>

        <!--
            Ansicht des Boards. Als Segmented Button mit allen Möglichkeiten sichtbar –
            genau wie die Umschaltung Board/Analyse eine Zeile darüber. Ein einzelner
            Knopf, der seine eigene Beschriftung wechselt, lässt offen, ob das Wort den
            Zustand oder die Aktion meint.
        -->
        <div class="inline-flex p-1 bg-md-surface-low rounded-md-full border border-md-outline-variant/30 shadow-inner print:hidden" role="group" aria-label="Ansicht der Klassen">
            {#each ANSICHTEN as { ansicht, icon, text, hinweis } (ansicht)}
                {@const aktiv = uiState.boardAnsicht === ansicht}
                <button
                    class="flex items-center gap-1.5 px-3.5 py-1.5 rounded-md-full text-xs font-semibold transition-all duration-200 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed {aktiv ? 'bg-md-primary-container text-md-on-primary-container shadow-sm' : 'text-md-on-surface-variant hover:bg-md-surface-high/30'}"
                    onclick={() => {
                        uiState.boardAnsicht = ansicht;
                        // Sonst wäre die Wahl nach dem nächsten Neuladen weg: Gespeichert wird
                        // sonst nur bei Änderungen am Fachzustand, und das hier ist keine.
                        domainState.saveToLocalStorage();
                    }}
                    disabled={!domainState.isDataLoaded}
                    aria-pressed={aktiv}
                    title={hinweis}
                >
                    <!-- Im gewählten Segment ersetzt der Haken das Icon - so schreibt es die
                         M3-Spezifikation vor, und so macht es die Zweig-Wahl links bereits. -->
                    <span class="material-symbols-rounded text-[16px] max-xl:hidden">{aktiv ? 'check' : icon}</span>
                    {text}
                </button>
            {/each}
        </div>

        {#if domainState.darfEinteilen}
        <button
            class="relative border font-semibold py-2 px-4 rounded-md-full transition-all active:scale-95 cursor-pointer print:hidden flex items-center gap-1.5 text-xs {uiState.showDistributionSettings ? 'bg-md-primary-container text-md-on-primary-container border-md-primary-container shadow-inner' : 'border-md-outline text-md-primary hover:bg-md-primary/5'}"
            onclick={() => uiState.showDistributionSettings = !uiState.showDistributionSettings}
            aria-expanded={uiState.showDistributionSettings}
            aria-controls="verteilungs-einstellungen"
            title="Klassenzahl, Wunsch-Priorität, Mix-Kriterien und IB-Aufteilung"
        >
            <span class="material-symbols-rounded text-[16px]">tune</span>
            Einstellungen
            {#if einstellungenAbweichend && !uiState.showDistributionSettings}
                <span class="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-md-full bg-md-primary border-2 border-md-surface-lowest" title="Einstellungen weichen vom Standard ab"></span>
            {/if}
            <span class="material-symbols-rounded text-[16px]">{uiState.showDistributionSettings ? 'expand_less' : 'expand_more'}</span>
        </button>

        <button
            class="bg-md-primary hover:bg-md-primary/95 text-md-on-primary font-semibold py-2.5 px-6 rounded-md-full shadow-sm hover:shadow transition-all active:scale-95 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed print:hidden flex items-center gap-1.5 text-xs"
            onclick={() => domainState.nachRueckfrage('Neu würfeln', () => domainState.shuffleAndDistribute(true, uiState.activeTab))}
            disabled={!domainState.isDataLoaded}
        >
            <span class="material-symbols-rounded text-[16px]">casino</span>
            Neu würfeln
        </button>
        {:else}
            <span class="text-xs font-medium text-md-on-surface-variant px-2" title="Die Einteilung ändern die Lehrkräfte, die diesen Jahrgang planen.">Einteilung nur zum Ansehen</span>
        {/if}
    </div>
</div>
