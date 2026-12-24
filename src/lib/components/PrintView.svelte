<script lang="ts">
    import { uiState, domainState } from '../state/index';
    import { getEffectiveSize } from '../algorithm/klassen';
    import type { Wunschstand } from '../algorithm/wunschstand';
    import { mehrzahl } from '../utils/stringUtils';
    import type { Klasse, Student } from '../types';

    /**
     * Druckansicht.
     *
     * Auf Papier sind die Karten des Boards ungeeignet: eine Klasse belegte
     * mehrere Seiten, und der Klassenname stand nur auf der ERSTEN davon - auf
     * Seite 2 und 3 war nicht mehr erkennbar, zu welcher Klasse die Schüler
     * gehören. Ausserdem passten nur 2-4 Schüler pro Blatt.
     *
     * Lösung: eine Tabelle je Klasse, die sich an ein Querformat-Blatt anpasst.
     * Reicht es doch einmal nicht, wiederholen Chrome und Firefox <thead> auf der
     * Folgeseite automatisch - damit steht der Klassenname immer oben.
     */

    let isJ5 = $derived(domainState.selectedProfile?.id === 'j5');
    let branchLabel = $derived(
        uiState.activeTab === 'R'
            ? (isJ5 ? 'Gymnasium' : 'Realschule')
            : (isJ5 ? 'Förderklasse' : 'Hauptschule')
    );
    let klassen = $derived(domainState.klassen.filter(k => k.typ === uiState.activeTab));

    function sortiert(k: Klasse): Student[] {
        return [...k.mitglieder].sort((a, b) => {
            const n = a.nachname.localeCompare(b.nachname, 'de');
            return n !== 0 ? n : a.vorname.localeCompare(b.vorname, 'de');
        });
    }

    /** Merkmale als kurze Kürzel - auf Papier zählt Kompaktheit. */
    function merkmale(s: Student): string {
        const teile: string[] = [];
        if (isJ5) {
            for (const tag of (domainState.selectedProfile?.tags ?? [])) {
                if (s.customTags?.[tag]) teile.push(tag === 'Bläserklasse' ? 'Bläser' : tag === 'Singklasse' ? 'Sing' : tag);
            }
        } else {
            if (s.bku && s.schulform === 'R') teile.push('BKU');
            if (s.spanisch && s.schulform === 'R') teile.push('Span');
        }
        if (s.hasFSP) teile.push('IB');
        if (s.isLocked) teile.push('fix');
        return teile.join(', ');
    }

    /** Unerfüllbares bekommt kein Kreuz: Daran hat die Verteilung nichts versäumt. */
    const ZEICHEN: Record<Wunschstand, string> = { erfuellt: ' ✓', offen: ' ✗', unmoeglich: ' –', unbekannt: ' ?' };

    /**
     * Was auf ein Blatt A4 quer passt, in Millimetern: ohne den Rand aus app.css, in der Höhe mit etwas Reserve.
     *
     * Safari druckt alles um ein Fünfzehntel größer und setzt von sich aus eine Kopf- und eine Fußzeile
     * dazu. Mit dem Maß der anderen rutschten dort ein bis drei Kinder auf ein zweites Blatt, und das
     * ohne Klassennamen, weil Safari den Tabellenkopf nicht wiederholt.
     */
    const BLATT = /Apple/.test(navigator.vendor)
        ? { breite: (281 * 15) / 16, hoehe: 169, schrift: 15 / 16 }
        : { breite: 281, hoehe: 190, schrift: 1 };
    /** Zeilenabstand (1 luftig, 0 eng) und Schriftgröße in Punkt, vom Bequemsten zum Engsten. */
    const STUFEN = [[1, 9], [0.75, 9], [0.5, 9], [0.25, 9], [0, 9], [0, 8.5], [0, 8], [0, 7.5], [0, 7], [0, 6.5]];
    let ansicht: HTMLDivElement;

    /**
     * Eine Klasse, ein Blatt: Es gilt die erste Stufe, mit der sie darauf passt. Gemessen wird an der
     * echten Tabelle. Aus der Zahl der Kinder allein ginge es nicht auf, weil lange Namen umbrechen.
     * Passt keine, bringt Verkleinern nichts, und die Klasse geht wie gewohnt über zwei Blätter.
     */
    function passeAnsBlattAn() {
        ansicht.style.cssText = `display: block; position: absolute; visibility: hidden; width: ${BLATT.breite}mm`;
        for (const tabelle of ansicht.querySelectorAll('table')) {
            const passt = ([luft, schrift]: number[]) => {
                tabelle.style.cssText = `--luft: ${luft}; --schrift: ${schrift * BLATT.schrift}pt`;
                return tabelle.offsetHeight <= (BLATT.hoehe * 96) / 25.4;
            };
            if (!STUFEN.some(passt)) passt(STUFEN[0]);
        }
        ansicht.style.cssText = '';
    }
</script>

<svelte:window onbeforeprint={passeAnsBlattAn} />

<div class="hidden print:block" bind:this={ansicht}>
    {#each klassen as k (k.name)}
        {@const schueler = sortiert(k)}
        {#if schueler.length > 0}
            <table class="druck-tabelle">
                <thead>
                    <tr>
                        <th colspan="6" class="klassen-kopf">
                            <span class="klassen-name">{domainState.anzeigeName(k.name)}</span>
                            <span class="klassen-meta">
                                {branchLabel} · {mehrzahl(k.mitglieder.length, 'Kind', 'Kinder')}{#if getEffectiveSize(k) !== k.mitglieder.length}&nbsp;auf {getEffectiveSize(k)} Plätzen{/if}
                                · {mehrzahl(k.mitglieder.filter(m => m.geschlecht === 'M').length, 'Junge', 'Jungen')}, {k.mitglieder.filter(m => m.geschlecht === 'W').length} Mädchen
                                {#if k.typ === 'R' && !isJ5}
                                    · BKU {k.mitglieder.filter(m => m.bku).length} · Spanisch {k.mitglieder.filter(m => m.spanisch).length}
                                {/if}
                                {#if k.mitglieder.some(m => m.hasFSP)}
                                    · IB {k.mitglieder.filter(m => m.hasFSP).length}
                                {/if}
                            </span>
                        </th>
                    </tr>
                    <tr class="spalten-kopf">
                        <th class="sp-nr">Nr.</th>
                        <th class="sp-name">Nachname, Vorname</th>
                        <th class="sp-klasse">Bisher</th>
                        <th class="sp-g">G</th>
                        <th class="sp-merkmale">Merkmale</th>
                        <th class="sp-wuensche">Wünsche / Trennungen</th>
                    </tr>
                </thead>
                <tbody>
                    {#each schueler as s, i (s.id)}
                        {@const staende = domainState.wunschstand(s)}
                        {@const konflikt = domainState.hasConflict(s)}
                        <tr class={konflikt ? 'zeile-konflikt' : ''}>
                            <td class="sp-nr">{i + 1}</td>
                            <td class="sp-name"><strong>{s.nachname}</strong>, {s.vorname}</td>
                            <td class="sp-klasse">{s.alteKlasse}</td>
                            <td class="sp-g">{s.geschlecht === 'W' ? 'w' : 'm'}</td>
                            <td class="sp-merkmale">{merkmale(s)}</td>
                            <td class="sp-wuensche">
                                {#each [s.w1, s.w2, s.w3] as wunsch, nr}
                                    {@const stand = staende[nr]}
                                    {#if wunsch}<span class="wunsch">{wunsch}{stand ? ZEICHEN[stand] : ''}</span>{/if}
                                {/each}
                                {#if s.dn1 || s.dn2}
                                    <span class="trennung {konflikt ? 'trennung-verletzt' : ''}">
                                        ⊘ {[s.dn1, s.dn2].filter(Boolean).join(', ')}
                                    </span>
                                {/if}
                            </td>
                        </tr>
                    {/each}
                </tbody>
            </table>
        {/if}
    {/each}
</div>

<style>
    /* Ohne @media print: Zu sehen ist die Ansicht nur dort, ausgemessen wird sie vorher am Bildschirm. */
    .druck-tabelle {
        width: 100%;
        border-collapse: collapse;
        font-size: var(--schrift, 9pt);
        /* Jede Klasse startet auf einem neuen Blatt. */
        break-after: page;
        page-break-after: always;
    }
    .druck-tabelle:last-of-type {
        break-after: auto;
        page-break-after: auto;
    }

    /* Der Kern des Fixes: So steht der Tabellenkopf auf jeder Folgeseite. */
    .druck-tabelle thead {
        display: table-header-group;
    }
    .druck-tabelle tbody tr {
        break-inside: avoid;
        page-break-inside: avoid;
    }

    .klassen-kopf {
        text-align: left;
        padding: 6pt 4pt 3pt;
        border-bottom: 1.5pt solid #000;
    }
    .klassen-name {
        font-size: 14pt;
        font-weight: 500;
        margin-right: 8pt;
    }
    .klassen-meta {
        font-size: 8.5pt;
        font-weight: 400;
        color: #333;
    }

    .spalten-kopf th {
        text-align: left;
        font-size: 8pt;
        font-weight: 500;
        padding: 3pt 4pt;
        border-bottom: 0.75pt solid #666;
        background: #f0f0f0;
    }

    .druck-tabelle td {
        padding: calc(1pt + 1.5pt * var(--luft, 1)) 4pt;
        line-height: calc(1.2 + 0.3 * var(--luft, 1));
        border-bottom: 0.5pt solid #ccc;
        vertical-align: top;
    }

    .sp-nr { width: 5%; color: #666; }
    .sp-name { width: 26%; }
    .sp-klasse { width: 8%; }
    .sp-g { width: 4%; }
    .sp-merkmale { width: 17%; }
    .sp-wuensche { width: 40%; }

    .wunsch {
        display: inline-block;
        margin-right: 8pt;
        white-space: nowrap;
    }
    .trennung {
        display: inline-block;
        white-space: nowrap;
        color: #444;
    }
    /* Nur eine TATSÄCHLICH verletzte Trennung wird hervorgehoben. */
    .trennung-verletzt {
        font-weight: 500;
        color: #000;
    }
    .zeile-konflikt td {
        background: #f2f2f2;
    }
    .zeile-konflikt .sp-name::after {
        content: ' ⚠';
    }
</style>
