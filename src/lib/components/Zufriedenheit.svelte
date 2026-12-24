<script lang="ts">
    import type { calculateWishStats } from '../state/stats.svelte';
    import { mehrzahl } from '../utils/stringUtils';

    /** Bei wie vielen Kindern alle, einige oder gar keiner der erfüllbaren Wünsche aufgegangen sind. */
    let { stats }: { stats: ReturnType<typeof calculateWishStats> } = $props();

    let teile = $derived([
        { text: 'alle', anzahl: stats.fullySatisfied, prozent: stats.fullyPercent, farbe: 'bg-balken-alle' },
        { text: 'einige', anzahl: stats.partiallySatisfied, prozent: stats.partiallyPercent, farbe: 'bg-balken-einige' },
        { text: 'keiner', anzahl: stats.unsatisfied, prozent: stats.unsatisfiedPercent, farbe: 'bg-balken-keiner' }
    ]);
</script>

{#if stats.studentsWithWishes > 0}
    <div>
        <div class="flex gap-0.5 h-2 rounded-md-extra-small overflow-hidden" aria-hidden="true">
            {#each teile as t (t.text)}
                {#if t.anzahl > 0}<div class={t.farbe} style="flex: {t.anzahl}" title="{t.text}: {mehrzahl(t.anzahl, 'Kind', 'Kinder')}, {t.prozent} %"></div>{/if}
            {/each}
        </div>
        <ul class="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-md-on-surface-variant">
            {#each teile as t (t.text)}
                <li class="flex items-center gap-1.5" title="{t.prozent} % der Kinder mit Wünschen">
                    <span class="w-2 h-2 rounded-md-full shrink-0 {t.farbe}"></span>{t.text} <span class="text-md-on-surface font-medium">{t.anzahl}</span>
                </li>
            {/each}
        </ul>
    </div>
{/if}
