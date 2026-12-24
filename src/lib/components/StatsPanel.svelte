<script lang="ts">
    import { domainState } from '../state/index';
    import TrackStatsCard from './TrackStatsCard.svelte';
    import AnalysisWarnings from './AnalysisWarnings.svelte';

    let j5 = $derived(domainState.selectedProfile?.id === 'j5');
</script>

<main class="px-6 max-sm:px-4 pb-8 flex flex-col gap-3 print:block print:p-0">
    <h1 class="hidden print:block mb-3 text-title-large">Auswertung für Jahrgang {j5 ? 5 : 7}</h1>
    <div class="grid grid-cols-1 lg:grid-cols-2 gap-3 items-start print:block">
        <TrackStatsCard typ="R" name={j5 ? 'Gymnasium' : 'Realschule'} />
        <TrackStatsCard typ="H" name={j5 ? 'Förderklasse' : 'Hauptschule'} />
    </div>
    <AnalysisWarnings />
</main>
