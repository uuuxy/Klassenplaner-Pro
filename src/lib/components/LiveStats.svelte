<script lang="ts">
    import { uiState, domainState } from '../state/index';
    import TrackStatsCard from './TrackStatsCard.svelte';
</script>

<!-- Die Zahlen des gewählten Zweigs neben den Klassen. Sie ändern sich bei jedem Ziehen und Würfeln mit. -->
<TrackStatsCard typ={uiState.activeTab} name={domainState.zweige[uiState.activeTab]} klein />
