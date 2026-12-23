<script lang="ts">
    import type { Klasse } from '../types';
    import { uiState, domainState } from '../state/index';
    import { ablageziel } from '../state/ziehen';
    import { MAX_BKU_PER_CLASS } from '../types';
    import { profilKlassenRolle } from '../algorithm/klassen';
    import KlassenKopf from './KlassenKopf.svelte';
    import ProfilIcon from './ProfilIcon.svelte';
    import UebersichtSeite from './UebersichtSeite.svelte';
    import UebersichtZeile from './UebersichtZeile.svelte';

    /**
     * Alle Klassen eines Zweigs nebeneinander, eine Zeile je Kind.
     *
     * Die Karten zeigen jede Einzelheit zu jedem Kind, und genau deshalb sieht man nie die
     * ganze Einteilung. Hier ist es umgekehrt: Was man zum Vergleichen braucht, steht für
     * alle da, die Einzelheiten nur für das eine Kind, um das es gerade geht.
     */
    let { klassen }: { klassen: Klasse[] } = $props();

    let zielKlasse = $state<string | null>(null);
    let zeigtKurse = $derived(uiState.activeTab === 'R' && domainState.selectedProfile?.id !== 'j5');
    let groessteKlasse = $derived(Math.max(1, ...klassen.map(k => k.mitglieder.length)));

    const zaehle = (k: Klasse, passt: (s: Klasse['mitglieder'][number]) => boolean) => k.mitglieder.filter(passt).length;
    const sortiert = (k: Klasse) => [...k.mitglieder].sort((a, b) =>
        a.nachname.localeCompare(b.nachname, 'de') || a.vorname.localeCompare(b.vorname, 'de'));

    function tastatur(e: KeyboardEvent) {
        if (e.key === 'Escape' && !uiState.isEditorOpen) uiState.gewaehltId = null;
    }
</script>

<svelte:window onkeydown={tastatur} />

<div class="flex max-lg:flex-col gap-3 items-stretch lg:items-start mt-3 {domainState.gewaehltesKind ? 'max-lg:pb-[55vh]' : ''}">
    <!-- Zeilenhöhe: so gross, wie es geht, ohne dass die grösste Klasse aus dem Bild läuft.
         290px sind Kopfzeile, Werkzeugleiste und Spaltenkopf. -->
    <div
        class="grid gap-2 flex-1 min-w-0 overflow-x-auto pb-1"
        style="grid-template-columns: repeat({klassen.length}, minmax(8.75rem, 1fr)); --zeilenhoehe: clamp(19px, calc((100vh - 290px) / {groessteKlasse}), 28px)"
    >
        {#each klassen as k (k.name)}
            {@const jungen = zaehle(k, s => s.geschlecht === 'M')}
            {@const maedchen = zaehle(k, s => s.geschlecht === 'W')}
            {@const ohne = zaehle(k, s => domainState.istOhneWunsch(s))}
            {@const bku = zaehle(k, s => s.bku)}
            {@const spanisch = zaehle(k, s => s.spanisch)}
            {@const rolle = profilKlassenRolle(k, domainState.selectedProfile?.id)}
            <div
                role="region"
                aria-label="Klasse {domainState.anzeigeName(k.name)}"
                class="rounded-md-small border-2 p-1.5 min-h-40 transition-colors {zielKlasse === k.name ? 'border-md-primary bg-md-primary-container/20' : 'border-md-outline-variant/20 bg-md-surface-low'}"
                {...ablageziel(() => k.name, an => zielKlasse = an ? k.name : null)}
            >
                <div class="px-1 mb-1.5">
                    <KlassenKopf klasse={k} klein />
                    <div class="flex h-1 rounded-md-full overflow-hidden my-1 bg-md-surface-high" role="img" aria-label="{jungen} Jungen, {maedchen} Mädchen">
                        <div class="bg-md-primary" style="width: {100 * jungen / Math.max(1, k.mitglieder.length)}%"></div>
                        <div class="bg-pink-700" style="width: {100 * maedchen / Math.max(1, k.mitglieder.length)}%"></div>
                    </div>
                    <div class="flex flex-wrap justify-between gap-x-2 text-[11px] text-md-on-surface-variant">
                        <span title="{jungen} Jungen, {maedchen} Mädchen">{jungen} J · {maedchen} M</span>
                        {#if ohne > 0}
                            <span class="text-amber-800 font-semibold" title="Kinder ohne eines ihrer Wunschkinder">{ohne} ohne Wunsch</span>
                        {/if}
                    </div>
                    {#if rolle}
                        <div
                            class="flex items-center gap-1 text-[11px] font-semibold text-md-primary"
                            title="Für die {rolle} freigehalten. Nur Kinder mit diesem Profil werden ihr zugeteilt, deshalb bleibt sie meist kleiner."
                        ><ProfilIcon {rolle} />{rolle}</div>
                    {/if}
                    {#if zeigtKurse && k.name !== 'Unverteilt'}
                        <div class="flex justify-between text-[11px] text-md-on-surface-variant">
                            <span class={bku > MAX_BKU_PER_CLASS ? 'text-md-error font-semibold' : ''} title="Bekenntnisunterricht, höchstens {MAX_BKU_PER_CLASS}">BKU {bku}</span>
                            <span class={Math.abs(spanisch - k.targetSpan) > 2 ? 'text-amber-800 font-semibold' : ''} title="Spanisch, Ziel {k.targetSpan}">Spanisch {spanisch}</span>
                        </div>
                    {/if}
                </div>
                {#each sortiert(k) as student (student.id)}
                    <UebersichtZeile {student} />
                {:else}
                    <p class="m-0 mt-6 text-center text-xs text-md-on-surface-variant">Schüler hier ablegen</p>
                {/each}
            </div>
        {/each}
    </div>

    <UebersichtSeite />
</div>
