<script lang="ts">
    import type { Snippet } from 'svelte';

    /** Die Leiste oben auf jeder Seite: links das Programm, in der Mitte die Seite, rechts was überall gilt. */
    let { zusatz = '', ziel = '', children, rechts }: {
        /** Kleine Zeile unter dem Namen: Jahrgang oder Schule. */
        zusatz?: string;
        /** Wohin der Name führt. Leer = nirgends. */
        ziel?: string;
        children?: Snippet;
        rechts: Snippet;
    } = $props();
</script>

<header class="flex flex-wrap items-center gap-x-4 gap-y-2 min-h-16 px-6 max-sm:px-4 py-2 print:hidden">
    <svelte:element this={ziel ? 'a' : 'div'} href={ziel || undefined} class="flex items-center gap-3 no-underline text-md-on-surface sm:mr-2">
        <span aria-hidden="true" class="material-symbols-rounded text-[32px] text-md-primary max-sm:hidden">school</span>
        <div>
            <h1 class="text-title-large max-sm:text-title-medium whitespace-nowrap">Klassenplaner Pro</h1>
            {#if zusatz}<p class="text-label-medium text-md-on-surface-variant">{zusatz}</p>{/if}
        </div>
    </svelte:element>
    <!-- Am Handy eine Zeile tiefer: Name und Zeichen füllen die erste. -->
    <div class="contents max-sm:flex max-sm:flex-col max-sm:gap-2 max-sm:order-1 max-sm:basis-full empty:hidden">{@render children?.()}</div>
    <div class="ml-auto flex items-center gap-1">{@render rechts()}</div>
</header>
