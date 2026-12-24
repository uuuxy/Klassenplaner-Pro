<script lang="ts">
    import { domainState } from '../lib/state/index';
    import type { Mitarbeit } from './mitarbeit.svelte';

    /**
     * Der Rahmen um ein Kind, das gerade jemand anders in der Hand hat, in der Farbe dieser Person und
     * mit ihrem Namen. Liegt über der Zeile und lässt Klicks durch.
     */
    let { kind }: { kind: number } = $props();
    let zeichen = $derived((domainState.anschluss as Mitarbeit).zeichen.get(kind));
</script>

{#if zeichen}
    {#key zeichen}
        <span class="marke {zeichen.art} print:hidden" style="--person: var(--person-{zeichen.p % 8})">
            <span class="schild">{zeichen.text}</span>
        </span>
    {/key}
{/if}

<style>
    .marke {
        position: absolute;
        inset: 0;
        z-index: 5;
        pointer-events: none;
        border: 2px solid var(--person);
        /* Zeilen sind fast eckig, Karten rund. */
        border-radius: inherit;
    }

    /* Rechts: Links stünde das Schild auf dem Namen des nächsten Kindes. */
    .schild {
        position: absolute;
        top: 100%;
        right: 6px;
        max-width: calc(100% - 6px);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        padding: 2px 6px 3px;
        border-radius: 0 0 6px 6px;
        background: var(--person);
        color: var(--person-schrift);
        font-size: 11px;
        font-weight: 600;
        line-height: 1.1;
    }

    /* Unter der letzten Zeile einer Klasse ist kein Platz mehr, dort begänne die Tabelle zu scrollen. */
    :global(.zeile:last-child) > .marke .schild {
        top: auto;
        bottom: 100%;
        border-radius: 6px 6px 0 0;
    }

    /* Nur ausgewählt: ein dünner Rahmen, der Name erst beim Draufzeigen. Sonst wäre das Board voller Schilder. */
    .waehlt {
        border-width: 1px;
    }
    .waehlt .schild {
        display: none;
    }
    :global(:hover) > .waehlt .schild {
        display: block;
    }

    .zieht {
        background: color-mix(in srgb, var(--person) 14%, transparent);
    }

    /* Kurz kräftig, dann verblassen; nach vier Sekunden nimmt mitarbeit.svelte.ts die Marke weg. */
    .eben {
        animation: verblassen 4s ease-in forwards;
    }
    @keyframes verblassen {
        from { background: color-mix(in srgb, var(--person) 28%, transparent); }
        25% { background: color-mix(in srgb, var(--person) 12%, transparent); }
        80% { opacity: 1; }
        to { opacity: 0; }
    }
    @media (prefers-reduced-motion: reduce) {
        .eben { animation: none; }
    }
</style>
