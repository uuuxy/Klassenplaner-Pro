<script lang="ts">
    import { uiState, domainState } from '../state/index';
    import { calculateWishStats } from '../state/stats.svelte';
    import { getEffectiveSize } from '../algorithm/klassen';

    // Kompakte Begleit-Analyse für den aktiven Schulzweig. Nutzt dieselben
    // Statistik-Funktionen wie die grosse Analyse-Ansicht - alle Werte sind
    // $derived und reagieren damit live auf jedes Ziehen und Neuverteilen.

    let typeStudents = $derived(domainState.rawStudentsData.filter(s => s.schulform === uiState.activeTab));
    let typeClasses = $derived(domainState.klassen.filter(k => k.typ === uiState.activeTab));

    let wish = $derived.by(() => calculateWishStats(typeStudents, domainState.schuelerNachName));

    let branchLabel = $derived.by(() => {
        const isJ5 = domainState.selectedProfile?.id === 'j5';
        return uiState.activeTab === 'R'
            ? (isJ5 ? 'Gymnasium' : 'Realschule')
            : (isJ5 ? 'Förderklasse' : 'Hauptschule');
    });

    let zeigtKurse = $derived(uiState.activeTab === 'R' && domainState.selectedProfile?.id !== 'j5');
</script>

<div class="bg-md-surface-lowest border border-md-outline-variant/30 rounded-md-medium p-4 flex flex-col gap-4 sticky top-4">
    <div class="flex items-center justify-between gap-2">
        <h2 class="text-sm font-bold text-md-on-surface m-0 font-google flex items-center gap-1.5">
            <span class="material-symbols-rounded text-[18px] text-md-primary">monitoring</span>
            Live-Analyse ({branchLabel})
        </h2>
        <button
            class="p-2 rounded-md-full hover:bg-md-surface-high/50 text-md-on-surface-variant transition-colors cursor-pointer flex items-center justify-center"
            onclick={() => uiState.showStatsPane = false}
            title="Live-Analyse schließen"
            aria-label="Live-Analyse schließen"
        >
            <span class="material-symbols-rounded text-[18px]">close</span>
        </button>
    </div>

    <!-- Erstwunsch-Quote als Leitkennzahl -->
    <div class="flex items-center gap-4 bg-md-surface-low rounded-md-small p-3">
        <div class="text-3xl font-extrabold text-md-primary font-google leading-none">{wish.w1Percent}%</div>
        <div class="text-[11px] text-md-on-surface-variant leading-snug">
            <strong class="text-md-on-surface">Erstwünsche erfüllt</strong><br>
            {wish.w1Fulfilled} von {wish.w1Total}
        </div>
    </div>

    <div class="grid grid-cols-3 gap-2 text-center">
        <div class="bg-md-surface-low rounded-md-small py-2 px-1">
            <div class="text-sm font-bold text-md-on-surface font-google">{wish.w2Fulfilled}/{wish.w2Total}</div>
            <div class="text-[10px] text-md-on-surface-variant uppercase tracking-wide">W2</div>
        </div>
        <div class="bg-md-surface-low rounded-md-small py-2 px-1">
            <div class="text-sm font-bold text-md-on-surface font-google">{wish.w3Fulfilled}/{wish.w3Total}</div>
            <div class="text-[10px] text-md-on-surface-variant uppercase tracking-wide">W3</div>
        </div>
        <div class="bg-md-surface-low rounded-md-small py-2 px-1">
            <div class="text-sm font-bold text-md-on-surface font-google">{wish.mutualFulfilled}/{wish.mutualTotal}</div>
            <div class="text-[10px] text-md-on-surface-variant uppercase tracking-wide" title="Gegenseitige Wünsche zusammen">Gegens.</div>
        </div>
    </div>

    <!-- Zufriedenheits-Verteilung (Anteile summieren auf exakt 100%) -->
    {#if wish.studentsWithWishes > 0}
        <div>
            <div class="flex h-2 rounded-md-full overflow-hidden bg-md-surface-low" role="img"
                 aria-label="Zufriedenheit: {wish.fullyPercent}% voll, {wish.partiallyPercent}% teilweise, {wish.unsatisfiedPercent}% nicht erfüllt">
                <div class="bg-green-600 transition-all duration-300" style="width: {wish.fullyPercent}%"></div>
                <div class="bg-amber-400 transition-all duration-300" style="width: {wish.partiallyPercent}%"></div>
                <div class="bg-md-error/70 transition-all duration-300" style="width: {wish.unsatisfiedPercent}%"></div>
            </div>
            <div class="flex justify-between text-[10px] text-md-on-surface-variant mt-1">
                <span>Voll: {wish.fullyPercent}%</span>
                <span>Teil: {wish.partiallyPercent}%</span>
                <span>Kein: {wish.unsatisfiedPercent}%</span>
            </div>
        </div>
    {/if}

    <!-- Konflikte: nur rot, wenn wirklich welche da sind -->
    <div class="flex items-center gap-2 text-xs font-semibold rounded-md-small px-3 py-2 {domainState.kennzahlen.konflikte > 0 ? 'bg-md-error-container text-md-on-error-container' : 'bg-md-surface-low text-md-on-surface-variant'}">
        <span class="material-symbols-rounded text-[16px]">{domainState.kennzahlen.konflikte > 0 ? 'error' : 'check_circle'}</span>
        {domainState.kennzahlen.konflikte > 0
            ? `${domainState.kennzahlen.konflikte} Trennungs-Konflikt${domainState.kennzahlen.konflikte > 1 ? 'e' : ''}`
            : 'Keine Trennungs-Konflikte'}
    </div>

    <!-- Klassen im Vergleich -->
    <div>
        <h3 class="text-[10px] uppercase tracking-wider font-bold text-md-on-surface-variant mb-2 font-google">Klassen</h3>
        <div class="flex flex-col gap-1.5">
            {#each typeClasses as k (k.name)}
                {@const eff = getEffectiveSize(k)}
                {@const mC = k.mitglieder.filter(m => m.geschlecht === 'M').length}
                {@const wC = k.mitglieder.filter(m => m.geschlecht === 'W').length}
                <div class="flex items-center justify-between gap-2 text-[11px] bg-md-surface-low rounded-md-small px-2.5 py-1.5">
                    <span class="font-bold text-md-on-surface font-google">{domainState.anzeigeName(k.name)}</span>
                    <span class="flex items-center gap-2 text-md-on-surface-variant">
                        <span class="font-semibold {eff > k.max ? 'text-md-error' : ''}" title="Effektive Belegung / Kapazität (IB zählt doppelt)">{eff}/{k.max}</span>
                        <span title="Jungen / Mädchen">♂{mC} ♀{wC}</span>
                        {#if zeigtKurse}
                            <span title="BKU / Spanisch">B{k.mitglieder.filter(m => m.bku).length} S{k.mitglieder.filter(m => m.spanisch).length}</span>
                        {/if}
                    </span>
                </div>
            {/each}
        </div>
    </div>

    <button
        class="border border-md-outline hover:bg-md-primary/5 text-md-primary font-semibold py-2 px-4 rounded-md-full transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-1.5 text-xs"
        onclick={() => uiState.currentView = 'dashboard'}
    >
        <span class="material-symbols-rounded text-[16px]">analytics</span>
        Vollständige Analyse
    </button>
</div>
