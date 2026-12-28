<script lang="ts">
    import { untrack } from 'svelte';
    import ConfirmModal from '../lib/components/ConfirmModal.svelte';
    import { holeFokus } from '../lib/fokus';
    import { domainState } from '../lib/state/index';
    import type { Mitarbeit } from './mitarbeit.svelte';
    import Person from './Person.svelte';
    import { frage, type Absage, type PlanId } from './sitzung.svelte';
    import { einzelheiten, getan, type Verlaufszeile } from './verlaufstext';

    /** Wer hat wann was geändert. Neue Schritte kommen von selbst dazu. */
    let { m, plan, onZu }: { m: Mitarbeit; plan: PlanId; onZu: () => void } = $props();

    let zeilen = $state.raw<Verlaufszeile[]>([]);
    let mehr = $state(false);
    let suche = $state('');
    let fehler = $state('');
    let geladen = $state(false);
    /** Der Plan vor der Änderung mit dieser Nummer soll wiederkommen, die Rückfrage steht offen. */
    let zurueckholen = $state.raw<{ nr: number; welchen: string } | null>(null);
    let gesucht = $state('');
    let anfrage = 0;

    async function hole(vor = 0) {
        const eigene = ++anfrage, wonach = suche.trim();
        try {
            const a = await frage<{ zeilen: Verlaufszeile[]; mehr: boolean }>(
                `/api/plan/${plan}/verlauf?vor=${vor}&suche=${encodeURIComponent(wonach)}`);
            if (eigene !== anfrage) return;
            const letzte = a.zeilen.at(-1)?.nr ?? 0;
            // Was schon weiter unten aufgeblättert war, bleibt stehen, wenn oben etwas dazukommt.
            const aeltere = vor === 0 && a.mehr && wonach === gesucht ? zeilen.filter(z => z.nr < letzte) : [];
            if (aeltere.length === 0) mehr = a.mehr;
            zeilen = vor > 0 ? [...zeilen, ...a.zeilen] : [...a.zeilen, ...aeltere];
            gesucht = wonach;
            fehler = '';
        } catch (e) {
            fehler = (e as Absage).message;
        }
        geladen = true;
    }

    $effect(() => {
        void m.nr;
        void suche;
        const wecker = setTimeout(hole, untrack(() => geladen) ? 250 : 0);
        return () => clearTimeout(wecker);
    });

    const tag = (z: Verlaufszeile) => new Date(z.zeit).toDateString();
    function tagesname(z: Verlaufszeile) {
        const gestern = new Date();
        if (tag(z) === gestern.toDateString()) return 'Heute';
        gestern.setDate(gestern.getDate() - 1);
        if (tag(z) === gestern.toDateString()) return 'Gestern';
        return new Date(z.zeit).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
    }
    const datum = (z: Verlaufszeile) => new Date(z.zeit).toLocaleDateString('de-DE', { day: 'numeric', month: 'long' });
    const uhrzeit = (z: Verlaufszeile) => new Date(z.zeit).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
</script>

<svelte:window onkeydown={(e) => { if (e.key === 'Escape' && !zurueckholen) onZu(); }} />

<!-- Ein Seitenblatt neben dem Plan, der bedienbar bleibt. Auch dafür ist die Rolle bei Google „dialog“. -->
<div
    class="fixed inset-y-0 right-0 z-1000 w-full max-w-sm bg-md-schwebend rounded-l-md-large max-sm:rounded-none shadow-[0_0_16px_rgb(0_0_0/0.25)] flex flex-col outline-none print:hidden"
    role="dialog" aria-label="Verlauf" tabindex="-1" {@attach holeFokus}
>
    <div class="px-6 pt-4 pb-3">
        <div class="flex items-center justify-between mb-3">
            <h2 class="text-title-large">Verlauf</h2>
            <button type="button" class="symbolknopf -mr-2" onclick={onZu} aria-label="Verlauf schließen" title="Schließen">
                <span aria-hidden="true" class="material-symbols-rounded">close</span>
            </button>
        </div>
        <div class="suchfeld">
            <span aria-hidden="true" class="material-symbols-rounded">search</span>
            <input type="search" placeholder="Kind oder Person suchen" aria-label="Kind oder Person suchen" bind:value={suche}>
        </div>
    </div>
    <div class="flex-1 overflow-y-auto px-6 pb-6">
        {#if fehler}<p class="text-md-error" role="alert">{fehler}</p>{/if}
        {#each zeilen as z, i (z.nr)}
            {const was = $derived(getan(z.art, z.zweig, m.benennung))}
            {const danach = $derived(zeilen[i - 1] as Verlaufszeile | undefined)}
            {#if !danach || tag(z) !== tag(danach)}
                <div class="mt-4 mb-1 min-h-8 flex items-center justify-between gap-2">
                    <h3 class="text-title-small text-md-on-surface-variant">{tagesname(z)}</h3>
                    <!-- Beim Suchen fehlen Zeilen dazwischen, und der Stand gehörte zu einem anderen Tag. -->
                    {#if danach?.ersteAmTag && danach.nr === z.nr + 1 && domainState.kannEinteilen}
                        <button
                            type="button" class="knopf klein -mr-3" title="Den Plan, wie er am Ende dieses Tages war"
                            onclick={() => zurueckholen = { nr: danach.nr, welchen: `vom ${datum(z)}, ${uhrzeit(z)} Uhr,` }}
                        >Stand zurückholen</button>
                    {/if}
                </div>
            {/if}
            <div class="flex gap-3 py-2.5">
                <Person p={z.person.p} text={z.person.kuerzel} klein />
                <div class="min-w-0 flex-1">
                    <div><span class="font-medium">{z.person.name}</span>{was ? ` hat ${was}` : ''}</div>
                    {#each einzelheiten(z, m.benennung) as satz}<div class="text-md-on-surface-variant wrap-break-word">{satz}</div>{/each}
                    {#if z.davor && domainState.kannEinteilen}
                        <button type="button" class="knopf klein -ml-3" onclick={() => zurueckholen = { nr: z.nr, welchen: 'von davor' }}>Stand davor zurückholen</button>
                    {/if}
                </div>
                <time class="shrink-0 text-body-small leading-5 text-md-on-surface-variant" datetime={z.zeit}>{uhrzeit(z)}</time>
            </div>
        {:else}
            {#if geladen && !fehler}
                <p class="mt-6 text-center text-md-on-surface-variant">{gesucht ? 'Dazu steht nichts im Verlauf.' : 'Noch hat niemand etwas geändert.'}</p>
            {/if}
        {/each}
        {#if mehr}
            <button type="button" class="knopf rand w-full mt-3" onclick={() => hole(zeilen.at(-1)?.nr)}>Ältere zeigen</button>
        {/if}
    </div>
</div>

<ConfirmModal
    show={zurueckholen !== null}
    title="Den Plan {zurueckholen?.welchen} zurückholen?"
    message={`Er ersetzt für alle, was jetzt zu sehen ist. Auch das lässt sich hier im Verlauf wieder zurückholen. ${m.werNochDa}`}
    confirmText="Zurückholen"
    onConfirm={() => { m.holeDavor(zurueckholen!.nr); zurueckholen = null; }}
    onCancel={() => zurueckholen = null}
/>
