<script lang="ts">
    import { domainState } from '../state/index';
    import { calculateWishStats, calculateClassStats } from '../state/stats.svelte.js';
    import { sammleWarnungen } from '../state/warnungen.svelte';
    import TrackStatsCard from './TrackStatsCard.svelte';
    import AnalysisWarnings from './AnalysisWarnings.svelte';

    let trackNames = $derived.by(() => {
        const isJ5 = domainState.selectedProfile?.id === 'j5';
        return {
            R: isJ5 ? 'Gymnasium' : 'Realschule',
            H: isJ5 ? 'Förderklasse' : 'Hauptschule'
        };
    });

    let isJ5 = $derived(domainState.selectedProfile?.id === 'j5');

    // Hilfsfunktion zur Berechnung aller Statistiken für eine bestimmte Schulform
    function getStatsFor(type: 'R' | 'H') {
        const typeStudents = domainState.rawStudentsData.filter(s => s.schulform === type);
        const typeClasses = domainState.klassen.filter(k => k.typ === type);

        const wishStats = calculateWishStats(typeStudents, domainState.schuelerNachName);
        const classStats = calculateClassStats(typeClasses);

        return {
            totalStudents: typeStudents.length,
            ...wishStats,
            ...classStats
        };
    }

    // Reaktive Statistiken per Schulform
    let rStats = $derived(getStatsFor('R'));
    let hStats = $derived(getStatsFor('H'));

    let warnungen = $derived(sammleWarnungen());

    let totalIssues = $derived(
        warnungen.separationConflicts.length +
        warnungen.typoWarnings.length +
        warnungen.ambiguityWarnings.length +
        warnungen.trackWarnings.length +
        warnungen.contradictionWarnings.length +
        warnungen.selbstwunschWarnings.length +
        warnungen.overloadWarnings.length +
        warnungen.emptyClassWarnings.length +
        warnungen.profilWarnungen.length +
        warnungen.kapazitaetsbedarf.length +
        warnungen.schwebendStudents.length +
        (warnungen.geratenesGeschlecht.length > 0 ? 1 : 0) +
        (!isJ5 && rStats.maxBku > 15 ? 1 : 0) +
        (!isJ5 && domainState.klassen.some(k => k.typ === 'R') && rStats.spanDiff > 2 ? 1 : 0)
    );
</script>

<div class="bg-md-surface-lowest rounded-md-large shadow-sm border border-md-outline-variant/30 mt-4 overflow-hidden">
    <!-- Header (Static dashboard header) -->
    <div class="w-full px-6 py-4 flex items-center justify-between bg-md-surface-low border-b border-md-outline-variant/30">
        <div class="flex items-center gap-3">
            <span class="material-symbols-rounded text-md-primary text-[24px]">analytics</span>
            <div>
                <h3 class="font-bold text-md-on-surface text-sm sm:text-base m-0 flex items-center gap-2 font-google">
                    Analyse & Auswertungen
                    {#if totalIssues > 0}
                        <span class="bg-amber-100 text-amber-900 text-xs font-semibold px-2 py-0.5 rounded-md-full border border-amber-200">
                            {totalIssues} Hinweis{totalIssues > 1 ? 'se' : ''}
                        </span>
                    {:else if domainState.isDataLoaded}
                        <span class="bg-green-100 text-green-900 text-xs font-semibold px-2 py-0.5 rounded-md-full border border-green-200">
                            Optimaler Zustand
                        </span>
                    {/if}
                </h3>
                <p class="text-xs text-md-on-surface-variant m-0 mt-0.5">
                    Erfolgskontrolle der Wunschpartner-Zuweisung und Klassen-Kennzahlen im Direktvergleich
                </p>
            </div>
        </div>

        <div class="flex items-center gap-6">
            <div class="hidden md:flex gap-4 text-xs font-bold text-md-on-surface-variant">
                <div>{trackNames.R} W1: <span class="text-md-primary font-extrabold">{rStats.w1Percent}%</span></div>
                <div class="border-l border-md-outline-variant/30"></div>
                <div>{trackNames.H} W1: <span class="text-green-700 font-extrabold">{hStats.w1Percent}%</span></div>
                {#if warnungen.separationConflicts.length > 0}
                    <div class="border-l border-md-outline-variant/30"></div>
                    <div class="text-md-error font-bold flex items-center gap-1">
                        <span class="material-symbols-rounded text-[14px]">block</span>
                        {warnungen.separationConflicts.length} Konflikt{warnungen.separationConflicts.length > 1 ? 'e' : ''}
                    </div>
                {/if}
            </div>
        </div>
    </div>

    <div class="p-6 space-y-6 animate-in fade-in duration-200">
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-8">
            <TrackStatsCard stats={rStats} name={trackNames.R} variante="R" {isJ5} />
            <TrackStatsCard stats={hStats} name={trackNames.H} variante="H" {isJ5} />
        </div>

        <AnalysisWarnings {warnungen} {rStats} {isJ5} {trackNames} />
    </div>
</div>
