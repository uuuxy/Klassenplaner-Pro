<script lang="ts">
    import type { Snippet } from 'svelte';
    import { wandere } from '../fokus';

    /** Eines aus mehreren: zusammenhängende Knöpfe, der gewählte trägt `aria-pressed`. Tab und Pfeiltasten wandern. */
    let { name, class: klasse = '', children }: { name: string; class?: string; children: Snippet } = $props();

    function taste(e: KeyboardEvent & { currentTarget: HTMLElement }) {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault();
        wandere([...e.currentTarget.querySelectorAll('button')], e.key === 'ArrowRight' ? 1 : -1);
    }
</script>

<!-- Die Tasten kommen von den Knöpfen darin, die Gruppe selbst bekommt nie den Fokus. -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div class="gruppe {klasse}" role="group" aria-label={name} onkeydown={taste}>{@render children()}</div>
