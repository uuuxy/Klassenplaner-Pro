<script lang="ts">
    import type { Klasse } from '../types';
    import { domainState } from '../state/index';
    import { getEffectiveSize, istUeberfuellt } from '../algorithm/klassen';

    /**
     * Name, Belegung und Schloss einer Klasse: für die breiten Spalten und, mit `klein`,
     * für die schmalen der Übersicht.
     */
    let { klasse, klein = false }: { klasse: Klasse; klein?: boolean } = $props();

    // Die Sammelspalte für noch nicht verteilte Kinder ist keine Klasse: Sie hat weder
    // Kapazität noch Schloss, und umbenennen lässt sie sich auch nicht.
    let istKlasse = $derived(klasse.name !== 'Unverteilt');
    let aenderbar = $derived(istKlasse && domainState.darfEinteilen);

    // Umbenennen direkt in der Kopfzeile. Der Schlüssel (05G1) bleibt bestehen
    // und wird klein darunter gezeigt, sobald ein eigener Name vergeben ist –
    // die Profilklassen-Regel hängt am Schlüssel, nicht am Anzeigenamen.
    let bearbeiteName = $state(false);
    let namensEntwurf = $state('');
    let anzeigeName = $derived(domainState.anzeigeName(klasse.name));
    let hatEigenenNamen = $derived(anzeigeName !== klasse.name);

    function nameBearbeiten() {
        namensEntwurf = hatEigenenNamen ? anzeigeName : '';
        bearbeiteName = true;
    }
    function nameUebernehmen() {
        if (!bearbeiteName) return;
        bearbeiteName = false;
        domainState.benenneKlasse(klasse.name, namensEntwurf);
    }
    function nameTastatur(e: KeyboardEvent) {
        if (e.key === 'Enter') { e.preventDefault(); nameUebernehmen(); }
        if (e.key === 'Escape') { bearbeiteName = false; }
    }

    let anzahl = $derived(klasse.mitglieder.length);
    let plaetze = $derived(getEffectiveSize(klasse));
    let ueberfuellt = $derived(istUeberfuellt(klasse));
    let alleFixiert = $derived(klasse.mitglieder.every(s => s.isLocked));

    // "Eff" stand einmal unerklärt auf der Karte. Wer nicht weiss, dass FSP-Schüler
    // doppelt zählen, kann die Zahl nicht deuten.
    let belegung = $derived(
        `${plaetze} von ${klasse.max} Plätzen belegt`
        + (plaetze !== anzahl ? ` (${anzahl} Kinder; FSP-Schüler zählen doppelt)` : '')
        + (ueberfuellt ? ' – überfüllt' : '')
    );
</script>

<div class="flex items-center {klein ? 'gap-1' : 'gap-1.5 mb-2.5'}">
    {#if bearbeiteName}
        <!-- svelte-ignore a11y_autofocus -->
        <input
            type="text"
            class="{klein ? 'text-sm w-16 min-w-0' : 'text-lg w-24'} font-bold text-md-on-surface font-google bg-transparent border-b border-md-primary outline-none p-0"
            placeholder={klasse.name}
            aria-label="Neuer Name für {klasse.name}"
            maxlength="12"
            autofocus
            bind:value={namensEntwurf}
            onblur={nameUebernehmen}
            onkeydown={nameTastatur}
        />
    {:else}
        <button
            type="button"
            class="group/name flex items-baseline gap-1.5 bg-transparent border-0 p-0 m-0 {klein ? 'min-w-9' : 'min-w-0'} text-left cursor-text disabled:cursor-default"
            title={aenderbar ? 'Klasse umbenennen (z.B. 5a)' : undefined}
            onclick={nameBearbeiten}
            disabled={!aenderbar}
        >
            <h2 class="{klein ? 'text-sm truncate' : 'text-lg'} font-bold text-md-on-surface m-0 font-google">{anzeigeName}</h2>
            {#if hatEigenenNamen}
                <span class="text-[10px] text-md-on-surface-variant font-medium">{klasse.name}</span>
            {/if}
            {#if aenderbar && !klein}
                <span class="material-symbols-rounded text-[14px] text-md-on-surface-variant opacity-0 group-hover/name:opacity-100 transition-opacity print:hidden">edit</span>
            {/if}
        </button>
    {/if}

    {#if !istKlasse}
        <span class="text-xs font-semibold text-md-on-surface-variant ml-auto">{anzahl}</span>
    {:else}
        <div
            class="flex font-semibold rounded-md-full text-[11px] transition-colors duration-200 {klein ? 'items-baseline ml-auto px-1 py-0.5' : 'items-center gap-1 px-3 py-1.5'} {ueberfuellt ? 'bg-md-error-container text-md-on-error-container border border-md-error/20' : klein ? 'text-md-on-surface-variant' : 'bg-md-secondary-container text-md-on-secondary-container'}"
            title={belegung}
        >
            <span>
                {klein ? plaetze : anzahl}
                {#if !klein && plaetze !== anzahl}
                    <span class="text-xs opacity-75 font-medium cursor-help"> (Eff: {plaetze})</span>
                {/if}
            </span>
            <span class="opacity-60">/</span>
            <input
                type="number"
                min="1"
                max="99"
                aria-label="Plätze in {anzeigeName}"
                class="{klein ? 'w-4 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none' : 'w-8 text-center font-bold -my-0.5'} bg-transparent border-b border-transparent hover:border-current focus:border-current outline-none p-0"
                value={klasse.max}
                disabled={!aenderbar}
                onchange={(e) => {
                    const val = parseInt(e.currentTarget.value, 10);
                    if (!isNaN(val) && val > 0) {
                        domainState.updateClassCapacity(klasse.name, val);
                    } else {
                        e.currentTarget.value = klasse.max.toString();
                    }
                }}
            />
            {#if ueberfuellt}
                <span class="material-symbols-rounded text-[14px] text-md-error ml-0.5 {klein ? '' : 'animate-pulse'}">warning</span>
            {/if}
        </div>
        {#if anzahl > 0 && aenderbar}
            <button
                type="button"
                onclick={() => domainState.toggleLockClass(klasse.name)}
                class="{klein ? 'p-1 pointer-coarse:p-2.5 pointer-coarse:-m-1.5' : 'p-2.5'} rounded-md-full hover:bg-md-surface-high/50 text-md-on-surface-variant transition-colors cursor-pointer inline-flex items-center justify-center print:hidden"
                title={alleFixiert ? 'Alle Schüler in dieser Klasse entsperren' : 'Alle Schüler in dieser Klasse fixieren'}
                aria-pressed={alleFixiert}
            >
                <span class="material-symbols-rounded {klein ? 'text-[14px]' : 'text-[16px]'}">{alleFixiert ? 'lock' : 'lock_open'}</span>
            </button>
        {/if}
    {/if}
</div>
