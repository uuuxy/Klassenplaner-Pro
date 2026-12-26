<script lang="ts">
    import { uiState, domainState } from '../state/index';
    import Knopfgruppe from './Knopfgruppe.svelte';

    let bkuActive = $derived(domainState.settingsR.strengesBkuLimit);
    let geschlechtActive = $derived(uiState.activeTab === 'R' ? domainState.settingsR.geschlechtAusgleichen : domainState.settingsH.geschlechtAusgleichen);
    let spanischActive = $derived(domainState.settingsR.spanischAusgleichen);
    let isJ5 = $derived(domainState.selectedProfile?.id === 'j5');
    const ibHinweis = 'Aus: Alle IB-Kinder kommen in eine gemeinsame Klasse, soweit die Plätze reichen, auch wenn dafür Wünsche offen bleiben.';

    /** Jede Einstellung verteilt die Kinder gleich neu. */
    function stelleUm(aendere: () => void, zweig = uiState.activeTab) {
        domainState.nachRueckfrage('Einstellung ändern und neu verteilen', () => {
            // Vor der Änderung sichern: Das Verteilen selbst kommt zu spät, Rückgängig brächte dann
            // zwar die alte Einteilung zurück, ließe aber die neue Einstellung stehen.
            domainState.saveUndoState();
            aendere();
            if (domainState.isDataLoaded) domainState.shuffleAndDistribute(false, zweig, true);
        });
    }

    function aendereKlassenzahl(um: number) {
        domainState.nachRueckfrage('Klassenzahl ändern und neu verteilen', () => domainState.changeClassCount(uiState.activeTab, um));
    }
</script>

{#snippet gewicht(name: string, wert: 'ausgewogen' | 'hoch' | 'absolut', hinweis: string)}
    {@const einstellung = uiState.activeTab === 'R' ? domainState.settingsR : domainState.settingsH}
    <button type="button" title={hinweis} aria-pressed={einstellung.prioritaetWuensche === wert} onclick={() => stelleUm(() => { einstellung.prioritaetWuensche = wert; })}>{name}</button>
{/snippet}

{#snippet schalter(name: string, hinweis: string, an: boolean, umschalten: () => void)}
    <label title={hinweis} class="flex items-center justify-between gap-4 cursor-pointer">
        <span class="text-body-large">{name}</span>
        <!-- Der Schalter folgt der Einstellung, nicht dem Klick: Wer die Rückfrage abbricht, hat nichts geändert. -->
        <input type="checkbox" role="switch" class="schalter" checked={an} onchange={(e) => { e.currentTarget.checked = an; umschalten(); }}>
    </label>
{/snippet}

{#snippet zaehler(name: string, wert: number, aendere: (um: number) => void)}
    <div class="flex items-center justify-between gap-4">
        <span class="text-body-large">{name}</span>
        <div class="flex items-center">
            <button type="button" class="symbolknopf" aria-label="{name}: eins weniger" onclick={() => aendere(-1)}><span aria-hidden="true" class="material-symbols-rounded">remove</span></button>
            <span class="w-8 text-center text-title-medium" aria-live="polite">{wert}</span>
            <button type="button" class="symbolknopf" aria-label="{name}: eins mehr" onclick={() => aendere(1)}><span aria-hidden="true" class="material-symbols-rounded">add</span></button>
        </div>
    </div>
{/snippet}

{#snippet abschnitt(titel: string)}
    <h3 class="mb-3 text-title-small text-md-on-surface-variant">{titel}</h3>
{/snippet}

<!-- Einklappbares Panel mit allen Verteilungs-Einstellungen. Öffnet über den
     "Einstellungen"-Knopf in der Werkzeugleiste (aria-controls verweist hierher). -->
{#if uiState.showDistributionSettings && domainState.darfEinteilen}
    {@const typ = uiState.activeTab}
    <div id="verteilungs-einstellungen" class="flaeche p-6 mt-3 grid gap-x-10 gap-y-6 md:grid-cols-2 2xl:grid-cols-4 print:hidden">
        <section>
            {@render abschnitt(`Klassen (${isJ5 ? (typ === 'R' ? 'Gymnasium' : 'Förderklasse') : (typ === 'R' ? 'Realschule' : 'Hauptschule')})`)}
            {@render zaehler('Anzahl Klassen', typ === 'R' ? domainState.numR : domainState.numH, aendereKlassenzahl)}
            {#if isJ5}
                {@const plaetze = typ === 'R' ? domainState.defaultMaxGym : domainState.defaultMaxFoe}
                {@render zaehler('Plätze je Klasse', plaetze, um => domainState.updateDefaultClassCapacity(typ, plaetze + um))}
            {/if}
        </section>

        <section>
            {@render abschnitt('Gewicht der Wünsche')}
            <Knopfgruppe name="Gewicht der Wünsche">
                {@render gewicht('Ausgewogen', 'ausgewogen', 'Wünsche und eine gute Mischung der Klassen zählen gleich viel.')}
                {@render gewicht('Bevorzugt', 'hoch', 'Wünsche wiegen schwerer als die Mischung. Kleine Abweichungen dort sind erlaubt.')}
                {@render gewicht('Absolut', 'absolut', 'Wünsche gehen vor, die Mischung der Klassen ist Nebensache. Trennungen, Plätze und die gemeinsame IB-Klasse gelten trotzdem.')}
            </Knopfgruppe>
        </section>

        <section>
            {@render abschnitt('Mischung der Klassen')}
            <div class="flex flex-col gap-3">
                {#if typ === 'R' && !isJ5}
                    {@render schalter('Höchstens 15 BKU-Kinder', 'Hält die Grenze in jeder Klasse ein, auch wenn dafür ein Wunsch unter BKU-Kindern offen bleibt.',
                        bkuActive, () => stelleUm(() => { domainState.settingsR.strengesBkuLimit = !domainState.settingsR.strengesBkuLimit; }))}
                {/if}
                {@render schalter('Jungen und Mädchen', 'Verteilt Jungen und Mädchen gleichmäßig auf alle Klassen.', geschlechtActive, () => stelleUm(() => {
                    const einstellung = typ === 'R' ? domainState.settingsR : domainState.settingsH;
                    einstellung.geschlechtAusgleichen = !einstellung.geschlechtAusgleichen;
                }))}
                {#if typ === 'R' && !isJ5}
                    {@render schalter('Spanisch', 'Verteilt die Spanisch-Kinder gleichmäßig auf alle Klassen.',
                        spanischActive, () => stelleUm(() => { domainState.settingsR.spanischAusgleichen = !domainState.settingsR.spanischAusgleichen; }))}
                {/if}
            </div>
        </section>

        <section>
            {@render abschnitt('IB-Kinder auf mehrere Klassen verteilen')}
            <div class="flex flex-col gap-3">
                {@render schalter(isJ5 ? 'Gymnasium' : 'Realschule', ibHinweis,
                    domainState.fspSplitModeR, () => stelleUm(() => { domainState.fspSplitModeR = !domainState.fspSplitModeR; }, 'R'))}
                {@render schalter(isJ5 ? 'Förderklasse' : 'Hauptschule',
                    isJ5 ? 'Aus: Alle IB-Kinder kommen in die 05F1, auch wenn die Plätze dort nicht reichen und Wünsche offen bleiben.' : ibHinweis,
                    domainState.fspSplitModeH, () => stelleUm(() => { domainState.fspSplitModeH = !domainState.fspSplitModeH; }, 'H'))}
            </div>
        </section>
    </div>
{/if}
