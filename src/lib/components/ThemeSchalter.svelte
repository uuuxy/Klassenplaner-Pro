<script lang="ts">
    import { uiState } from '../state/index';

    /** Ein Knopf, der zwischen hellem und dunklem Schema wechselt. */
    let titel = $derived(uiState.dunkel ? 'Helles Schema' : 'Dunkles Schema');
</script>

<button
    type="button"
    onclick={() => uiState.setzeDunkel(!uiState.dunkel)}
    class="w-9 h-9 rounded-md-full flex items-center justify-center text-md-on-surface-variant hover:bg-md-surface-low hover:text-md-on-surface transition-colors border-0 bg-transparent cursor-pointer print:hidden"
    title={titel}
    aria-label={titel}
    aria-pressed={uiState.dunkel}
>
    <span class="material-symbols-rounded text-[20px]">{uiState.dunkel ? 'light_mode' : 'dark_mode'}</span>
</button>
