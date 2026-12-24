<script lang="ts">
    import type { Snippet } from 'svelte';
    import { scale } from 'svelte/transition';

    /** Ein Menü, das an seinem Knopf hängt. Die Wahl eines Eintrags, ein Klick daneben oder Esc schließt es. */
    let { knopf, children }: {
        /** Bekommt `offen` für aria-expanded und die Funktion zum Umschalten. */
        knopf: Snippet<[boolean, () => void]>;
        children: Snippet;
    } = $props();

    let offen = $state(false);
    let huelle: HTMLElement;

    function taste(e: KeyboardEvent) {
        if (!offen) return;
        if (e.key === 'Escape') {
            e.stopPropagation();
            offen = false;
            huelle.querySelector('button')?.focus();
        }
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
        e.preventDefault();
        const punkte = [...huelle.querySelectorAll<HTMLElement>('.menuepunkt:not(:disabled)')];
        const hier = punkte.indexOf(document.activeElement as HTMLElement);
        const ziel = e.key === 'ArrowDown' ? hier + 1 : hier < 0 ? -1 : hier - 1;
        punkte.at(ziel % punkte.length)?.focus();
    }
</script>

<div class="relative" bind:this={huelle} role="presentation" onkeydown={taste}>
    {@render knopf(offen, () => offen = !offen)}
    {#if offen}
        <button type="button" class="fixed inset-0 z-10 cursor-default" onclick={() => offen = false} aria-label="Menü schließen" tabindex="-1"></button>
        <div
            class="menue origin-top-right" role="presentation" transition:scale={{ start: 0.95, duration: 100 }}
            onclick={(e) => { if ((e.target as Element).closest('.menuepunkt')) offen = false; }}
        >{@render children()}</div>
    {/if}
</div>
