<script lang="ts">
    import { uiState, domainState } from '../state/index';

    /**
     * Kennzahlen eines Schulzweigs: Wunscherfüllung, Zufriedenheit und der
     * Klassenvergleich. Beide Zweige nutzen dieselbe Darstellung – vorher stand
     * dieser Block zweimal fast wortgleich im StatsPanel und unterschied sich nur
     * in den Farben und den Zusatzspalten des Gymnasialzweigs.
     */
    let { stats, name, variante, isJ5 }: {
        stats: any;
        name: string;
        variante: 'R' | 'H';
        isJ5: boolean;
    } = $props();

    // Die Klassennamen stehen hier ausgeschrieben, damit Tailwind sie beim Bauen
    // findet – zusammengesetzte Klassennamen erkennt es nicht.
    const FARBEN = {
        R: {
            punkt: 'bg-md-primary',
            titel: 'text-md-primary',
            kopfBadge: 'bg-md-primary-container text-md-on-primary-container',
            ring: 'text-md-primary',
            kennzahl: 'text-md-primary'
        },
        H: {
            punkt: 'bg-green-700',
            titel: 'text-green-800',
            kopfBadge: 'bg-green-50 text-green-800 border border-green-100',
            ring: 'text-green-700',
            kennzahl: 'text-green-800'
        }
    } as const;

    let farbe = $derived(FARBEN[variante]);

    /** Hebt im Klassenvergleich die Klassen hervor, die einen Suchtreffer enthalten. */
    function klasseHatSuchtreffer(klassenName: string): boolean {
        const query = uiState.searchQuery.trim().toLowerCase();
        if (!query) return false;
        const kl = domainState.klassen.find(k => k.name === klassenName);
        if (!kl) return false;
        return kl.mitglieder.some(m => m.fullname.toLowerCase().includes(query));
    }
</script>

<div class="space-y-6 bg-md-surface-container/20 p-5 rounded-md-medium border border-md-outline-variant/20">
    <div class="flex items-center justify-between border-b border-md-outline-variant/20 pb-3">
        <div class="flex items-center gap-2">
            <span class="w-2.5 h-2.5 rounded-md-full {farbe.punkt}"></span>
            <h4 class="font-bold {farbe.titel} text-lg m-0 font-google">{name}</h4>
        </div>
        <span class="text-xs {farbe.kopfBadge} font-bold px-2.5 py-1 rounded-md-full">
            {stats.totalStudents} Schüler insgesamt
        </span>
    </div>

    <!-- Erstwunsch-Quote als Ring, daneben die Aufteilung der Zufriedenheit -->
    <div class="grid grid-cols-1 sm:grid-cols-12 gap-5 items-center">
        <div class="sm:col-span-4 flex flex-col items-center justify-center bg-md-surface-lowest p-4 rounded-md-small border border-md-outline-variant/20 shadow-xs">
            <div class="relative w-20 h-20">
                <svg class="w-full h-full transform -rotate-90" viewBox="0 0 36 36">
                    <circle class="text-md-surface-low" stroke-width="3.5" stroke="currentColor" fill="none" r="16" cx="18" cy="18" />
                    <circle
                        class="{farbe.ring} transition-all duration-500 ease-out"
                        stroke-width="3.5"
                        stroke-dasharray="{stats.w1Percent}, 100"
                        stroke-linecap="round"
                        stroke="currentColor"
                        fill="none"
                        r="16" cx="18" cy="18"
                    />
                </svg>
                <div class="absolute inset-0 flex flex-col items-center justify-center">
                    <span class="text-lg font-bold text-md-on-surface font-google">{stats.w1Percent}%</span>
                </div>
            </div>
            <span class="text-xs text-md-on-surface-variant font-bold mt-2 text-center leading-tight">Erstwünsche<br>erfüllt</span>
        </div>

        <div class="sm:col-span-8 space-y-3">
            <div class="text-xs font-semibold text-md-on-surface flex justify-between">
                <span>Wunsch-Zufriedenheit</span>
                <span class="text-md-on-surface-variant/70">({stats.studentsWithWishes} Schüler mit Wünschen)</span>
            </div>

            <div class="w-full h-4 bg-md-surface-low rounded-md-full overflow-hidden flex shadow-inner">
                {#if stats.studentsWithWishes > 0}
                    <div class="bg-green-600 transition-all duration-300" style="width: {stats.fullyPercent}%" title="Vollständig erfüllt: {stats.fullyPercent}%"></div>
                    <div class="bg-amber-400 transition-all duration-300" style="width: {stats.partiallyPercent}%" title="Teilweise erfüllt: {stats.partiallyPercent}%"></div>
                    <div class="bg-md-error transition-all duration-300" style="width: {stats.unsatisfiedPercent}%" title="Kein Wunsch erfüllt: {stats.unsatisfiedPercent}%"></div>
                {:else}
                    <div class="bg-md-surface-high w-full" title="Keine Wünsche vorhanden"></div>
                {/if}
            </div>

            <div class="grid grid-cols-3 gap-1 text-[10px] sm:text-xs">
                <div class="flex items-center gap-1.5">
                    <span class="w-2.5 h-2.5 rounded-xs bg-green-600 shrink-0"></span>
                    <span class="text-md-on-surface-variant truncate" title="Vollständig: {stats.fullySatisfied} Schüler">Voll: {stats.fullyPercent}%</span>
                </div>
                <div class="flex items-center gap-1.5 text-center">
                    <span class="w-2.5 h-2.5 rounded-xs bg-amber-400 shrink-0"></span>
                    <span class="text-md-on-surface-variant truncate" title="Teilweise: {stats.partiallySatisfied} Schüler">Teil: {stats.partiallyPercent}%</span>
                </div>
                <div class="flex items-center gap-1.5 justify-end">
                    <span class="w-2.5 h-2.5 rounded-xs bg-md-error shrink-0"></span>
                    <span class="text-md-on-surface-variant truncate" title="Nicht erfüllt: {stats.unsatisfied} Schüler">Kein: {stats.unsatisfiedPercent}%</span>
                </div>
            </div>
        </div>
    </div>

    <div class="grid grid-cols-1 sm:grid-cols-2 {stats.w3Total > 0 ? 'lg:grid-cols-4' : 'lg:grid-cols-3'} gap-3">
        {#each [
            { titel: 'Erstwünsche (W1)', erfuellt: stats.w1Fulfilled, gesamt: stats.w1Total, prozent: stats.w1Percent, zusatz: '% Erfolg', ton: farbe.kennzahl },
            { titel: 'Zweitwünsche (W2)', erfuellt: stats.w2Fulfilled, gesamt: stats.w2Total, prozent: stats.w2Percent, zusatz: '% Erfolg', ton: farbe.kennzahl },
            // Die W3-Kachel entfällt, wenn die Liste gar keine Drittwünsche kennt -
            // "0/0 · 0% Erfolg" sieht sonst nach einem Misserfolg aus, wo keiner ist.
            ...(stats.w3Total > 0 ? [{ titel: 'Drittwünsche (W3)', erfuellt: stats.w3Fulfilled, gesamt: stats.w3Total, prozent: stats.w3Percent, zusatz: '% Erfolg', ton: farbe.kennzahl }] : []),
            { titel: 'Gegenseitig', erfuellt: stats.mutualFulfilled, gesamt: stats.mutualTotal, prozent: stats.mutualPercent, zusatz: '% zusammen', ton: 'text-green-700' }
        ] as kachel}
            <div class="bg-md-surface-lowest p-3 rounded-md-small border border-md-outline-variant/20 text-center">
                <div class="text-md-on-surface-variant font-semibold text-[10px] uppercase tracking-wider">{kachel.titel}</div>
                <div class="text-lg font-bold {kachel.ton} mt-1 font-google">{kachel.erfuellt} / {kachel.gesamt}</div>
                <div class="text-[10px] text-md-on-surface-variant/70 mt-0.5">{kachel.prozent}{kachel.zusatz}</div>
            </div>
        {/each}
    </div>

    <div class="space-y-2">
        <div class="text-xs font-bold text-md-on-surface-variant uppercase tracking-wider mb-2 font-google">Klassen-Vergleich ({variante})</div>
        <div class="bg-md-surface-lowest rounded-md-medium border border-md-outline-variant/20 overflow-hidden divide-y divide-md-outline-variant/15">
            {#each stats.classes as c}
                <div class="py-3 pr-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs transition-all {klasseHatSuchtreffer(c.name) ? 'bg-md-primary-container/20 border-l-4 border-l-md-primary pl-2 font-semibold' : 'pl-3'}">
                    <div class="flex items-center justify-between sm:justify-start gap-4">
                        <span class="font-bold text-md-on-surface text-sm min-w-12 font-google">{domainState.anzeigeName(c.name)}</span>
                        <span class="text-md-on-surface-variant bg-md-surface-low border border-md-outline-variant/15 px-2 py-0.5 rounded font-semibold text-[11px]">
                            {c.size} Schüler{#if c.effSize !== c.size} (eff. {c.effSize}){/if}
                        </span>
                    </div>
                    <div class="flex items-center gap-3 text-md-on-surface-variant shrink-0">
                        <div class="w-20 flex justify-end">
                            <span class="bg-md-primary-container/40 text-md-primary px-2 py-0.5 rounded text-[11px] font-bold flex items-center gap-0.5">
                                <span class="material-symbols-rounded text-[13px]">male</span> {c.mCount}
                                <span class="text-md-primary/30 font-normal">/</span>
                                <span class="material-symbols-rounded text-[13px]">female</span> {c.wCount}
                            </span>
                        </div>
                        <!-- Merkmalsspalten trägt nur der obere Zweig: BKU und Spanisch gibt es
                             in der Förderstufe nicht, die J5-Profile ebenso wenig. -->
                        <div class="{variante === 'R' && isJ5 ? 'flex-1' : 'w-32'} flex flex-wrap justify-end gap-1">
                            {#if variante === 'R'}
                                {#if isJ5}
                                    {#each Object.entries(c.customTagCounts) as [tag, count]}
                                        {#if (count as number) > 0}
                                            <span class="bg-slate-50 text-slate-800 border border-slate-200 px-2 py-0.5 rounded text-[10px] font-bold">{tag}: {count}</span>
                                        {/if}
                                    {/each}
                                {:else}
                                    <span class="px-2 py-0.5 rounded text-[10px] font-bold border {c.bkuCount > 15 ? 'bg-md-error-container text-md-on-error-container border-md-error/20 animate-pulse font-extrabold' : 'bg-purple-50 text-purple-800 border-purple-100'}">BKU: {c.bkuCount}</span>
                                {/if}
                            {/if}
                            {#if c.fspCount > 0}
                                <span class="bg-green-50 text-green-800 border border-green-100 px-2 py-0.5 rounded text-[10px] font-bold">FSP: {c.fspCount}</span>
                            {/if}
                        </div>
                        {#if variante === 'R'}
                            <div class="w-24 flex justify-end">
                                {#if !isJ5 && c.spanischCount > 0}
                                    <span class="bg-amber-50 text-amber-800 border border-amber-200 px-2 py-0.5 rounded text-[10px] font-bold">Spanisch: {c.spanischCount}</span>
                                {/if}
                            </div>
                        {/if}
                    </div>
                </div>
            {/each}
        </div>
        <div class="flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-md-on-surface-variant font-bold px-1 justify-between">
            <span>Klassengrößen-Spanne: <span class="text-md-on-surface font-extrabold">{stats.sizeDiff}</span> (effektiv: <span class="text-md-on-surface font-extrabold">{stats.effSizeDiff}</span>)</span>
            {#if variante === 'R' && !isJ5}
                <span>Spanisch-Spanne: <span class="text-md-on-surface font-extrabold">{stats.spanDiff}</span></span>
            {/if}
        </div>
    </div>
</div>
