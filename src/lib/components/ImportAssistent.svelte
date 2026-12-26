<script lang="ts">
    import { FELD_BESCHRIFTUNGEN, type SpaltenZuordnung } from '../parser/csvParser';
    import { mehrzahl } from '../utils/stringUtils';
    import Dialog from './Dialog.svelte';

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

    /** Die Überschriften, wie sie in der Auswahl stehen. Eine Nummer bekommt nur, was sich sonst nicht unterscheiden ließe. */
    let spaltennamen = $derived.by(() => {
        const namen = headers.map(h => h.trim().replace(/\s+/g, ' '));
        return namen.map((n, i) => !n ? `Spalte ${i + 1}` : namen.indexOf(n) === namen.lastIndexOf(n) ? n : `${n} (Spalte ${i + 1})`);
    });

    /** Beispielwerte einer Spalte für die Vorschau im Auswahlfeld. */
    function beispiele(spalte: number): string {
        if (spalte < 0) return '';
        const werte = vorschau.map((z: string[]) => (z[spalte] ?? '').trim()).filter((v: string) => v !== '');
        return werte.slice(0, 3).join(', ');
    }
</script>

{#snippet auswahl(beschriftung: string, wert: number, geraten: boolean, setze: (wert: string) => void)}
    <label class="feld">
        <span>{beschriftung}</span>
        <select value={String(wert)} onchange={(e) => setze(e.currentTarget.value)}>
            <option value="-1">nicht vorhanden</option>
            {#each spaltennamen as n, i (i)}<option value={String(i)}>{n}</option>{/each}
        </select>
        {#if geraten}
            <small class="text-md-warnung truncate">Nur geraten, bitte prüfen{beispiele(wert) ? `. Darin steht: ${beispiele(wert)}` : ''}</small>
        {:else if beispiele(wert)}
            <small class="truncate" title={beispiele(wert)}>{beispiele(wert)}</small>
        {/if}
    </label>
{/snippet}

{#if show && entwurf}
    <Dialog titel="Stimmen diese Spalten?" breite="max-w-4xl" onZu={onCancel}>
        <p>
            Die Liste hat {mehrzahl(zeilen, 'Zeile', 'Zeilen')}.
            {#if fehlendePflicht.length > 0}
                <span class="text-md-error">Es fehlt noch: {fehlendePflicht.join(', ')}. Bitte wähl aus, in welcher Spalte das steht.</span>
            {:else if anzahlGeraten > 0}
                <span class="text-md-warnung">Bei {anzahlGeraten === 1 ? 'einer Spalte' : `${anzahlGeraten} Spalten`} gab die Überschrift keinen Aufschluss. Bitte sieh dort nach.</span>
            {:else}
                Alle Angaben wurden an ihrer Überschrift erkannt.
            {/if}
        </p>
        <div class="mt-6 grid sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-5">
            {#each felder as feld (feld.schluessel)}
                {@render auswahl(`${feld.label}${feld.pflicht ? ' *' : ''}`, spalte(feld.schluessel), istGeraten(feld.schluessel), wert => setzeFeld(feld.schluessel, wert))}
            {/each}
            {#each merkmale as tag (tag)}
                {@render auswahl(tag, entwurf.tags[tag] ?? -1, false, wert => setzeTag(tag, wert))}
            {/each}
        </div>
        <button type="button" class="knopf klein mt-4 -ml-3" onclick={() => zeigeAlle = !zeigeAlle}>
            <span aria-hidden="true" class="material-symbols-rounded">{zeigeAlle ? 'expand_less' : 'expand_more'}</span>
            {zeigeAlle ? 'Nur gefundene Angaben zeigen' : 'Alle möglichen Angaben zeigen'}
        </button>

        {#if vorschau.length > 0}
            <h3 class="mt-4 mb-2 text-title-small text-md-on-surface">Die ersten Zeilen der Liste</h3>
            <div class="overflow-x-auto rounded-md-small bg-md-surface">
                <table class="w-full text-body-small text-left whitespace-nowrap">
                    <thead>
                        <tr class="border-b border-md-outline-variant">
                            {#each spaltennamen as n, i (i)}<th class="px-3 py-2">{n}</th>{/each}
                        </tr>
                    </thead>
                    <tbody class="text-md-on-surface">
                        {#each vorschau as zeile, zi (zi)}
                            <tr class="border-b border-md-outline-variant last:border-0">
                                {#each headers as _, i (i)}<td class="px-3 py-1.5 max-w-40 truncate" title={zeile[i] ?? ''}>{zeile[i] ?? ''}</td>{/each}
                            </tr>
                        {/each}
                    </tbody>
                </table>
            </div>
        {/if}

        {#snippet knoepfe()}
            <button type="button" class="knopf" onclick={onCancel}>Abbrechen</button>
            <button type="button" class="knopf voll" disabled={fehlendePflicht.length > 0} onclick={() => onConfirm(entwurf!)}>Liste einlesen</button>
        {/snippet}
    </Dialog>
{/if}
