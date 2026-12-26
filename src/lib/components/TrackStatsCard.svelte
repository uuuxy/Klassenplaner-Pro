<script lang="ts">
    import type { Klasse } from '../types';
    import { getEffectiveSize } from '../algorithm/klassen';
    import { calculateClassStats, calculateWishStats } from '../state/stats.svelte';
    import { uiState, domainState } from '../state/index';
    import { mehrzahl } from '../utils/stringUtils';
    import Zufriedenheit from './Zufriedenheit.svelte';

    /**
     * Kennzahlen eines Schulzweigs: wie viele Wünsche aufgegangen sind und die Klassen im Vergleich.
     * Beide Zweige und, mit `klein`, die Seitenspalte neben den Klassen nutzen dieselbe Darstellung.
     */
    let { typ, name, klein = false }: { typ: 'R' | 'H'; name: string; klein?: boolean } = $props();

    let kinder = $derived(domainState.rawStudentsData.filter(s => s.schulform === typ));
    let klassen = $derived(domainState.klassen.filter(k => k.typ === typ));
    let stats = $derived(calculateWishStats(kinder, domainState.schuelerNachName));
    let spannen = $derived(calculateClassStats(klassen));
    let j5 = $derived(domainState.selectedProfile?.id === 'j5');

    let quoten = $derived([
        { titel: 'Erstwünsche', erfuellt: stats.w1Fulfilled, gesamt: stats.w1Total, prozent: stats.w1Percent },
        { titel: 'Zweitwünsche', erfuellt: stats.w2Fulfilled, gesamt: stats.w2Total, prozent: stats.w2Percent },
        { titel: 'Drittwünsche', erfuellt: stats.w3Fulfilled, gesamt: stats.w3Total, prozent: stats.w3Percent },
        { titel: 'Gegenseitige Wünsche', erfuellt: stats.mutualFulfilled, gesamt: stats.mutualTotal, prozent: stats.mutualPercent }
        // Kennt die Liste keine Drittwünsche, sähe „0 von 0“ nach einem Misserfolg aus, wo keiner ist.
    ].filter(q => q.gesamt > 0));

    const zaehle = (k: Klasse, passt: (s: Klasse['mitglieder'][number]) => unknown) => k.mitglieder.filter(passt).length;

    /** Spalten des Klassenvergleichs. Nur die mit `kurz` stehen immer da, die übrigen nur, wenn es das im Zweig gibt. */
    let spalten = $derived([
        { kurz: 'J', titel: 'Jungen', wert: (k: Klasse) => zaehle(k, s => s.geschlecht === 'M') },
        { kurz: 'M', titel: 'Mädchen', wert: (k: Klasse) => zaehle(k, s => s.geschlecht === 'W') },
        ...(j5
            ? ((domainState.selectedProfile?.tags ?? []) as string[]).map(tag => ({ kurz: '', titel: tag, wert: (k: Klasse) => zaehle(k, s => s.customTags?.[tag]) }))
            : typ === 'R' ? [
                { kurz: 'BKU', titel: 'BKU', wert: (k: Klasse) => zaehle(k, s => s.bku) },
                { kurz: 'Spa', titel: 'Spanisch', wert: (k: Klasse) => zaehle(k, s => s.spanisch) }
            ] : []),
        { kurz: '', titel: 'IB', wert: (k: Klasse) => zaehle(k, s => s.hasFSP) },
        { kurz: '', titel: 'ohne Wunsch', wert: (k: Klasse) => zaehle(k, s => domainState.istOhneWunsch(s)) }
    ].filter(sp => sp.kurz || (!klein && klassen.some(k => sp.wert(k) > 0))));

    let suche = $derived(uiState.searchQuery.trim().toLowerCase());
    const hatTreffer = (k: Klasse) => !!suche && k.mitglieder.some(m => m.fullname.toLowerCase().includes(suche));
</script>

<section class="flex flex-col {klein ? 'gap-4' : 'flaeche p-6 max-sm:p-4 gap-6'}">
    <div class="flex items-center justify-between gap-2">
        <h2 class={klein ? 'text-title-small' : 'text-title-large'}>{name}{klein ? ' in Zahlen' : ''}</h2>
        {#if klein}
            <button type="button" class="symbolknopf klein -my-1.5 -mr-2" onclick={() => uiState.showStatsPane = false} title="Zahlen ausblenden" aria-label="Zahlen ausblenden">
                <span aria-hidden="true" class="material-symbols-rounded">close</span>
            </button>
        {:else}
            <span class="text-md-on-surface-variant">{mehrzahl(kinder.length, 'Kind', 'Kinder')}, {mehrzahl(klassen.length, 'Klasse', 'Klassen')}</span>
        {/if}
    </div>

    {#if quoten.length > 0}
        <div class={klein ? 'flex flex-col gap-1' : 'grid grid-cols-2 sm:grid-cols-4 gap-4'}>
            {#each quoten as q (q.titel)}
                {#if klein}
                    <div class="flex justify-between gap-2" title="{q.erfuellt} von {q.gesamt} erfüllt">
                        <span class="text-md-on-surface-variant">{q.titel}</span><span>{q.prozent} %</span>
                    </div>
                {:else}
                    <div>
                        <div class="text-md-on-surface-variant">{q.titel}</div>
                        <div class="text-headline-small">{q.prozent} %</div>
                        <div class="text-body-small text-md-on-surface-variant">{q.erfuellt} von {q.gesamt} erfüllt</div>
                    </div>
                {/if}
            {/each}
        </div>
        <div>
            <h3 class="mb-2 text-title-small">Erfüllte Wünsche je Kind</h3>
            <Zufriedenheit {stats} />
        </div>
    {:else}
        <p class="text-md-on-surface-variant">In diesem Zweig gibt es keine Wünsche, die sich erfüllen lassen.</p>
    {/if}

    {#if klassen.length > 0}
        <div class="overflow-x-auto {klein ? '' : '-mx-2'}">
            <table class="w-full tabular-nums text-right">
                <thead class="text-md-on-surface-variant align-bottom">
                    <tr class="border-b border-md-outline-variant">
                        <th class="py-2 text-left {klein ? '' : 'px-2'}">Klasse</th>
                        <th class="py-2 px-1.5" title="Belegte Plätze. Ein Kind mit Förderschwerpunkt braucht zwei.">Plätze</th>
                        {#each spalten as sp (sp.titel)}<th class="py-2 px-1.5" title={klein ? sp.titel : undefined}>{klein ? sp.kurz : sp.titel}</th>{/each}
                    </tr>
                </thead>
                <tbody>
                    {#each klassen as k (k.name)}
                        {@const plaetze = getEffectiveSize(k)}
                        <tr class="border-b border-md-outline-variant last:border-0 {hatTreffer(k) ? 'bg-md-secondary-container text-md-on-secondary-container' : ''}">
                            <th scope="row" class="py-2 text-left whitespace-nowrap {klein ? '' : 'px-2'}">{domainState.anzeigeName(k.name)}</th>
                            <td class="py-2 px-1.5 whitespace-nowrap {domainState.istUeberfuellt(k) ? 'text-md-error font-medium' : ''}">{klein ? `${plaetze}/${k.max}` : `${plaetze} von ${k.max}`}</td>
                            {#each spalten as sp (sp.titel)}<td class="py-2 px-1.5">{sp.wert(k)}</td>{/each}
                        </tr>
                    {/each}
                </tbody>
            </table>
        </div>
    {/if}

    {#if !klein && klassen.length > 1}
        <p class="text-md-on-surface-variant">
            Zwischen der vollsten und der leersten Klasse {spannen.effSizeDiff === 1 ? 'liegt ein Platz' : `liegen ${spannen.effSizeDiff} Plätze`}{typ === 'R' && !j5 ? `, beim Spanisch ${spannen.spanDiff === 1 ? 'ist es ein Kind' : `sind es ${spannen.spanDiff} Kinder`}` : ''}.
        </p>
    {/if}
</section>
