<script lang="ts">
    import { fade, fly } from 'svelte/transition';
    import { FELD_BESCHRIFTUNGEN, type SpaltenZuordnung } from '../parser/csvParser';

    /**
     * Import-Assistent.
     *
     * Der Parser erkennt Spalten über Schlüsselwörter in der Kopfzeile. Passt ein
     * Feld auf keinen Header, wurde bisher stillschweigend die übliche Spaltenposition
     * genommen - bei abweichendem Tabellenaufbau las der Import dann falsche Daten,
     * ohne dass es jemand bemerkte. Dieser Dialog macht die Zuordnung sichtbar und
     * korrigierbar: damit lässt sich JEDER Aufbau einlesen.
     */
    let {
        show = false,
        headers = [] as string[],
        vorschau = [] as string[][],
        zeilen = 0,
        zuordnung,
        profileTags = [] as string[],
        onConfirm,
        onCancel
    }: {
        show: boolean;
        headers: string[];
        vorschau: string[][];
        zeilen: number;
        zuordnung: SpaltenZuordnung;
        profileTags?: string[];
        onConfirm: (z: SpaltenZuordnung) => void;
        onCancel: () => void;
    } = $props();

    // Arbeitskopie, damit ein Abbruch nichts verändert.
    let entwurf = $state<SpaltenZuordnung | null>(null);
    let zeigeAlle = $state(false);

    $effect(() => {
        if (show && zuordnung) {
            entwurf = { ...zuordnung, tags: { ...zuordnung.tags }, geraten: [...zuordnung.geraten] };
            zeigeAlle = false;
        }
    });

    /**
     * BKU und Spanisch sind im Jahrgang 7 feste Felder und zugleich Merkmale des Profils. Beim Einlesen
     * geht das Merkmal vor: Stünde hier beides zur Wahl, bliebe die Wahl im Feld ohne Wirkung.
     */
    const ALS_MERKMAL: Partial<Record<keyof SpaltenZuordnung, string>> = { bku: 'BKU', spanisch: 'Spanisch' };
    let merkmale = $derived(profileTags.filter(t => !Object.values(ALS_MERKMAL).includes(t)));
    let spalte = (schluessel: keyof SpaltenZuordnung) =>
        entwurf!.tags[ALS_MERKMAL[schluessel] ?? ''] ?? (entwurf![schluessel] as number);

    let felder = $derived(
        FELD_BESCHRIFTUNGEN.filter(f => {
            if (!entwurf) return false;
            if (zeigeAlle) return true;
            // Standardmässig nur zeigen, was zugeordnet ist oder Aufmerksamkeit braucht.
            return spalte(f.schluessel) >= 0 || f.pflicht;
        })
    );

    let istGeraten = (schluessel: string) => entwurf?.geraten.includes(schluessel) ?? false;

    let fehlendePflicht = $derived(
        !entwurf ? [] : FELD_BESCHRIFTUNGEN.filter(f => f.pflicht && (entwurf![f.schluessel] as number) < 0).map(f => f.label)
    );

    let anzahlGeraten = $derived(entwurf?.geraten.length ?? 0);

    function setzeFeld(schluessel: keyof SpaltenZuordnung, wert: string) {
        if (!entwurf) return;
        const idx = parseInt(wert, 10);
        (entwurf as any)[schluessel] = idx;
        // Eine bewusst gesetzte Spalte gilt nicht mehr als geraten.
        entwurf.geraten = entwurf.geraten.filter(g => g !== schluessel);
        const merkmal = ALS_MERKMAL[schluessel];
        if (merkmal && profileTags.includes(merkmal)) setzeTag(merkmal, wert);
    }

    function setzeTag(tag: string, wert: string) {
        if (!entwurf) return;
        const idx = parseInt(wert, 10);
        if (idx < 0) delete entwurf.tags[tag];
        else entwurf.tags[tag] = idx;
        entwurf.tags = { ...entwurf.tags };
    }

    /** Beispielwerte einer Spalte für die Vorschau im Auswahlfeld. */
    function beispiele(spalte: number): string {
        if (spalte < 0) return '';
        const werte = vorschau.map((z: string[]) => (z[spalte] ?? '').trim()).filter((v: string) => v !== '');
        return werte.slice(0, 3).join(', ');
    }
</script>

{#if show && entwurf}
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="fixed inset-0 bg-black/40 backdrop-blur-[2px] flex items-center justify-center z-3000 p-4"
         transition:fade={{ duration: 150 }} onclick={onCancel}>
        <div class="bg-md-surface-lowest rounded-md-large shadow-lg border border-md-outline-variant/30 w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden"
             transition:fly={{ y: 20, duration: 200 }} onclick={(e) => e.stopPropagation()}>

            <div class="px-6 pt-5 pb-4 border-b border-md-outline-variant/20">
                <h2 class="text-lg font-bold text-md-on-surface m-0 font-google flex items-center gap-2">
                    <span class="material-symbols-rounded text-[22px] text-md-primary">table_view</span>
                    Spalten zuordnen
                </h2>
                <p class="text-xs text-md-on-surface-variant mt-1.5 leading-relaxed">
                    {zeilen} Datenzeilen mit {headers.length} Spalten gefunden.
                    {#if fehlendePflicht.length > 0}
                        <span class="text-md-error font-semibold">Nicht alle Pflichtfelder wurden erkannt – bitte unten zuordnen.</span>
                    {:else if anzahlGeraten > 0}
                        <span class="text-amber-800 font-semibold">
                            {anzahlGeraten} {anzahlGeraten === 1 ? 'Feld wurde' : 'Felder wurden'} nur anhand der Spaltenposition geraten – bitte prüfen.
                        </span>
                    {:else}
                        Alle Felder wurden anhand der Spaltenüberschriften erkannt.
                    {/if}
                </p>
            </div>

            <div class="px-6 py-4 overflow-y-auto flex-1">
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3">
                    {#each felder as feld (feld.schluessel)}
                        {@const wert = spalte(feld.schluessel)}
                        <label class="flex flex-col gap-1">
                            <span class="text-[11px] font-bold uppercase tracking-wide text-md-on-surface-variant flex items-center gap-1.5">
                                {feld.label}
                                {#if feld.pflicht}<span class="text-md-error" title="Pflichtfeld">*</span>{/if}
                                {#if istGeraten(feld.schluessel)}
                                    <span class="text-[9px] font-bold px-1.5 py-0.5 rounded-md-full bg-amber-50 text-amber-800 border border-amber-200" title="Nur anhand der Spaltenposition geraten">geraten</span>
                                {/if}
                            </span>
                            <select
                                class="w-full px-3 py-2 rounded-md-small border bg-md-surface-low text-md-on-surface text-xs outline-none focus:border-md-primary focus:ring-1 focus:ring-md-primary {istGeraten(feld.schluessel) ? 'border-amber-300' : 'border-md-outline-variant'}"
                                value={String(wert)}
                                onchange={(e) => setzeFeld(feld.schluessel, e.currentTarget.value)}
                            >
                                <option value="-1">— nicht vorhanden —</option>
                                {#each headers as h, i (i)}
                                    <option value={String(i)}>{i + 1}. {h.trim().replace(/\s+/g, ' ') || '(ohne Überschrift)'}</option>
                                {/each}
                            </select>
                            {#if wert >= 0 && beispiele(wert)}
                                <span class="text-[10px] text-md-on-surface-variant/80 truncate" title={beispiele(wert)}>
                                    Beispiele: {beispiele(wert)}
                                </span>
                            {/if}
                        </label>
                    {/each}

                    {#each merkmale as tag (tag)}
                        {@const wert = entwurf.tags[tag] ?? -1}
                        <label class="flex flex-col gap-1">
                            <span class="text-[11px] font-bold uppercase tracking-wide text-md-on-surface-variant">{tag}</span>
                            <select
                                class="w-full px-3 py-2 rounded-md-small border border-md-outline-variant bg-md-surface-low text-md-on-surface text-xs outline-none focus:border-md-primary focus:ring-1 focus:ring-md-primary"
                                value={String(wert)}
                                onchange={(e) => setzeTag(tag, e.currentTarget.value)}
                            >
                                <option value="-1">— nicht vorhanden —</option>
                                {#each headers as h, i (i)}
                                    <option value={String(i)}>{i + 1}. {h.trim().replace(/\s+/g, ' ') || '(ohne Überschrift)'}</option>
                                {/each}
                            </select>
                            {#if wert >= 0 && beispiele(wert)}
                                <span class="text-[10px] text-md-on-surface-variant/80 truncate">Beispiele: {beispiele(wert)}</span>
                            {/if}
                        </label>
                    {/each}
                </div>

                <button
                    class="mt-4 text-xs font-semibold text-md-primary hover:underline cursor-pointer flex items-center gap-1"
                    onclick={() => zeigeAlle = !zeigeAlle}
                >
                    <span class="material-symbols-rounded text-[16px]">{zeigeAlle ? 'expand_less' : 'expand_more'}</span>
                    {zeigeAlle ? 'Nur zugeordnete Felder zeigen' : 'Alle Felder zeigen (auch nicht zugeordnete)'}
                </button>

                {#if vorschau.length > 0}
                    <div class="mt-5">
                        <h3 class="text-[11px] uppercase tracking-wider font-bold text-md-on-surface-variant mb-2 font-google">Vorschau der ersten Zeilen</h3>
                        <div class="overflow-x-auto border border-md-outline-variant/30 rounded-md-small">
                            <table class="text-[11px] w-full border-collapse">
                                <thead>
                                    <tr class="bg-md-surface-low">
                                        {#each headers as h, i (i)}
                                            <th class="text-left px-2 py-1.5 font-bold text-md-on-surface-variant whitespace-nowrap border-b border-md-outline-variant/30">
                                                {i + 1}. {h.trim().replace(/\s+/g, ' ') || '—'}
                                            </th>
                                        {/each}
                                    </tr>
                                </thead>
                                <tbody>
                                    {#each vorschau as zeile, zi (zi)}
                                        <tr class="border-b border-md-outline-variant/15">
                                            {#each headers as _, i (i)}
                                                <td class="px-2 py-1 text-md-on-surface whitespace-nowrap max-w-40 truncate" title={zeile[i] ?? ''}>{zeile[i] ?? ''}</td>
                                            {/each}
                                        </tr>
                                    {/each}
                                </tbody>
                            </table>
                        </div>
                    </div>
                {/if}
            </div>

            <div class="px-6 py-4 border-t border-md-outline-variant/20 bg-md-surface-low flex items-center justify-between gap-3">
                <span class="text-[11px] text-md-error font-semibold">
                    {#if fehlendePflicht.length > 0}
                        Pflichtfeld fehlt: {fehlendePflicht.join(', ')}
                    {/if}
                </span>
                <div class="flex gap-2">
                    <button
                        class="px-4 py-2 rounded-md-full text-xs font-semibold text-md-primary hover:bg-md-primary/5 transition-colors cursor-pointer"
                        onclick={onCancel}
                    >
                        Abbrechen
                    </button>
                    <button
                        class="px-5 py-2 rounded-md-full text-xs font-semibold bg-md-primary text-md-on-primary hover:bg-md-primary/95 transition-all active:scale-95 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                        disabled={fehlendePflicht.length > 0}
                        onclick={() => onConfirm(entwurf!)}
                    >
                        Import starten
                    </button>
                </div>
            </div>
        </div>
    </div>
{/if}
