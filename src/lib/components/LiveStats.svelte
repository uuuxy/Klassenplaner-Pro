<script lang="ts">
    import { uiState, domainState } from '../state/index';
    import TrackStatsCard from './TrackStatsCard.svelte';

    /** Die Zahlen des gewählten Zweigs neben den Klassen. Sie ändern sich bei jedem Ziehen und Würfeln mit. */
    let zweig = $derived(domainState.selectedProfile?.id === 'j5'
        ? { R: 'Gymnasium', H: 'Förderklasse' }
        : { R: 'Realschule', H: 'Hauptschule' });
</script>

<TrackStatsCard typ={uiState.activeTab} name={zweig[uiState.activeTab]} klein />
