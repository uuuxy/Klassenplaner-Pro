<script module lang="ts">
    export const karte = 'bg-md-surface-lowest border border-md-outline-variant/30 rounded-md-large shadow-md';
    export const feld = 'block w-full mt-1.5 px-4 py-2.5 rounded-md-small border border-md-outline bg-md-surface-lowest text-md-on-surface text-sm font-normal outline-none focus:border-md-primary focus:ring-1 focus:ring-md-primary';
    export const knopf = 'bg-md-primary text-md-on-primary border-0 font-semibold py-2.5 px-6 rounded-md-full shadow-sm hover:shadow-md transition-all cursor-pointer text-sm disabled:opacity-50 inline-flex items-center justify-center gap-2';
    export const leiserKnopf = 'bg-transparent text-md-primary border-0 font-semibold py-2 px-4 rounded-md-full hover:bg-md-primary/5 transition-colors cursor-pointer text-sm';
</script>

<script lang="ts">
    import type { Snippet } from 'svelte';
    import Herkunft from '../lib/components/Herkunft.svelte';
    import ThemeSchalter from '../lib/components/ThemeSchalter.svelte';
    import { meldeAb, sitzung } from './sitzung.svelte';

    /** Kopfzeile und Ränder aller Seiten außerhalb des Plans, wie auf der Startseite des Programms. */
    let { children }: { children: Snippet } = $props();
</script>

<!-- Die Seite selbst hat oben und unten 20 Pixel Rand. Ohne den Abzug stünde immer ein Rollbalken da. -->
<main class="max-w-450 mx-auto min-h-[calc(100vh-40px)] px-4 flex flex-col">
    <header class="flex flex-wrap justify-between items-center gap-x-4 gap-y-2 mb-10 border-b border-md-outline-variant/30 pb-4 pt-4">
        <h1 class="m-0 text-2xl max-sm:text-xl font-bold tracking-tight font-google">
            <a class="no-underline text-md-primary" href="/">Klassenplaner <span class="text-md-secondary font-medium">Pro</span></a>
            {#if sitzung.start?.schule}<span class="ml-3 text-sm font-normal tracking-normal text-md-on-surface-variant">{sitzung.start.schule}</span>{/if}
        </h1>
        <div class="flex items-center sm:gap-2 text-sm text-md-on-surface-variant">
            {#if sitzung.ich}
                <span class="max-sm:hidden">{sitzung.ich.name}</span>
                <button type="button" class="{leiserKnopf} max-sm:px-2" onclick={meldeAb}>Abmelden</button>
            {/if}
            <ThemeSchalter />
        </div>
    </header>
    <div class="flex-1">{@render children()}</div>
    <footer class="mt-10 text-center"><Herkunft /></footer>
</main>
