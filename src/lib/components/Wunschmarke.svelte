<script module lang="ts">
    import type { Wunschstand } from '../algorithm/wunschstand';

    export const WUNSCHTEXT: Record<Wunschstand, string> = {
        erfuellt: 'erfüllt',
        offen: 'nicht erfüllt',
        unmoeglich: 'nicht möglich',
        unbekannt: 'Name unbekannt'
    };
</script>

<script lang="ts">
    /** Ein Wunsch als Zeichen. Die vier Stände unterscheiden sich in der Form, nicht nur in der Farbe. */
    let { stand }: { stand: Wunschstand } = $props();
</script>

{#if stand === 'erfuellt'}
    <span class="w-1.75 h-1.75 rounded-full bg-green-600 shrink-0"></span>
{:else if stand === 'offen'}
    <span class="w-1.75 h-1.75 rounded-full border border-md-on-surface-variant shrink-0"></span>
{:else if stand === 'unmoeglich'}
    <span class="w-1.75 h-px bg-md-outline shrink-0"></span>
{:else}
    <span class="w-1.75 text-center text-[11px] leading-none font-bold text-amber-800 shrink-0">?</span>
{/if}
