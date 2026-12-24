<script lang="ts">
    import { untrack } from 'svelte';
    import { domainState } from '../state/index';
    import Dialog from './Dialog.svelte';

    let { title, onClose, onConfirm }: { title: string, onClose: () => void, onConfirm: (keys: string[]) => void } = $props();

    // Alle verfügbaren Raw-Data-Schlüssel aus den Schülerdaten ermitteln.
    // Die Reihenfolge entspricht der Spaltenreihenfolge der importierten Tabelle
    // (Object.keys behält die Einfüge-/Header-Reihenfolge bei).
    let rawKeys = $derived.by(() => {
        const keys = new Set<string>();
        domainState.rawStudentsData.forEach(student => {
            if (student.rawData) {
                Object.keys(student.rawData).forEach(k => keys.add(k));
            }
        });
        return Array.from(keys);
    });

    // Basis-Schlüssel: Nachname/Vorname stecken bereits in den Rohdaten (in
    // Original-Reihenfolge), daher hier nur die berechnete neue Klasse anbieten,
    // um Dopplungen zu vermeiden. Legacy-Projekte ohne Rohdaten fallen auf die
    // klassischen Namensspalten zurück.
    let baseKeys = $derived(rawKeys.length === 0 ? ['Nachname', 'Vorname', 'Klasse_neu'] : ['Klasse_neu']);

    // Anfangs ist alles gewählt. Das muss schon vor dem ersten Zeichnen feststehen: Findet
    // `bind:checked` keinen Wert vor, trägt es überall „nicht gewählt“ ein.
    let selectedKeys = $state<Record<string, boolean>>(
        untrack(() => Object.fromEntries([...baseKeys, ...rawKeys].map(k => [k, true])))
    );

    let alleKeys = $derived([...baseKeys, ...rawKeys]);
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
            <span class="min-w-0 truncate">{key === 'Klasse_neu' ? 'Neue Klasse' : key}</span>
        </label>
    {/each}
    {#snippet knoepfe()}
        <button type="button" class="knopf" onclick={onClose}>Abbrechen</button>
        <button type="button" class="knopf voll" disabled={gewaehlt.length === 0} onclick={() => { onConfirm(gewaehlt); onClose(); }}>Exportieren</button>
    {/snippet}
</Dialog>
