<script lang="ts">
    import type { Klasse } from '../types';
    import { uiState, domainState } from '../state/index';
    import { ablageziel } from '../state/ziehen';
    import { profilKlassenRolle } from '../algorithm/klassen';
    import KlassenKopf from './KlassenKopf.svelte';
    import StudentCard from './StudentCard.svelte';
    import ProfilIcon from './ProfilIcon.svelte';

    let { klasse }: { klasse: Klasse } = $props();

    let bkuCount = $derived(klasse.mitglieder.filter(m => m.bku).length);
    let spanCount = $derived(klasse.mitglieder.filter(m => m.spanisch).length);
    let mCount = $derived(klasse.mitglieder.filter(m => m.geschlecht === 'M').length);
    let wCount = $derived(klasse.mitglieder.filter(m => m.geschlecht === 'W').length);
    let fspCount = $derived(klasse.mitglieder.filter(m => m.hasFSP).length);
    let isBkuWarning = $derived(bkuCount > 15);
    let effSize = $derived(domainState.getEffectiveSize(klasse));
    let sortedMitglieder = $derived(
        [...klasse.mitglieder].sort((a, b) => {
            const lastNameCompare = a.nachname.localeCompare(b.nachname, 'de');
            if (lastNameCompare !== 0) return lastNameCompare;
            return a.vorname.localeCompare(b.vorname, 'de');
        })
    );

    let isJ5 = $derived(domainState.selectedProfile?.id === 'j5');

    // Diese Klassen werden für ihr Musikprofil freigehalten und bleiben deshalb
    // kleiner als der Rest. Ohne Beschriftung wirkt das wie ein Verteilungsfehler.
    let profilRolle = $derived(profilKlassenRolle(klasse, domainState.selectedProfile?.id));
    let j5TagCounts = $derived.by(() => {
        if (!isJ5 || !domainState.selectedProfile?.tags) return [] as { tag: string; count: number }[];
        const tags = domainState.selectedProfile.tags as string[];
        const counts = klasse.mitglieder.reduce((acc, m) => {
            if (m.customTags) {
                for (const tag in m.customTags) {
                    if (m.customTags[tag]) {
                        acc[tag] = (acc[tag] || 0) + 1;
                    }
                }
            }
            return acc;
        }, {} as Record<string, number>);
        return tags.map((tag: string) => ({
            tag,
            count: counts[tag] || 0
        }));
    });

    let isDragOver = $state(false);
    let kompakt = $derived(uiState.boardAnsicht === 'kompakt');
</script>

<div 
    class="bg-md-surface-low rounded-md-medium p-4 flex flex-col gap-3 border-2 min-h-125 w-[90vw] sm:w-87.5 shrink-0 snap-start transition-all duration-200 {isDragOver ? 'border-md-primary bg-md-primary-container/20 shadow-md' : 'border-md-outline-variant/20'} {klasse.name === 'Unverteilt' ? 'print:hidden' : 'print:w-full print:block print:border-none print:shadow-none print:break-after-page print:min-h-0 print:p-0 print:bg-transparent'}"
    role="region"
    aria-label="Klasse {klasse.name}"
    {...ablageziel(() => klasse.name, an => isDragOver = an)}
>
    <div class="border-b border-md-outline-variant/20 pb-3">
        <KlassenKopf {klasse} />

        {#if profilRolle}
            <div
                class="flex items-center gap-1 mb-1.5 text-[11px] font-semibold text-md-primary bg-md-primary-container/30 border border-md-primary/15 rounded-md-full px-2 py-1 w-fit cursor-help"
                title="Diese Klasse wird für die {profilRolle} freigehalten. Nur Kinder mit diesem Profil werden ihr zugeteilt, deshalb bleibt sie meist kleiner als die übrigen Klassen."
            >
                <ProfilIcon rolle={profilRolle} />
                {profilRolle}
            </div>
        {/if}

        <div class="flex items-center gap-2 pb-1 text-md-on-surface-variant text-xs">
            <span class="flex items-center gap-0.5 font-semibold bg-md-primary-container/40 text-md-primary px-2 py-0.5 rounded-md-full">
                <span class="material-symbols-rounded text-[14px]">male</span>
                {mCount}
            </span>
            <span class="flex items-center gap-0.5 font-semibold bg-pink-50 text-pink-800 border border-pink-100 px-2 py-0.5 rounded-md-full">
                <span class="material-symbols-rounded text-[14px]">female</span>
                {wCount}
            </span>
        </div>

        <div class="flex flex-wrap gap-1 mt-1 text-[11px]">
            {#if isJ5}
                {#each j5TagCounts as { tag, count }}
                    {#if count > 0}
                        <span class="px-2 py-0.5 rounded-md-full font-medium bg-md-surface-high/50 text-md-on-surface-variant">
                            {tag}: {count}
                        </span>
                    {/if}
                {/each}
                {#if fspCount > 0}
                    <span class="px-2 py-0.5 bg-md-secondary-container/60 border border-md-secondary-container text-md-on-secondary-container rounded-md-full font-medium">
                        IB: {fspCount} (Eff: {effSize})
                    </span>
                {/if}
            {:else}
                {#if klasse.typ === 'R'}
                    <span class="px-2 py-0.5 rounded-md-full font-medium {isBkuWarning ? 'bg-md-error-container text-md-on-error-container font-bold border border-md-error/20' : 'bg-md-surface-high/50 text-md-on-surface-variant'}">
                        BKU: {bkuCount} (Max 15)
                    </span>
                {/if}
                {#if fspCount > 0}
                    <span class="px-2 py-0.5 bg-md-secondary-container/60 border border-md-secondary-container text-md-on-secondary-container rounded-md-full font-medium">
                        IB: {fspCount} (Eff: {effSize})
                    </span>
                {/if}
                {#if klasse.typ === 'R'}
                    <span class="px-2 py-0.5 rounded-md-full font-medium {Math.abs(spanCount - klasse.targetSpan) > 2 ? 'bg-amber-50 text-amber-800 border border-amber-200 font-bold' : 'bg-md-surface-high/50 text-md-on-surface-variant'}">
                        Spanisch: {spanCount} (Ziel: {klasse.targetSpan})
                    </span>
                {/if}
            {/if}
        </div>
    </div>

    <!-- In der kompakten Ansicht ist der Abstand zwischen den Zeilen kein Gestaltungs-
         mittel mehr, sondern nur noch Scrollweg: 8 Pixel je Kind sind bei dreissig
         Karten ein Viertel Bildschirm. -->
    <div class="flex flex-col flex-1 {kompakt ? 'gap-1' : 'gap-2'}">
        {#each sortedMitglieder as student (student.id)}
            <StudentCard {student} {kompakt} />
        {/each}
        
        {#if klasse.mitglieder.length === 0}
            <div class="text-md-on-surface-variant/50 text-center text-xs mt-8 border border-dashed border-md-outline-variant/40 p-6 rounded-md-medium bg-md-surface-low/30 italic">
                Schüler hier ablegen
            </div>
        {/if}
    </div>
</div>
