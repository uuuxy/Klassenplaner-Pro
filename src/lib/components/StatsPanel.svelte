<script lang="ts">
    import { jahrgang } from '../profile';
    import { domainState } from '../state/index';
    import TrackStatsCard from './TrackStatsCard.svelte';
    import AnalysisWarnings from './AnalysisWarnings.svelte';

</script>

<main class="px-6 max-sm:px-4 pb-8 flex flex-col gap-3 print:block print:p-0">
    <h1 class="hidden print:block mb-3 text-title-large">Auswertung für {jahrgang(domainState.selectedProfile?.id)}</h1>
    <div class="grid grid-cols-1 lg:grid-cols-2 gap-3 items-start print:block">
        <TrackStatsCard typ="R" name={domainState.zweige.R} />
        <TrackStatsCard typ="H" name={domainState.zweige.H} />
    </div>
    <AnalysisWarnings />
</main>
