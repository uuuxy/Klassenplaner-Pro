<script lang="ts">
    import { uiState } from '../state/index';

    /** Ein Knopf, der zwischen hellem und dunklem Schema wechselt. */
    let titel = $derived(uiState.dunkel ? 'Helles Schema' : 'Dunkles Schema');
</script>

<button type="button" class="symbolknopf print:hidden" onclick={() => uiState.setzeDunkel(!uiState.dunkel)} title={titel} aria-label={titel}>
    <span aria-hidden="true" class="material-symbols-rounded">{uiState.dunkel ? 'light_mode' : 'dark_mode'}</span>
</button>
