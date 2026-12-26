<script lang="ts">
    import type { Klasse } from '../types';
    import { domainState } from '../state/index';
    import { getEffectiveSize, profilKlassenRolle } from '../algorithm/klassen';
    import { MAX_BKU_PER_CLASS, type Student } from '../types';
    import { mehrzahl } from '../utils/stringUtils';
    import ProfilIcon from './ProfilIcon.svelte';

    /**
     * Name, Belegung und Schloss einer Klasse und darunter, wer darin sitzt: für die breiten Spalten
     * und, mit `klein`, für die schmalen der Übersicht.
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
    let ueberfuellt = $derived(domainState.istUeberfuellt(klasse));
    let alleFixiert = $derived(klasse.mitglieder.every(s => s.isLocked));

    // "Eff" stand einmal unerklärt auf der Karte. Wer nicht weiss, dass ein Kind mit
    // Förderschwerpunkt zwei Plätze braucht, kann die Zahl nicht deuten.
    let belegung = $derived(
        `${plaetze} von ${klasse.max} Plätzen belegt`
        + (plaetze !== anzahl ? ` von ${mehrzahl(anzahl, 'Kind', 'Kindern')}, mit Förderschwerpunkt braucht eines zwei` : '')
        + (ueberfuellt ? ' – überfüllt' : '')
    );

    const zaehle = (passt: (s: Student) => unknown) => klasse.mitglieder.filter(passt).length;
    let jungen = $derived(zaehle(s => s.geschlecht === 'M'));
    let maedchen = $derived(zaehle(s => s.geschlecht === 'W'));
    let geschlechter = $derived(`${mehrzahl(jungen, 'Junge', 'Jungen')}, ${maedchen} Mädchen`);
    let ohne = $derived(zaehle(s => domainState.istOhneWunsch(s)));
    let rolle = $derived(profilKlassenRolle(klasse, domainState.selectedProfile?.id));

    /** Was die Klasse sonst ausmacht. Eine Farbe bekommt nur, was nicht im Rahmen ist. */
    let merkmale = $derived.by(() => {
        if (!istKlasse) return [];
        const liste: { text: string; hinweis: string; ton?: string }[] = [];
        if (domainState.selectedProfile?.id === 'j5') {
            for (const tag of (domainState.selectedProfile.tags ?? []) as string[]) {
                const n = zaehle(s => s.customTags?.[tag]);
                if (n > 0 && tag !== rolle) liste.push({ text: `${tag} ${n}`, hinweis: `${mehrzahl(n, 'Kind', 'Kinder')} mit ${tag}` });
            }
        } else if (klasse.typ === 'R') {
            const bku = zaehle(s => s.bku), spanisch = zaehle(s => s.spanisch);
            liste.push(
                { text: `BKU ${bku}`, hinweis: `Bekenntnisunterricht, höchstens ${MAX_BKU_PER_CLASS}`, ton: bku > MAX_BKU_PER_CLASS ? 'text-md-error font-medium' : '' },
                { text: `Spanisch ${spanisch}`, hinweis: `Spanisch, angestrebt sind ${klasse.targetSpan}`, ton: Math.abs(spanisch - klasse.targetSpan) > 2 ? 'text-md-warnung font-medium' : '' }
            );
        }
        const ib = zaehle(s => s.hasFSP);
        if (ib > 0) liste.push({ text: `IB ${ib}`, hinweis: `${mehrzahl(ib, 'Kind', 'Kinder')} mit Förderschwerpunkt, je Kind zwei Plätze` });
        return liste;
    });
</script>

<div class="px-1 {klein ? 'mb-1.5' : 'mb-3'}">
    <div class="flex items-center gap-1 min-h-8">
        {#if bearbeiteName}
            <!-- svelte-ignore a11y_autofocus -->
            <input
                type="text"
                class="w-24 min-w-0 text-title-medium bg-transparent border-b-2 border-md-primary outline-none"
                placeholder={klasse.name}
                aria-label="Neuer Name für {klasse.name}"
                maxlength="12"
                autofocus
                bind:value={namensEntwurf}
                onblur={nameUebernehmen}
                onchange={nameUebernehmen}
                onkeydown={nameTastatur}
            />
        {:else}
            <button
                type="button"
                class="antippbar -ml-1 px-1 rounded-md-extra-small min-w-11 flex items-baseline gap-1.5 text-left disabled:cursor-default"
                title={aenderbar ? 'Klasse umbenennen, zum Beispiel in 5a' : undefined}
                onclick={nameBearbeiten}
                disabled={!aenderbar}
            >
                <h2 class="text-title-medium truncate">{anzeigeName}</h2>
                {#if hatEigenenNamen}<span class="text-label-small text-md-on-surface-variant">{klasse.name}</span>{/if}
            </button>
        {/if}

        {#if !istKlasse}
            <span class="ml-auto text-label-large text-md-on-surface-variant">{anzahl}</span>
        {:else}
            <div class="ml-auto flex items-baseline text-label-large {ueberfuellt ? 'text-md-error' : 'text-md-on-surface-variant'}" title={belegung}>
                {#if ueberfuellt}<span aria-hidden="true" class="material-symbols-rounded text-[16px] self-center mr-1">error</span>{/if}
                {plaetze}/<input
                    type="number" min="1" max="99" aria-label="Plätze in {anzeigeName}"
                    class="w-5 bg-transparent border-b border-transparent hover:border-current focus:border-current outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
                    value={klasse.max}
                    disabled={!aenderbar}
                    onchange={(e) => {
                        const val = parseInt(e.currentTarget.value, 10);
                        if (val === klasse.max) return;
                        if (!isNaN(val) && val > 0) {
                            domainState.updateClassCapacity(klasse.name, val);
                        } else {
                            e.currentTarget.value = klasse.max.toString();
                        }
                    }}
                />
            </div>
            {#if anzahl > 0 && aenderbar}
                <button
                    type="button" class="symbolknopf klein -mr-1" onclick={() => domainState.toggleLockClass(klasse.name)}
                    title={alleFixiert ? 'Fixierung der ganzen Klasse aufheben' : 'Ganze Klasse fixieren'} aria-pressed={alleFixiert}
                >
                    <span aria-hidden="true" class="material-symbols-rounded text-[18px]!">{alleFixiert ? 'lock' : 'lock_open'}</span>
                </button>
            {/if}
        {/if}
    </div>

    <div class="flex gap-0.5 h-1 my-1 rounded-md-full overflow-hidden {anzahl === 0 ? 'bg-md-surface-highest' : ''}" role="img" aria-label={geschlechter}>
        <div class="bg-balken-jungen" style="flex: {jungen}"></div>
        <div class="bg-balken-maedchen" style="flex: {maedchen}"></div>
    </div>
    <div class="flex flex-wrap justify-between gap-x-2 text-body-small text-md-on-surface-variant">
        <span title={geschlechter}>{klein ? `${jungen} J · ${maedchen} M` : geschlechter}</span>
        {#if ohne > 0}<span class="text-md-warnung font-medium" title="Kinder, die mit keinem ihrer Wunschkinder zusammensitzen">{ohne} ohne Wunsch</span>{/if}
    </div>
    {#if merkmale.length > 0}
        <div class="flex flex-wrap gap-x-3 text-body-small text-md-on-surface-variant">
            {#each merkmale as m (m.text)}<span class={m.ton} title={m.hinweis}>{m.text}</span>{/each}
        </div>
    {/if}
    {#if rolle}
        <div
            class="flex items-center gap-1 text-label-medium text-md-primary"
            title="Für die {rolle} freigehalten. Nur Kinder mit diesem Profil werden ihr zugeteilt, deshalb bleibt sie meist kleiner."
        ><ProfilIcon {rolle} />{rolle}</div>
    {/if}
</div>
