<script lang="ts">
    import type { Student } from '../types';
    import type { Vorschlag } from '../algorithm/vorschlaege';
    import { uiState, domainState } from '../state/index';
    import { konfliktGrund } from '../state/warnungen.svelte';
    import { getEffectiveSize, musikprofil, profilKlassenRolle } from '../algorithm/klassen';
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
            .sort((a, b) => a.fullname.localeCompare(b.fullname, 'de'))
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
        return k && !v.ueberfuellt ? `Platz frei (${getEffectiveSize(k)}/${k.max})` : '';
    }
</script>

{#snippet ueberschrift(text: string)}
    <h3 class="text-xs font-bold text-md-on-surface m-0 mb-1 font-google">{text}</h3>
{/snippet}

{#snippet kindKnopf(s: Student)}
    <button
        type="button"
        class="w-full flex justify-between gap-2 py-1 pointer-coarse:py-2.5 px-1.5 rounded-sm text-left hover:bg-md-surface-high cursor-pointer"
        onclick={() => uiState.scrollToStudent(s)}
        onmouseenter={() => uiState.hoveredStudent = s}
        onmouseleave={() => uiState.hoveredStudent = null}
    >
        <span class="truncate">{s.nachname}, {s.vorname}</span>
        <span class="text-md-on-surface-variant shrink-0">{domainState.anzeigeName(s.zugewiesenZu ?? '')}</span>
    </button>
{/snippet}

<aside
    aria-label={kind ? 'Gewähltes Kind' : 'Hinweise zur Einteilung'}
    class="text-xs text-md-on-surface bg-md-surface-low border border-md-outline-variant/30 p-3 overflow-y-auto lg:w-72 lg:shrink-0 lg:sticky lg:top-3 lg:max-h-[calc(100vh-1.5rem)] lg:rounded-md-medium {kind ? 'max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-40 max-lg:max-h-[55vh] max-lg:shadow-lg max-lg:rounded-t-md-medium' : 'rounded-md-medium'}"
>
    {#if kind}
        <div class="flex items-center justify-between mb-1.5">
            {@render ueberschrift('Gewähltes Kind')}
            <button
                type="button"
                class="p-1.5 pointer-coarse:p-3 -mr-1 rounded-md-full hover:bg-md-surface-high/50 text-md-on-surface-variant cursor-pointer flex"
                onclick={() => uiState.gewaehltId = null}
                title="Auswahl aufheben (Esc)"
                aria-label="Auswahl aufheben"
            >
                <span class="material-symbols-rounded text-[16px]">close</span>
            </button>
        </div>
        <StudentCard student={kind} detail />

        {#if domainState.darfEinteilen}
        <div class="mt-4">
            {@render ueberschrift('Wohin verschieben?')}
            {#each vorschlaege as v (v.klasse)}
                {@const dagegen = einwaende(v)}
                {@const bessert = v.wuensche > 0 || v.ohneWunsch < 0}
                {@const lohnt = bessert && v.wuensche >= 0 && v.ohneWunsch <= 0 && dagegen.length === 0}
                <button
                    type="button"
                    class="w-full flex gap-2.5 py-1.5 pointer-coarse:py-3 px-1.5 rounded-md-small text-left hover:bg-md-surface-high cursor-pointer"
                    onclick={() => uebernimm(v)}
                >
                    <strong class="shrink-0 min-w-10">{domainState.anzeigeName(v.klasse)}</strong>
                    <span class="min-w-0">
                        <span class={lohnt ? 'text-green-700 font-semibold' : 'text-md-on-surface-variant'}>{wirkung(v)}</span>
                        {#each dagegen as text}<span class="block text-[11px] text-md-error">{text}</span>{/each}
                        <span class="block text-[11px] text-md-on-surface-variant">{vorgang(v)}</span>
                    </span>
                </button>
            {:else}
                <p class="m-0 text-md-on-surface-variant">
                    {kind.schulform === 'schwebend' ? 'Der Zweig steht noch nicht fest. Er lässt sich über „Bearbeiten" setzen.' : 'In diesem Zweig gibt es keine andere Klasse.'}
                </p>
            {/each}
        </div>
        {/if}
    {:else}
        <p class="m-0 mb-4 text-md-on-surface-variant leading-relaxed">
            {domainState.darfEinteilen ? 'Kind anklicken für Einzelheiten und Vorschläge, oder in eine andere Klasse ziehen.' : 'Kind anklicken für Einzelheiten.'}
        </p>

        {#if konflikte.length > 0}
            <div class="mb-4">
                {@render ueberschrift(`Trennungs-Konflikte (${konflikte.length})`)}
                {#each konflikte as { s1, s2, klasse } (`${s1.id}-${s2.id}`)}
                    {@const grund = konfliktGrund(s1, s2)}
                    <button
                        type="button"
                        class="w-full block py-1 pointer-coarse:py-2.5 px-1.5 rounded-sm text-left hover:bg-md-surface-high cursor-pointer"
                        onclick={() => uiState.scrollToStudent(s1)}
                    >
                        <span class="font-semibold text-md-error">{s1.vorname} {s1.nachname} und {s2.vorname} {s2.nachname}</span>
                        <span class="text-md-on-surface-variant">({domainState.anzeigeName(klasse)})</span>
                        {#if grund}<span class="block text-[11px] text-md-on-surface-variant leading-snug">{grund}</span>{/if}
                    </button>
                {/each}
            </div>
        {/if}

        <div class="mb-4">
            {@render ueberschrift(`Ohne Wunschkind (${ohneWunsch.length})`)}
            {#each ohneWunsch as s (s.id)}
                {@render kindKnopf(s)}
            {:else}
                <p class="m-0 text-md-on-surface-variant">Jedes Kind, bei dem es möglich ist, hat mindestens ein Wunschkind in der Klasse.</p>
            {/each}
        </div>

        {#if wuerfe.length > 1}
            <div class="mb-4">
                {@render ueberschrift('Letzte Würfe')}
                <!-- Dieselben Spalten in jeder Zeile, damit sich die Zahlen untereinander vergleichen lassen. -->
                {#each wuerfe as wurf (wurf.nr)}
                    {@const aktiv = domainState.aktiverWurf[uiState.activeTab] === wurf.nr}
                    {@const z = aktiv ? domainState.kennzahlen : wurf.kennzahlen}
                    {@const maengel = z.konflikte + z.ueberfuellt}
                    <button
                        type="button"
                        class="w-full grid grid-cols-[2rem_3rem_1fr_auto] items-center py-1 pointer-coarse:py-2.5 px-1.5 rounded-sm text-left cursor-pointer {aktiv ? 'bg-md-primary-container text-md-on-primary-container' : 'hover:bg-md-surface-high'}"
                        aria-pressed={aktiv}
                        title={aktiv ? 'Dieser Wurf ist gerade zu sehen' : 'Diesen Wurf zurückholen'}
                        disabled={!domainState.darfEinteilen}
                        onclick={() => { if (!aktiv) domainState.nachRueckfrage(`Wurf ${wurf.nr} zurückholen`, () => domainState.zeigeWurf(uiState.activeTab, wurf.nr)); }}
                    >
                        <strong>{wurf.nr}</strong>
                        <span>{z.quote} %</span>
                        <span>{z.ohneWunsch} ohne</span>
                        {#if maengel > 0}
                            <span class="material-symbols-rounded text-[14px] text-md-error" title="{z.konflikte} Trennungs-Konflikte, {z.ueberfuellt} überfüllte Klassen">warning</span>
                        {/if}
                    </button>
                {/each}
            </div>
        {/if}

        <div>
            {@render ueberschrift('Zeichen')}
            <ul class="m-0 p-0 list-none space-y-1 text-md-on-surface-variant">
                <li class="flex items-center gap-2"><Wunschmarke stand="erfuellt" />Wunsch erfüllt</li>
                <li class="flex items-center gap-2"><Wunschmarke stand="offen" />Wunsch nicht erfüllt</li>
                <li class="flex items-center gap-2" title="Das Wunschkind ist im anderen Zweig, gehört in eine andere Musikklasse oder soll von diesem Kind getrennt sein"><Wunschmarke stand="unmoeglich" />Wunsch nicht möglich</li>
                <li class="flex items-center gap-2"><Wunschmarke stand="unbekannt" />Name steht nicht in der Liste</li>
                <li class="flex items-center gap-2"><span class="w-0.75 h-3 bg-amber-600 mx-0.5 shrink-0"></span>kein Wunsch erfüllt</li>
            </ul>
        </div>

        {#if uiState.showStatsPane}
            <div class="mt-4 -mx-1"><LiveStats /></div>
        {/if}
    {/if}
</aside>
