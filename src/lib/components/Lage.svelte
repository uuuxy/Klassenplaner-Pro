<script lang="ts">
    import { uiState, domainState } from '../state/index';
    import { sammleHinweise } from '../state/hinweise';
    import { mehrzahl } from '../utils/stringUtils';

    /** Wie es um die Einteilung steht, in zwei, drei Worten. Ein Klick führt in die Auswertung. */
    let hinweise = $derived(sammleHinweise());
    let schwere = $derived(hinweise.filter(h => h.schwer));
    let leichte = $derived(hinweise.filter(h => !h.schwer));
    let anzahl = $derived(leichte.reduce((summe, h) => summe + h.anzahl, 0));
    let zahlen = $derived(domainState.kennzahlen);

    // Erklärt die Quote dort, wo sie steht: Unerfüllbare Wünsche sind nicht mitgezählt,
    // sonst sähe ein gutes Ergebnis schlecht aus, ohne dass jemand etwas daran ändern kann.
    let wunschHinweis = $derived.by(() => {
        const z = zahlen;
        const zeilen = [`${z.erfuellt} von ${z.erfuellbar} erfüllbaren Wünschen erfüllt (W1, W2 und W3 gleich gewichtet).`];
        if (z.unerfuellbar > 0) zeilen.push(`${mehrzahl(z.unerfuellbar, 'weiteren', 'weitere')} kann keine Verteilung erfüllen: Das Wunschkind ist im anderen Zweig, gehört in eine andere Musikklasse oder steht nicht in der Liste.`);
        zeilen.push(z.ohneWunsch > 0 ? `${mehrzahl(z.ohneWunsch, 'Kind sitzt mit keinem seiner', 'Kinder sitzen mit keinem ihrer')} Wunschkinder zusammen.` : 'Kein Kind sitzt ohne Wunschkind da.');
        return zeilen.join('\n');
    });
    const auflistung = (liste: typeof hinweise) => liste.map(h => `${h.titel}: ${h.anzahl}`).join('\n');
</script>

<!-- Was falsch ist, steht mit Namen da. Alles Übrige ist eine Zahl, und wenn nichts ist, ein Satz. -->
{#each schwere as h (h.titel)}
    <button type="button" class="knopf klein ton fehler" title={h.text} onclick={() => uiState.zeigeHinweise()}>
        <span aria-hidden="true" class="material-symbols-rounded">error</span>{h.titel}: {h.anzahl}
    </button>
{/each}
{#if anzahl > 0}
    <button type="button" class="knopf klein ton warnung" title={auflistung(leichte)} onclick={() => uiState.zeigeHinweise()}>
        <span aria-hidden="true" class="material-symbols-rounded">warning</span>{mehrzahl(anzahl, 'Hinweis', 'Hinweise')}
    </button>
{:else if schwere.length === 0}
    <button type="button" class="knopf klein ton erfolg" title="Keine Konflikte, keine überfüllte Klasse, keine unbekannten Namen." onclick={() => uiState.currentView = 'dashboard'}>
        <span aria-hidden="true" class="material-symbols-rounded">check_circle</span>Alles in Ordnung
    </button>
{/if}
<!-- Mit Rand statt gefärbt: Blau hinterlegt sähe es aus wie eine getroffene Wahl. -->
<button type="button" class="knopf klein rand text-md-on-surface-variant" title={wunschHinweis} onclick={() => uiState.currentView = 'dashboard'}>
    <span aria-hidden="true" class="material-symbols-rounded">favorite</span>{zahlen.quote} % der Wünsche erfüllt{zahlen.ohneWunsch > 0 ? `, ${zahlen.ohneWunsch} ohne` : ''}
</button>
