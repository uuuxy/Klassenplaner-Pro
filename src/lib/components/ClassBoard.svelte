<script lang="ts">
    import { uiState, domainState } from '../state/index';
    import type { Klasse, Student } from '../types';
    import ClassColumn from './ClassColumn.svelte';
    import Klassenuebersicht from './Klassenuebersicht.svelte';

    let boardEl = $state<HTMLDivElement>();

    // Eine Spaltenbreite (340px) plus Abstand (12px).
    const SPALTENSCHRITT = 352;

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
            <div class="sticky top-1/2 z-30 h-0 pointer-events-none">
                <!-- Die Namen der Zeichen stehen ausgeschrieben da: Der Zuschnitt der Schrift sucht im Quelltext nach ihnen. -->
                {#each [['left', 'left-2', 'chevron_left', 'Nach links'], ['right', 'right-2', 'chevron_right', 'Nach rechts']] as const as [richtung, platz, icon, text] (richtung)}
                    <button
                        type="button"
                        class="symbolknopf absolute {platz} -translate-y-1/2 pointer-events-auto bg-md-surface-high drop-shadow-md"
                        onclick={() => scrolle(richtung)} aria-label={text} title={text}
                    >
                        <span aria-hidden="true" class="material-symbols-rounded">{icon}</span>
                    </button>
                {/each}
            </div>
        {/if}

        <div bind:this={boardEl} class="flex gap-3 overflow-x-auto pb-2 snap-x scroll-smooth">
            {#each spalten as klasse (klasse.name)}
                <ClassColumn {klasse} />
            {/each}
        </div>
    </div>
{/if}
