<script lang="ts">
    import { tick, type Snippet } from 'svelte';
    import type { HTMLButtonAttributes } from 'svelte/elements';
    import { scale } from 'svelte/transition';
    import { wandere } from '../fokus';

    /**
     * Ein Menü, das an seinem Knopf hängt. Es verhält sich, wie m3.material.io/components/menus es verlangt: Beim
     * Öffnen steht der Fokus auf dem ersten Eintrag, Pfeiltasten, Pos1, Ende und Anfangsbuchstaben wandern. Eine Wahl,
     * Esc, Tab und ein Klick daneben schließen es, danach steht der Fokus wieder auf dem Knopf.
     */
    let { knopf, kopf, children, fuss }: {
        /** Was der Knopf bekommt, gehört ganz auf sein `<button>`: Damit öffnet er das Menü und ist als Menüknopf erkennbar. */
        knopf: Snippet<[HTMLButtonAttributes]>;
        /** Steht über den Einträgen und lässt sich nicht wählen. */
        kopf?: Snippet;
        /** Die Einträge (Menuepunkt.svelte), Gruppen mit `<hr>` getrennt. */
        children: Snippet;
        /** Steht unter den Einträgen und lässt sich nicht wählen. */
        fuss?: Snippet;
    } = $props();

    const id = $props.id();
    let offen = $state(false);
    let huelle: HTMLElement;
    let flaeche = $state<HTMLElement>();

    const punkte = () => [...huelle.querySelectorAll<HTMLElement>('[role=menuitem]')].filter(p => p.offsetParent);

    async function oeffne(erster = 0) {
        offen = true;
        await tick();
        // Er rollt dabei ins Bild: In einem niedrigen Fenster steht der letzte Eintrag sonst unterhalb.
        punkte().at(erster)?.focus();
    }

    function schliesse() {
        offen = false;
        huelle.querySelector('button')!.focus({ preventScroll: true });
    }

    function taste(e: KeyboardEvent) {
        if (!offen) {
            if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
            e.preventDefault();
            oeffne(e.key === 'ArrowDown' ? 0 : -1);
            return;
        }
        // Von hier aus geht der Browser selbst zum nächsten Knopf der Seite weiter.
        if (e.key === 'Tab') return schliesse();

        if (e.key === 'Escape') {
            e.stopPropagation();
            schliesse();
        } else if (e.key === 'ArrowDown') wandere(punkte(), 1);
        else if (e.key === 'ArrowUp') wandere(punkte(), -1);
        else if (e.key === 'Home') punkte()[0].focus();
        else if (e.key === 'End') punkte().at(-1)!.focus();
        // Einen Verweis öffnet der Browser nur mit der Eingabetaste.
        else if (e.key === ' ' && document.activeElement instanceof HTMLAnchorElement) document.activeElement.click();
        else if (e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey) {
            const alle = punkte();
            const hier = alle.indexOf(document.activeElement as HTMLElement) + 1;
            [...alle.slice(hier), ...alle.slice(0, hier)]
                .find(p => p.lastElementChild!.textContent.trim().toLowerCase().startsWith(e.key.toLowerCase()))?.focus();
        } else return;
        e.preventDefault();
    }

    /** Es bleibt ganz im Fenster: Unten wird es nur so lang, wie Platz ist, und ragte es links hinaus, rückt es nach rechts. */
    function passeEin() {
        if (!flaeche) return;
        const { right, bottom } = huelle.getBoundingClientRect();
        flaeche.style.setProperty('--oben', `${bottom}px`);
        flaeche.style.right = `${Math.min(0, right - flaeche.offsetWidth - 8)}px`;
    }
    $effect(passeEin);
</script>

<svelte:window onresize={passeEin} />

<div
    class="relative" bind:this={huelle} role="presentation" onkeydown={taste}
    onclick={(e) => { if ((e.target as Element).closest('[role=menuitem]:not([aria-disabled=true])')) schliesse(); }}
>
    {@render knopf({
        id: `${id}-knopf`,
        onclick: () => offen ? schliesse() : oeffne(),
        'aria-haspopup': 'menu',
        'aria-expanded': offen,
        'aria-controls': offen ? id : undefined
    })}
    {#if offen}
        <!-- Fängt den Klick daneben ab: Er soll nur schließen und nicht zugleich etwas anderes auslösen. -->
        <div class="fixed inset-0 z-10" role="presentation" onclick={schliesse}></div>
        <!-- Nimmt selbst den Fokus: Nach einem Klick auf den Vermerk oder einen Namen gälten die Tasten sonst nicht mehr dem Menü. -->
        <div class="menue origin-top-right" tabindex="-1" bind:this={flaeche} transition:scale={{ start: 0.95, duration: 100 }}>
            {@render kopf?.()}
            <div {id} role="menu" aria-labelledby="{id}-knopf">{@render children()}</div>
            {@render fuss?.()}
        </div>
    {/if}
</div>
