<script lang="ts">
    import type { Snippet } from 'svelte';
    import { fade, scale } from 'svelte/transition';

    /**
     * Die Grundform aller Fenster im Programm. Der Tastaturfokus bleibt darin, Esc und ein Klick daneben
     * schließen es, und danach steht der Fokus wieder dort, wo er vorher war.
     */
    let { titel, breite = 'max-w-md', zwingend = false, onZu, children, knoepfe }: {
        titel: string;
        /** Tailwind-Klasse für die größte Breite. */
        breite?: string;
        /** Verlangt eine Wahl: Esc und ein Klick daneben bewirken nichts. */
        zwingend?: boolean;
        onZu: () => void;
        children: Snippet;
        /** Unten rechts, die bestätigende zuletzt. */
        knoepfe: Snippet;
    } = $props();

    const id = $props.id();
    let kasten: HTMLElement;
    let daneben = false;

    function fokus(knoten: HTMLElement) {
        const vorher = document.activeElement as HTMLElement | null;
        kasten = knoten;
        (knoten.querySelector<HTMLElement>('[data-fokus]') ?? knoten).focus();
        return { destroy: () => vorher?.focus({ preventScroll: true }) };
    }

    function taste(e: KeyboardEvent) {
        if (e.key === 'Escape') {
            e.stopPropagation();
            if (!zwingend) onZu();
        }
        if (e.key !== 'Tab') return;
        const ziele = [...kasten.querySelectorAll<HTMLElement>('a[href], button, input, select')]
            .filter(x => !x.matches(':disabled') && x.offsetParent);
        const hier = document.activeElement;
        if (e.shiftKey ? hier === ziele[0] || hier === kasten : hier === ziele.at(-1)) {
            e.preventDefault();
            ziele.at(e.shiftKey ? -1 : 0)?.focus();
        }
    }
</script>

<!-- Es zählt, wo die Maus gedrückt wurde: Wer Text markiert und dabei aus dem Fenster rutscht, will es nicht schließen. -->
<div
    class="fixed inset-0 z-2000 flex items-center justify-center p-4 bg-black/32 print:hidden"
    role="presentation"
    transition:fade={{ duration: 120 }}
    onpointerdown={(e) => daneben = e.target === e.currentTarget}
    onclick={(e) => { if (daneben && e.target === e.currentTarget && !zwingend) onZu(); }}
>
    <div
        class="dialog {breite}" role={zwingend ? 'alertdialog' : 'dialog'} aria-modal="true" aria-labelledby={id} tabindex="-1"
        use:fokus transition:scale={{ start: 0.96, duration: 120 }} onkeydown={taste}
    >
        <h2 {id} class="px-6 pt-6 pb-2 text-headline-small">{titel}</h2>
        <div class="px-6 py-2 min-h-0 overflow-y-auto text-body-medium text-md-on-surface-variant">{@render children()}</div>
        <div class="flex flex-wrap items-center justify-end gap-2 px-6 pt-4 pb-6">{@render knoepfe()}</div>
    </div>
</div>
