<script lang="ts">
    import { untrack } from 'svelte';
    import { NEUE_KLASSE, spaltenDerListe } from '../ausgabe';
    import Dialog from './Dialog.svelte';

    let { title, onClose, onConfirm }: { title: string, onClose: () => void, onConfirm: (keys: string[]) => void } = $props();

    let alleKeys = $derived([NEUE_KLASSE, ...spaltenDerListe()]);

    // Anfangs ist alles gewählt. Das muss schon vor dem ersten Zeichnen feststehen: Findet
    // `bind:checked` keinen Wert vor, trägt es überall „nicht gewählt“ ein.
    let selectedKeys = $state<Record<string, boolean>>(
        untrack(() => Object.fromEntries(alleKeys.map(k => [k, true])))
    );

    let gewaehlt = $derived(alleKeys.filter(k => selectedKeys[k]));

    function waehleAlle(an: boolean) {
        for (const k of alleKeys) selectedKeys[k] = an;
    }
</script>

<Dialog titel={title} onZu={onClose}>
    <label class="flex items-center gap-4 min-h-11 border-b border-md-outline-variant text-body-large text-md-on-surface cursor-pointer">
        <input
            type="checkbox" class="haken" checked={gewaehlt.length === alleKeys.length}
            indeterminate={gewaehlt.length > 0 && gewaehlt.length < alleKeys.length}
            onchange={(e) => waehleAlle(e.currentTarget.checked)}
        >Alle Spalten
    </label>
    {#each alleKeys as key (key)}
        <label class="flex items-center gap-4 min-h-10 text-body-large text-md-on-surface cursor-pointer">
            <input type="checkbox" class="haken" bind:checked={selectedKeys[key]}>
            <span class="min-w-0 truncate">{key === NEUE_KLASSE ? 'Neue Klasse' : key}</span>
        </label>
    {/each}
    {#snippet knoepfe()}
        <button type="button" class="knopf" onclick={onClose}>Abbrechen</button>
        <button type="button" class="knopf voll" disabled={gewaehlt.length === 0} onclick={() => { onConfirm(gewaehlt); onClose(); }}>Exportieren</button>
    {/snippet}
</Dialog>
