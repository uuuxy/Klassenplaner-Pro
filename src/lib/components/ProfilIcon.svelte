<script lang="ts">
    /**
     * Symbol für die Musikprofile am Spaltenkopf.
     *
     * Die Trompete ist von Hand gezeichnet, weil Material Symbols kein einziges
     * Instrument kennt – weder Blech noch Gitarre noch Schlagzeug. Geprüft in der
     * post-Tabelle der Schrift; die einzigen Musik-Icons sind Note, Klavier,
     * Notenliste und Mikrofon. Eine Note für die Bläserklasse wäre nichtssagend
     * gewesen, zumal die Singklasse daneben steht und dann dasselbe Bild trüge.
     *
     * Für die Singklasse reicht das Mikrofon aus der Schrift.
     */
    let { rolle }: { rolle: string } = $props();
</script>

{#if rolle === 'Bläserklasse'}
    <svg
        class="shrink-0"
        width="15" height="15" viewBox="0 0 24 24"
        fill="currentColor" aria-hidden="true"
    >
        <!-- Schallbecher rechts, Rohr, drei Ventile, Mundstück links -->
        <path d="M15.5 8.2 L21 4.6 a.9.9 0 0 1 1.4.75 v13.3 a.9.9 0 0 1-1.4.75 L15.5 15.8 z" />
        <rect x="5.4" y="9.6" width="10.6" height="4.8" rx="1.5" />
        <rect x="7.6" y="5.9" width="1.9" height="4.4" rx=".95" />
        <rect x="10.6" y="5.9" width="1.9" height="4.4" rx=".95" />
        <rect x="13.6" y="5.9" width="1.9" height="4.4" rx=".95" />
        <path d="M5.6 10.4 H3.4 a1.6 1.6 0 0 0 0 3.2 h2.2 z" />
        <circle cx="2.6" cy="12" r="1.9" />
    </svg>
{:else}
    <span aria-hidden="true" class="material-symbols-rounded text-[15px]">mic</span>
{/if}
