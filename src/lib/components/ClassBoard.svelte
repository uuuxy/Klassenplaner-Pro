<script lang="ts">
    import { uiState, domainState } from '../state/index';
    import type { Klasse, Student } from '../types';
    import ClassColumn from './ClassColumn.svelte';
    import Klassenuebersicht from './Klassenuebersicht.svelte';

    let boardEl = $state<HTMLDivElement>();

    // Eine Spaltenbreite (350px) plus Abstand (24px).
    const SPALTENSCHRITT = 374;

    function scrolle(richtung: 'left' | 'right') {
        boardEl?.scrollBy({ left: richtung === 'left' ? -SPALTENSCHRITT : SPALTENSCHRITT, behavior: 'smooth' });
    }

    let zweig = $derived(uiState.activeTab);

    let unverteilt = $derived(
        domainState.rawStudentsData.filter(
            s => s.zugewiesenZu === null && (s.schulform === zweig || s.schulform === 'schwebend')
        )
    );

    let klassen = $derived(domainState.klassen.filter(k => k.typ === zweig));

    // Die Sammelspalte für noch nicht zugewiesene Kinder ist keine echte Klasse und
    // steht deshalb nicht im Zustand, sondern wird hier gebildet.
    let sammelspalte = $derived<Klasse>({
        name: 'Unverteilt',
        typ: zweig,
        max: 99,
        targetSpan: 0,
        mitglieder: unverteilt as Student[]
    });

    // Passt das Board in die Breite, braucht niemand Pfeile.
    let ueberlaeuft = $state(false);
    $effect(() => {
        const el = boardEl;
        // klassen/zweig mitlesen, damit nach jeder Änderung neu gemessen wird.
        klassen.length; zweig; unverteilt.length;
        if (!el) return;
        const messen = () => (ueberlaeuft = el.scrollWidth > el.clientWidth + 1);
        messen();
        const beobachter = new ResizeObserver(messen);
        beobachter.observe(el);
        return () => beobachter.disconnect();
    });

    /** Alle Spalten; die Sammelspalte nur, wenn jemand darin steht. */
    let spalten = $derived(unverteilt.length > 0 ? [sammelspalte, ...klassen] : klassen);
</script>

{#if uiState.boardAnsicht === 'uebersicht'}
    <Klassenuebersicht klassen={spalten} />
{:else}
    <div class="relative">
        <!--
            Die Pfeile hängen in einem mitlaufenden Streifen statt mittig im Board.
            Bei einem vollen Jahrgang ist das Board mehrere tausend Pixel hoch; mittig
            positioniert lagen sie rund 3.500 Pixel unterhalb des Bildschirms und waren
            damit unerreichbar - genau wie die waagerechte Bildlaufleiste ganz unten.
            Der Streifen ist null Pixel hoch und nimmt keine Klicks an, nur die Pfeile
            selbst tun das.
        -->
        {#if ueberlaeuft}
            <div class="sticky top-1/2 z-30 h-0 pointer-events-none print:hidden">
                <button
                    onclick={() => scrolle('left')}
                    class="pointer-events-auto absolute left-3 -translate-y-1/2 bg-white/95 hover:bg-md-primary hover:text-white text-md-primary shadow-md border border-md-outline-variant/30 rounded-full w-10 h-10 flex items-center justify-center cursor-pointer transition-all hover:scale-105 active:scale-95"
                    aria-label="Nach links scrollen"
                >
                    <span class="material-symbols-rounded text-[24px]">chevron_left</span>
                </button>
                <button
                    onclick={() => scrolle('right')}
                    class="pointer-events-auto absolute right-3 -translate-y-1/2 bg-white/95 hover:bg-md-primary hover:text-white text-md-primary shadow-md border border-md-outline-variant/30 rounded-full w-10 h-10 flex items-center justify-center cursor-pointer transition-all hover:scale-105 active:scale-95"
                    aria-label="Nach rechts scrollen"
                >
                    <span class="material-symbols-rounded text-[24px]">chevron_right</span>
                </button>
            </div>
        {/if}

        <div
            bind:this={boardEl}
            class="flex flex-row flex-nowrap gap-6 overflow-x-auto pb-4 mt-4 snap-x scroll-smooth print:block print:overflow-x-visible"
        >
            {#each spalten as klasse (klasse.name)}
                <ClassColumn {klasse} />
            {/each}
        </div>
    </div>
{/if}
