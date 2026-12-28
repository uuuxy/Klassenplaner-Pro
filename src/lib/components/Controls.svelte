<script lang="ts">
    import { uiState, domainState } from '../state/index';
    import type { BoardAnsicht } from '../state/ui.svelte';
    import Knopfgruppe from './Knopfgruppe.svelte';
    import Lage from './Lage.svelte';

    const ANSICHTEN: { ansicht: BoardAnsicht; icon: string; text: string; hinweis: string }[] = [
        { ansicht: 'uebersicht', icon: 'view_week', text: 'Übersicht', hinweis: 'Alle Klassen nebeneinander, Einzelheiten zum angeklickten Kind' },
        { ansicht: 'ausfuehrlich', icon: 'view_agenda', text: 'Ausführlich', hinweis: 'Ganze Karten mit Wünschen und Trennungen' }
    ];

    /** Suchtreffer im Zweig: Wer im anderen sucht, sieht hier, dass er dort fündig wird. */
    function treffer(typ: 'R' | 'H'): number {
        return uiState.suchworte.length > 0 ? domainState.rawStudentsData.filter(s => s.schulform === typ && uiState.passt(s.fullname)).length : 0;
    }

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

<!-- Links, was gerade zu sehen ist und wie es darum steht, rechts die Tagesaktionen. Alle Einstellungen
     liegen im einklappbaren Panel darunter, „Neu würfeln“ ist die einzige gefüllte Schaltfläche. -->
<div class="flex flex-wrap items-center gap-2 print:hidden">
    <Knopfgruppe name="Schulzweig" class="mr-1">
        {#each ['R', 'H'] as const as typ (typ)}
            <button type="button" aria-pressed={uiState.activeTab === typ} onclick={() => uiState.activeTab = typ}>
                {domainState.zweige[typ]}
                {#if treffer(typ) > 0}
                    <span class="min-w-4 px-1 rounded-md-full bg-md-primary text-md-on-primary text-label-small" title="Suchtreffer">{treffer(typ)}</span>
                {/if}
            </button>
        {/each}
    </Knopfgruppe>
    <Lage />

    <!-- Immer eine eigene Zeile, auch wenn oben noch Platz wäre: Kommt beim Ziehen ein Hinweis dazu,
         spränge sonst das ganze Bild. -->
    <div class="basis-full flex flex-wrap items-center gap-2">
        <!-- Alle Möglichkeiten sichtbar: Ein einzelner Knopf, der seine Beschriftung wechselt, lässt
             offen, ob das Wort den Zustand oder die Aktion meint. -->
        <Knopfgruppe name="Ansicht der Klassen" class="mr-auto">
            {#each ANSICHTEN as { ansicht, icon, text, hinweis } (ansicht)}
                <button
                    type="button"
                    aria-pressed={uiState.boardAnsicht === ansicht}
                    title={hinweis}
                    onclick={() => {
                        uiState.boardAnsicht = ansicht;
                        // Sonst wäre die Wahl nach dem nächsten Neuladen weg: Gespeichert wird
                        // sonst nur bei Änderungen am Fachzustand, und das hier ist keine.
                        domainState.saveToLocalStorage();
                    }}
                >
                    <span aria-hidden="true" class="material-symbols-rounded max-sm:hidden">{icon}</span>{text}
                </button>
            {/each}
        </Knopfgruppe>

        <!-- Hilfsaktionen, deshalb nur Zeichen. Ihre Namen stehen im Titel. -->
        <div class="flex" role="group" aria-label="Rückgängig und Wiederherstellen">
            <button type="button" class="symbolknopf" onclick={() => domainState.undo()} disabled={!domainState.canUndo} aria-label="Rückgängig" title="Rückgängig (Strg+Z)">
                <span aria-hidden="true" class="material-symbols-rounded">undo</span>
            </button>
            <button type="button" class="symbolknopf" onclick={() => domainState.redo()} disabled={!domainState.canRedo} aria-label="Wiederherstellen" title="Wiederherstellen (Strg+Umschalt+Z)">
                <span aria-hidden="true" class="material-symbols-rounded">redo</span>
            </button>
        </div>

        {#if domainState.abgeschlossen}
            <span class="flex items-center gap-1.5 px-2 text-body-medium text-md-on-surface-variant" title="Bis ihn jemand wieder öffnet, der den Jahrgang einteilen darf, lässt sich am Plan nichts ändern.">
                <span aria-hidden="true" class="material-symbols-rounded text-[20px]">task_alt</span>Plan abgeschlossen
            </span>
            {#if domainState.darfEinteilen}
                <button type="button" class="knopf ton" onclick={() => domainState.setzeAbgeschlossen(false)}>Wieder öffnen</button>
            {/if}
        {:else}
            <button type="button" class="knopf max-lg:px-2.5" onclick={() => uiState.openEditor()} aria-label="Kind hinzufügen" title="Kind hinzufügen">
                <span aria-hidden="true" class="material-symbols-rounded">person_add</span><span class="max-lg:hidden">Kind hinzufügen</span>
            </button>
        {/if}

        {#if domainState.kannEinteilen}
            <button
                type="button"
                class="knopf relative max-lg:px-2.5 {uiState.showDistributionSettings ? 'ton' : ''}"
                onclick={() => uiState.showDistributionSettings = !uiState.showDistributionSettings}
                aria-expanded={uiState.showDistributionSettings}
                aria-controls="verteilungs-einstellungen"
                aria-label="Einstellungen"
                title={einstellungenAbweichend ? 'Einstellungen (weichen vom Üblichen ab)' : 'Einstellungen: Zahl der Klassen, Gewicht der Wünsche, Mischung'}
            >
                <span aria-hidden="true" class="material-symbols-rounded">tune</span><span class="max-lg:hidden">Einstellungen</span>
                {#if einstellungenAbweichend}
                    <span class="absolute top-2 left-7 max-lg:left-6.5 w-1.5 h-1.5 rounded-md-full bg-md-error"></span>
                {/if}
            </button>
            <button
                type="button"
                class="knopf voll"
                onclick={() => domainState.nachRueckfrage('Neu würfeln', () => domainState.shuffleAndDistribute(true, uiState.activeTab))}
            >
                <span aria-hidden="true" class="material-symbols-rounded">casino</span>Neu würfeln
            </button>
        {:else if !domainState.abgeschlossen}
            <span class="px-2 text-body-medium text-md-on-surface-variant" title="Die Einteilung ändern die Lehrkräfte, die diesen Jahrgang planen.">Einteilung nur zum Ansehen</span>
        {/if}
    </div>
</div>
