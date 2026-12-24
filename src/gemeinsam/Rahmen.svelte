<script lang="ts">
    import type { Snippet } from 'svelte';
    import Herkunft from '../lib/components/Herkunft.svelte';
    import Kopfleiste from '../lib/components/Kopfleiste.svelte';
    import ThemeSchalter from '../lib/components/ThemeSchalter.svelte';
    import Abmelden from './Abmelden.svelte';
    import { sitzung } from './sitzung.svelte';

    /** Kopfzeile und Ränder aller Seiten außerhalb des Plans, wie auf der Startseite des Programms. */
    let { children }: { children: Snippet } = $props();
</script>

<Kopfleiste ziel="/" zusatz={sitzung.start?.schule ?? ''}>
    {#snippet rechts()}
        {#if sitzung.ich}
            <span class="max-sm:hidden px-2 text-md-on-surface-variant">{sitzung.ich.name}</span>
            <Abmelden />
        {/if}
        <ThemeSchalter />
    {/snippet}
</Kopfleiste>
<main class="min-h-[calc(100dvh-4rem)] px-6 max-sm:px-4 pb-6 flex flex-col">
    <div class="flex-1">{@render children()}</div>
    <div class="mt-10 text-center"><Herkunft /></div>
</main>
