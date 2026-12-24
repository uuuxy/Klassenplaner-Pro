<script lang="ts">
    import type { Klasse } from '../types';
    import { uiState } from '../state/index';
    import { ablageziel } from '../state/ziehen';
    import KlassenKopf from './KlassenKopf.svelte';
    import StudentCard from './StudentCard.svelte';

    let { klasse }: { klasse: Klasse } = $props();

    let sortiert = $derived([...klasse.mitglieder].sort((a, b) =>
        a.nachname.localeCompare(b.nachname, 'de') || a.vorname.localeCompare(b.vorname, 'de')));
    let zieltHierher = $state(false);
    let kompakt = $derived(uiState.boardAnsicht === 'kompakt');
</script>

<div
    class="flaeche w-[88vw] sm:w-85 shrink-0 snap-start min-h-125 p-3 {zieltHierher ? 'ring-2 ring-md-primary' : ''}"
    role="region"
    aria-label="Klasse {klasse.name}"
    {...ablageziel(() => klasse.name, an => zieltHierher = an)}
>
    <KlassenKopf {klasse} />
    <div class="flex flex-col {kompakt ? '' : 'gap-2'}">
        {#each sortiert as student (student.id)}
            <StudentCard {student} {kompakt} />
        {:else}
            <p class="mt-8 text-center text-md-on-surface-variant">Kinder hierher ziehen</p>
        {/each}
    </div>
</div>
