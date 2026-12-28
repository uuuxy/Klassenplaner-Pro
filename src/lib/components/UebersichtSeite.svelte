<script lang="ts">
    import type { Student } from '../types';
    import type { Vorschlag } from '../algorithm/vorschlaege';
    import type { Wunschstand } from '../algorithm/wunschstand';
    import { uiState, domainState } from '../state/index';
    import { konfliktGrund } from '../state/warnungen.svelte';
    import { getEffectiveSize, musikprofil, platzbedarf, profilKlassenRolle } from '../algorithm/klassen';
    import { nachName } from '../utils/reihenfolge';
    import StudentCard from './StudentCard.svelte';
    import LiveStats from './LiveStats.svelte';
    import Wunschmarke from './Wunschmarke.svelte';

    /**
     * Seitenspalte der Übersicht. Ist ein Kind gewählt, stehen hier seine Einzelheiten und
     * wohin es wechseln könnte, sonst das, worum man sich im Zweig noch kümmern sollte.
     */
    let kind = $derived(domainState.gewaehltesKind);
    let vorschlaege = $derived(kind ? domainState.vorschlaegeFuer(kind) : []);

    let konflikte = $derived(domainState.trennungsKonflikte.filter(k => k.s1.schulform === uiState.activeTab));
    let ohneWunsch = $derived(
        domainState.rawStudentsData
            .filter(s => s.schulform === uiState.activeTab && domainState.istOhneWunsch(s))
            .sort(nachName)
    );
    let wuerfe = $derived(domainState.wuerfeVon(uiState.activeTab));

    function uebernimm(v: Vorschlag) {
        if (!kind) return;
        if (v.partner) domainState.tauscheSchueler(kind.id, v.partner.id);
        else domainState.moveStudent(kind.id, v.klasse);
    }

    const mitVorzeichen = (n: number) => (n > 0 ? `+${n}` : `−${Math.abs(n)}`);

    /** Was der Wechsel für die Wünsche aller Beteiligten bedeutet. */
    function wirkung(v: Vorschlag): string {
        const teile: string[] = [];
        if (v.wuensche !== 0) teile.push(`${mitVorzeichen(v.wuensche)} ${Math.abs(v.wuensche) === 1 ? 'Wunsch' : 'Wünsche'}`);
        // Kein Vorzeichen: "+1 ohne Wunschkind" liest sich wie ein Gewinn.
        if (v.ohneWunsch !== 0) teile.push(`${Math.abs(v.ohneWunsch)} ${v.ohneWunsch > 0 ? 'mehr' : 'weniger'} ohne Wunschkind`);
        return teile.join(', ') || 'keine Änderung';
    }

    /** Was dagegen spricht. */
    function einwaende(v: Vorschlag): string[] {
        const texte = v.konflikte.map(paar => `Trennung: ${paar}`);
        if (v.fremdesProfil && kind) {
            const jahrgang = domainState.selectedProfile?.id;
            const k = domainState.klassenByName.get(v.klasse);
            const rolle = k ? profilKlassenRolle(k, jahrgang) : null;
            texte.push(rolle ? `nur für die ${rolle}` : `gehört in die ${musikprofil(kind, jahrgang)}`);
        }
        if (v.ueberfuellt) texte.push('voll, und niemand ist zum Tauschen frei');
        return texte;
    }

    /** Was dabei geschieht: Wer mitzieht, muss vor dem Klick dastehen. */
    function vorgang(v: Vorschlag): string {
        if (v.partner) return `im Tausch mit ${v.partner.name}`;
        const k = domainState.klassenByName.get(v.klasse);
        if (!kind || !k || v.ueberfuellt) return '';
        const belegt = getEffectiveSize(k);
        // In die 05F1 darf ein IB-Kind auch dann, wenn sie voll ist. „Platz frei (24/23)“ widerspräche sich.
        const frei = belegt + platzbedarf(kind) <= k.max;
        return `${frei ? 'Platz frei' : 'nimmt alle IB-Kinder auf'} (${belegt}/${k.max})`;
    }
</script>

{#snippet ueberschrift(text: string)}
    <h3 class="mb-1 text-title-small">{text}</h3>
{/snippet}

{#snippet kindKnopf(s: Student)}
    <button
        type="button"
        class="antippbar w-full flex justify-between gap-2 py-1 pointer-coarse:py-3 px-2 rounded-md-small text-left"
        onclick={() => uiState.scrollToStudent(s)}
        onmouseenter={() => uiState.hoveredStudent = s}
        onmouseleave={() => uiState.hoveredStudent = null}
    >
        <span class="truncate">{s.nachname}, {s.vorname}</span>
        <span class="text-md-on-surface-variant shrink-0">{domainState.anzeigeName(s.zugewiesenZu ?? '')}</span>
    </button>
{/snippet}

{#snippet zeichen(stand: Wunschstand, text: string, hinweis?: string)}
    <li class="flex items-center gap-2" title={hinweis}><span class="w-2 flex justify-center"><Wunschmarke {stand} /></span>{text}</li>
{/snippet}

<aside
    aria-label={kind ? 'Gewähltes Kind' : 'Hinweise zur Einteilung'}
    class="bg-md-surface p-4 overflow-y-auto flex flex-col gap-5 lg:w-72 lg:shrink-0 lg:sticky lg:top-3 lg:max-h-[calc(100vh-1.5rem)] lg:rounded-md-large {kind
        ? 'max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-40 max-lg:max-h-[55vh] max-lg:shadow-[0_0_12px_rgb(0_0_0/0.3)] max-lg:rounded-t-md-extra-large' : 'rounded-md-large'}"
>
    {#if kind}
        <div class="relative">
            <button
                type="button" class="symbolknopf klein absolute -top-1.5 -right-2 z-10 bg-md-surface"
                onclick={() => uiState.gewaehltId = null} title="Auswahl aufheben (Esc)" aria-label="Auswahl aufheben"
            >
                <span aria-hidden="true" class="material-symbols-rounded">close</span>
            </button>
            <StudentCard student={kind} detail />
        </div>

        {#if domainState.kannEinteilen}
            <div>
                {@render ueberschrift('Wohin verschieben?')}
                {#each vorschlaege as v (v.klasse)}
                    {const dagegen = $derived(einwaende(v))}
                    {const bessert = $derived(v.wuensche > 0 || v.ohneWunsch < 0)}
                    {const lohnt = $derived(bessert && v.wuensche >= 0 && v.ohneWunsch <= 0 && dagegen.length === 0)}
                    <button type="button" class="antippbar w-full flex gap-3 py-1.5 pointer-coarse:py-3 px-2 rounded-md-small text-left" onclick={() => uebernimm(v)}>
                        <strong class="shrink-0 min-w-10">{domainState.anzeigeName(v.klasse)}</strong>
                        <span class="min-w-0">
                            <span class={lohnt ? 'text-md-erfolg font-medium' : 'text-md-on-surface-variant'}>{wirkung(v)}</span>
                            {#each dagegen as text}<span class="block text-body-small text-md-error">{text}</span>{/each}
                            <span class="block text-body-small text-md-on-surface-variant">{vorgang(v)}</span>
                        </span>
                    </button>
                {:else}
                    <p class="text-md-on-surface-variant">
                        {kind.schulform === 'schwebend' ? 'Der Schulzweig steht noch nicht fest. Er lässt sich über „Bearbeiten“ eintragen.' : 'In diesem Zweig gibt es keine andere Klasse.'}
                    </p>
                {/each}
            </div>
        {/if}
    {:else}
        <p class="text-md-on-surface-variant">
            {#if domainState.kannEinteilen}
                Klick ein Kind an, dann stehen hier Einzelheiten und Vorschläge. Oder zieh es in eine andere Klasse<span
                    class="hidden pointer-coarse:inline">, dafür hältst du es kurz gedrückt</span>.
            {:else}
                Klick ein Kind an, dann stehen hier die Einzelheiten.
            {/if}
        </p>

        {#if konflikte.length > 0}
            <div>
                {@render ueberschrift(`Trennungs-Konflikte (${konflikte.length})`)}
                {#each konflikte as { s1, s2, klasse } (`${s1.id}-${s2.id}`)}
                    {const grund = $derived(konfliktGrund(s1, s2))}
                    <button type="button" class="antippbar w-full block py-1 pointer-coarse:py-3 px-2 rounded-md-small text-left" onclick={() => uiState.scrollToStudent(s1)}>
                        <span class="font-medium text-md-error">{s1.vorname} {s1.nachname} und {s2.vorname} {s2.nachname}</span>
                        <span class="text-md-on-surface-variant">({domainState.anzeigeName(klasse)})</span>
                        {#if grund}<span class="block text-body-small text-md-on-surface-variant">{grund}</span>{/if}
                    </button>
                {/each}
            </div>
        {/if}

        <div>
            {@render ueberschrift(`Ohne Wunschkind (${ohneWunsch.length})`)}
            {#each ohneWunsch as s (s.id)}
                {@render kindKnopf(s)}
            {:else}
                <p class="text-md-on-surface-variant">Jedes Kind, bei dem es möglich ist, hat mindestens ein Wunschkind in der Klasse.</p>
            {/each}
        </div>

        {#if wuerfe.length > 1}
            <div>
                {@render ueberschrift('Letzte Würfe')}
                <!-- Dieselben Spalten in jeder Zeile, damit sich die Zahlen untereinander vergleichen lassen. -->
                {#each wuerfe as wurf (wurf.nr)}
                    {const aktiv = $derived(domainState.aktiverWurf[uiState.activeTab] === wurf.nr)}
                    {const z = $derived(aktiv ? domainState.kennzahlen : wurf.kennzahlen)}
                    {const maengel = $derived(z.konflikte + z.ueberfuellt)}
                    <button
                        type="button"
                        class="antippbar w-full grid grid-cols-[2rem_3rem_1fr_auto] items-center py-1.5 pointer-coarse:py-3 px-2 rounded-md-small text-left {aktiv ? 'bg-md-secondary-container text-md-on-secondary-container' : ''}"
                        aria-pressed={aktiv}
                        title={aktiv ? 'Dieser Wurf ist gerade zu sehen' : 'Diesen Wurf zurückholen'}
                        disabled={!domainState.kannEinteilen}
                        onclick={() => { if (!aktiv) domainState.nachRueckfrage(`Wurf ${wurf.nr} zurückholen`, () => domainState.zeigeWurf(uiState.activeTab, wurf.nr)); }}
                    >
                        <strong>{wurf.nr}</strong>
                        <span>{z.quote} %</span>
                        <span>{z.ohneWunsch} ohne</span>
                        {#if maengel > 0}
                            <span role="img" class="material-symbols-rounded text-[18px] text-md-error" title="{z.konflikte} Trennungs-Konflikte, {z.ueberfuellt} überfüllte Klassen">warning</span>
                        {/if}
                    </button>
                {/each}
            </div>
        {/if}

        <div>
            {@render ueberschrift('Zeichen')}
            <ul class="space-y-1 text-md-on-surface-variant">
                {@render zeichen('erfuellt', 'Wunsch erfüllt')}
                {@render zeichen('offen', 'Wunsch nicht erfüllt')}
                {@render zeichen('unmoeglich', 'Wunsch nicht möglich', 'Das Wunschkind ist im anderen Zweig, gehört in eine andere Musikklasse oder soll von diesem Kind getrennt sein')}
                {@render zeichen('unbekannt', 'Name steht nicht in der Liste')}
                <li class="flex items-center gap-2"><span class="w-2 flex justify-center"><span class="w-0.75 h-3.5 bg-md-warnung"></span></span>kein Wunsch erfüllt</li>
            </ul>
        </div>

        {#if uiState.showStatsPane}<LiveStats />{/if}
    {/if}
</aside>
