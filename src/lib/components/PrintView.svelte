<script lang="ts">
    import { uiState, domainState } from '../state/index';
    import { getEffectiveSize } from '../algorithm/klassen';
    import type { Wunschstand } from '../algorithm/wunschstand';
    import type { Klasse, Student } from '../types';

    /**
     * Druckansicht.
     *
     * Auf Papier sind die Karten des Boards ungeeignet: eine Klasse belegte
     * mehrere Seiten, und der Klassenname stand nur auf der ERSTEN davon - auf
     * Seite 2 und 3 war nicht mehr erkennbar, zu welcher Klasse die Schüler
     * gehören. Ausserdem passten nur 2-4 Schüler pro Blatt.
     *
     * Lösung: eine Tabelle je Klasse. Browser wiederholen <thead> auf jeder
     * Folgeseite automatisch - damit steht der Klassenname immer oben, und es
     * passen rund 25 Zeilen auf ein Querformat-Blatt.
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
        if (s.hasFSP) teile.push('FSP');
        if (s.isLocked) teile.push('fix');
        return teile.join(', ');
    }

    /** Unerfüllbares bekommt kein Kreuz: Daran hat die Verteilung nichts versäumt. */
    const ZEICHEN: Record<Wunschstand, string> = { erfuellt: ' ✓', offen: ' ✗', unmoeglich: ' –', unbekannt: ' ?' };
</script>

<div class="hidden print:block">
    {#each klassen as k (k.name)}
        {@const schueler = sortiert(k)}
        {#if schueler.length > 0}
            <table class="druck-tabelle">
                <thead>
                    <tr>
                        <th colspan="6" class="klassen-kopf">
                            <span class="klassen-name">{domainState.anzeigeName(k.name)}</span>
                            <span class="klassen-meta">
                                {branchLabel} · {k.mitglieder.length} Schüler{#if getEffectiveSize(k) !== k.mitglieder.length}&nbsp;(effektiv {getEffectiveSize(k)}){/if}
                                · {k.mitglieder.filter(m => m.geschlecht === 'M').length} m / {k.mitglieder.filter(m => m.geschlecht === 'W').length} w
                                {#if k.typ === 'R' && !isJ5}
                                    · BKU {k.mitglieder.filter(m => m.bku).length} · Spanisch {k.mitglieder.filter(m => m.spanisch).length}
                                {/if}
                                {#if k.mitglieder.some(m => m.hasFSP)}
                                    · FSP {k.mitglieder.filter(m => m.hasFSP).length}
                                {/if}
                            </span>
                        </th>
                    </tr>
                    <tr class="spalten-kopf">
                        <th class="sp-nr">Nr.</th>
                        <th class="sp-name">Nachname, Vorname</th>
                        <th class="sp-klasse">Alte Kl.</th>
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
                            <td class="sp-g">{s.geschlecht}</td>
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
    @media print {
        .druck-tabelle {
            width: 100%;
            border-collapse: collapse;
            font-size: 9pt;
            /* Jede Klasse startet auf einem neuen Blatt. */
            break-after: page;
            page-break-after: always;
        }
        .druck-tabelle:last-of-type {
            break-after: auto;
            page-break-after: auto;
        }

        /* Der Kern des Fixes: Browser wiederholen thead auf jeder Folgeseite. */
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
            font-weight: 700;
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
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.03em;
            padding: 3pt 4pt;
            border-bottom: 0.75pt solid #666;
            background: #f0f0f0;
        }

        .druck-tabelle td {
            padding: 2.5pt 4pt;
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
            font-weight: 700;
            color: #000;
        }
        .zeile-konflikt td {
            background: #f2f2f2;
        }
        .zeile-konflikt .sp-name::after {
            content: ' ⚠';
        }
    }
</style>
