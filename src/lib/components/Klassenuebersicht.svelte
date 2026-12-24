<script lang="ts">
    import type { Klasse } from '../types';
    import { uiState, domainState } from '../state/index';
    import { ablageziel } from '../state/ziehen';
    import KlassenKopf from './KlassenKopf.svelte';
    import UebersichtSeite from './UebersichtSeite.svelte';
    import UebersichtZeile from './UebersichtZeile.svelte';

    /**
     * Alle Klassen eines Zweigs nebeneinander, eine Zeile je Kind.
     *
     * Die Karten zeigen jede Einzelheit zu jedem Kind, und genau deshalb sieht man nie die
     * ganze Einteilung. Hier ist es umgekehrt: Was man zum Vergleichen braucht, steht für
     * alle da, die Einzelheiten nur für das eine Kind, um das es gerade geht.
     */
    let { klassen }: { klassen: Klasse[] } = $props();

    let zielKlasse = $state<string | null>(null);
    let groessteKlasse = $derived(Math.max(1, ...klassen.map(k => k.mitglieder.length)));

    const sortiert = (k: Klasse) => [...k.mitglieder].sort((a, b) =>
        a.nachname.localeCompare(b.nachname, 'de') || a.vorname.localeCompare(b.vorname, 'de'));

    function tastatur(e: KeyboardEvent) {
        if (e.key === 'Escape' && !uiState.isEditorOpen) uiState.gewaehltId = null;
    }
</script>

<svelte:window onkeydown={tastatur} />

<div class="flex max-lg:flex-col gap-3 items-stretch lg:items-start {domainState.gewaehltesKind ? 'max-lg:pb-[55vh]' : ''}">
    <!-- Zeilenhöhe: so groß, wie es geht, ohne dass die größte Klasse aus dem Bild läuft.
         295px sind Kopfzeile, Werkzeugleiste in zwei Zeilen und Spaltenkopf. -->
    <div
        class="grid gap-2 flex-1 min-w-0 overflow-x-auto"
        style="grid-template-columns: repeat({klassen.length}, minmax(9.25rem, 1fr)); --zeilenhoehe: clamp(19px, calc((100vh - 295px) / {groessteKlasse}), 28px)"
    >
        {#each klassen as k (k.name)}
            <div
                role="region"
                aria-label="Klasse {domainState.anzeigeName(k.name)}"
                class="flaeche p-2 min-h-40 {zielKlasse === k.name ? 'ring-2 ring-inset ring-md-primary' : ''}"
                {...ablageziel(() => k.name, an => zielKlasse = an ? k.name : null)}
            >
                <KlassenKopf klasse={k} klein />
                {#each sortiert(k) as student (student.id)}
                    <UebersichtZeile {student} />
                {:else}
                    <p class="mt-6 text-center text-md-on-surface-variant">Kinder hierher ziehen</p>
                {/each}
            </div>
        {/each}
    </div>

    <UebersichtSeite />
</div>
