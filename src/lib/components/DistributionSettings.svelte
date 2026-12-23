<script lang="ts">
    import { uiState, domainState } from '../state/index';

    let bkuActive = $derived(domainState.settingsR.strengesBkuLimit);
    let geschlechtActive = $derived(uiState.activeTab === 'R' ? domainState.settingsR.geschlechtAusgleichen : domainState.settingsH.geschlechtAusgleichen);
    let spanischActive = $derived(domainState.settingsR.spanischAusgleichen);
    let isJ5 = $derived(domainState.selectedProfile?.id === 'j5');

    /** Jede Einstellung verteilt die Kinder gleich neu. */
    function stelleUm(aendere: () => void, zweig = uiState.activeTab) {
        domainState.nachRueckfrage('Einstellung ändern und neu verteilen', () => {
            aendere();
            if (domainState.isDataLoaded) domainState.shuffleAndDistribute(false, zweig);
        });
    }

    function aendereKlassenzahl(um: number) {
        domainState.nachRueckfrage('Klassenzahl ändern und neu verteilen', () => domainState.changeClassCount(uiState.activeTab, um));
    }
</script>

{#snippet priorityButton(label: string, icon: string, mode: 'ausgewogen' | 'hoch' | 'absolut', title: string)}
    {@const currentMode = uiState.activeTab === 'R' ? domainState.settingsR.prioritaetWuensche : domainState.settingsH.prioritaetWuensche}
    <button
        title={title}
        class="text-center py-1.5 px-3 rounded-md-full text-xs font-semibold transition-all duration-200 cursor-pointer flex items-center gap-1 {currentMode === mode ? 'bg-md-primary-container text-md-on-primary-container shadow-sm' : 'text-md-on-surface-variant hover:bg-md-surface-high/30'}"
        onclick={() => stelleUm(() => {
            if (uiState.activeTab === 'R') domainState.settingsR.prioritaetWuensche = mode;
            else domainState.settingsH.prioritaetWuensche = mode;
        })}
    >
        <span class="material-symbols-rounded text-[14px]">{icon}</span>
        {label}
    </button>
{/snippet}

{#snippet mixToggle(label: string, title: string, active: boolean, onToggle: () => void)}
    <label title={title} class="flex items-center justify-between gap-2.5 cursor-pointer group select-none">
        <span class="text-xs font-semibold transition-colors duration-200 {active ? 'text-md-on-surface font-bold' : 'text-md-on-surface-variant group-hover:text-md-on-surface'}">
            {label}
        </span>
        <div class="relative shrink-0">
            <!-- Der Haken folgt der Einstellung, nicht dem Klick: Wer die Rückfrage abbricht, hat nichts geändert. -->
            <input type="checkbox" class="sr-only" checked={active} onchange={(e) => { e.currentTarget.checked = active; onToggle(); }}>
            <div class="block w-9 h-5 rounded-md-full transition-colors duration-200 {active ? 'bg-md-primary' : 'bg-md-outline-variant group-hover:bg-md-outline'}"></div>
            <div class="dot absolute left-0.5 top-0.5 bg-white w-4 h-4 rounded-md-full transition-all duration-200 shadow-sm {active ? 'translate-x-4' : 'translate-x-0'}"></div>
        </div>
    </label>
{/snippet}

{#snippet stepper(wert: number, minus: () => void, plus: () => void)}
    <div class="flex items-center gap-2 bg-md-surface-lowest border border-md-outline-variant/30 rounded-md-medium p-0.5">
        <button class="w-8 h-8 flex items-center justify-center font-bold text-md-on-surface hover:bg-md-surface-high/50 rounded-md-full transition-colors cursor-pointer" onclick={minus}>-</button>
        <span class="text-xs font-extrabold text-md-on-surface w-6 text-center">{wert}</span>
        <button class="w-8 h-8 flex items-center justify-center font-bold text-md-on-surface hover:bg-md-surface-high/50 rounded-md-full transition-colors cursor-pointer" onclick={plus}>+</button>
    </div>
{/snippet}

<!-- Einklappbares Panel mit allen Verteilungs-Einstellungen. Öffnet über den
     "Einstellungen"-Knopf in der Werkzeugleiste (aria-controls verweist hierher). -->
{#if uiState.showDistributionSettings && domainState.darfEinteilen}
    <div id="verteilungs-einstellungen" class="bg-md-surface-low border border-md-outline-variant/30 rounded-md-medium p-4 mt-2 grid gap-x-8 gap-y-6 sm:grid-cols-2 xl:grid-cols-4">

        <!-- Klassen & Grösse -->
        <section>
            <h3 class="text-[11px] uppercase tracking-wider font-bold text-md-on-surface-variant mb-3 font-google">
                Klassen ({uiState.activeTab === 'R' ? (isJ5 ? 'Gym' : 'R') : (isJ5 ? 'Fö' : 'H')})
            </h3>
            <div class="flex flex-col gap-3">
                <div class="flex items-center justify-between gap-3">
                    <span class="text-xs font-semibold text-md-on-surface-variant">Anzahl Klassen</span>
                    {@render stepper(
                        uiState.activeTab === 'R' ? domainState.numR : domainState.numH,
                        () => aendereKlassenzahl(-1),
                        () => aendereKlassenzahl(1)
                    )}
                </div>
                {#if isJ5}
                    <div class="flex items-center justify-between gap-3">
                        <span class="text-xs font-semibold text-md-on-surface-variant">Standardgröße</span>
                        {@render stepper(
                            uiState.activeTab === 'R' ? domainState.defaultMaxGym : domainState.defaultMaxFoe,
                            () => domainState.updateDefaultClassCapacity(uiState.activeTab, (uiState.activeTab === 'R' ? domainState.defaultMaxGym : domainState.defaultMaxFoe) - 1),
                            () => domainState.updateDefaultClassCapacity(uiState.activeTab, (uiState.activeTab === 'R' ? domainState.defaultMaxGym : domainState.defaultMaxFoe) + 1)
                        )}
                    </div>
                {/if}
            </div>
        </section>

        <!-- Wunsch-Gewichtung -->
        <section>
            <h3 class="text-[11px] uppercase tracking-wider font-bold text-md-on-surface-variant mb-3 font-google">Wunsch-Priorität</h3>
            <div class="inline-flex flex-wrap p-1 bg-md-surface-lowest rounded-md-full border border-md-outline-variant/30 shadow-inner" role="group" aria-label="Wunsch-Priorität">
                {@render priorityButton('Ausgewogen', 'balance', 'ausgewogen', 'Ausgewogen: Standard-Einstellung. Schülerwünsche und ausgeglichene Klassen (Geschlecht/Kurse) werden gleichwertig behandelt.')}
                {@render priorityButton('Bevorzugt', 'star', 'hoch', 'Bevorzugt: Schülerwünsche wiegen schwerer als eine perfekte Klassenmischung. Geringfügige Abweichungen in den Kriterien werden geduldet.')}
                {@render priorityButton('Absolut', 'priority_high', 'absolut', 'Absolut (Wünsche über alles): Der Algorithmus versucht Wünsche um jeden Preis zu erfüllen. Die Klassenmischung ist weitgehend sekundär.')}
            </div>
        </section>

        <!-- Mischungskriterien -->
        <section>
            <h3 class="text-[11px] uppercase tracking-wider font-bold text-md-on-surface-variant mb-3 font-google">Klassen-Mix</h3>
            <div class="flex flex-col gap-3">
                {#if uiState.activeTab === 'R' && !isJ5}
                    {@render mixToggle(
                        'Strenges BKU-Limit',
                        'Sichert gleiche Bedingungen; zerreißt aber BKU-Freundschaftswünsche, falls voll.',
                        bkuActive,
                        () => stelleUm(() => { domainState.settingsR.strengesBkuLimit = !domainState.settingsR.strengesBkuLimit; })
                    )}
                {/if}
                {@render mixToggle(
                    'Geschlechter-Mix',
                    'Versucht Jungen und Mädchen gleichmäßig auf alle Klassen aufzuteilen.',
                    geschlechtActive,
                    () => stelleUm(() => {
                        if (uiState.activeTab === 'R') domainState.settingsR.geschlechtAusgleichen = !domainState.settingsR.geschlechtAusgleichen;
                        else domainState.settingsH.geschlechtAusgleichen = !domainState.settingsH.geschlechtAusgleichen;
                    })
                )}
                {#if uiState.activeTab === 'R' && !isJ5}
                    {@render mixToggle(
                        'Spanisch-Mix',
                        'Verteilt Schüler mit Französisch/Spanisch-Wunsch gleichmäßig auf die Realschulen.',
                        spanischActive,
                        () => stelleUm(() => { domainState.settingsR.spanischAusgleichen = !domainState.settingsR.spanischAusgleichen; })
                    )}
                {/if}
            </div>
        </section>

        <!-- IB / FSP -->
        <section>
            <h3 class="text-[11px] uppercase tracking-wider font-bold text-md-on-surface-variant mb-3 font-google">IB-Verteilung</h3>
            <div class="flex flex-col gap-3">
                {@render mixToggle(
                    `${isJ5 ? 'Gymnasium' : 'Realschule'} aufteilen`,
                    'Aktiv: IB-Schüler werden auf mehrere Klassen verteilt. Inaktiv: alle in einer Sammelklasse gebündelt.',
                    domainState.fspSplitModeR,
                    () => stelleUm(() => { domainState.fspSplitModeR = !domainState.fspSplitModeR; }, 'R')
                )}
                {@render mixToggle(
                    `${isJ5 ? 'Förderstufe' : 'Hauptschule'} aufteilen`,
                    'Aktiv: IB-Schüler werden auf mehrere Klassen verteilt. Inaktiv: alle in einer Sammelklasse gebündelt.',
                    domainState.fspSplitModeH,
                    () => stelleUm(() => { domainState.fspSplitModeH = !domainState.fspSplitModeH; }, 'H')
                )}
            </div>
        </section>
    </div>
{/if}
