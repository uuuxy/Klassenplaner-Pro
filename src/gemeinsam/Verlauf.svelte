<script lang="ts">
    import { untrack } from 'svelte';
    import ConfirmModal from '../lib/components/ConfirmModal.svelte';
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
    let zurueckholen = $state.raw<Verlaufszeile | null>(null);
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
    const uhrzeit = (z: Verlaufszeile) => new Date(z.zeit).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
</script>

<svelte:window onkeydown={(e) => { if (e.key === 'Escape' && !zurueckholen) onZu(); }} />

<aside class="fixed inset-y-0 right-0 z-1000 w-full max-w-sm bg-md-surface-lowest border-l border-md-outline-variant/40 shadow-lg flex flex-col print:hidden" aria-label="Verlauf">
    <div class="p-4 pb-3 border-b border-md-outline-variant/30">
        <div class="flex items-center justify-between mb-3">
            <h2 class="m-0 text-lg font-bold text-md-on-surface font-google">Verlauf</h2>
            <button type="button" class="p-1.5 rounded-md-full bg-transparent border-0 text-md-on-surface-variant hover:bg-md-surface-low cursor-pointer flex" onclick={onZu} aria-label="Verlauf schließen">
                <span class="material-symbols-rounded text-[20px]">close</span>
            </button>
        </div>
        <input
            type="search" placeholder="Kind oder Person suchen" aria-label="Kind oder Person suchen" bind:value={suche}
            class="w-full px-4 py-2 rounded-md-full border border-md-outline-variant bg-md-surface-low text-md-on-surface text-xs outline-none focus:border-md-primary focus:ring-1 focus:ring-md-primary"
        >
    </div>
    <div class="flex-1 overflow-y-auto px-4 pb-4">
        {#if fehler}<p class="text-sm text-md-error" role="alert">{fehler}</p>{/if}
        {#each zeilen as z, i (z.nr)}
            {@const was = getan(z.art, z.zweig, m.benennung)}
            {#if i === 0 || tag(z) !== tag(zeilen[i - 1])}
                <h3 class="m-0 mt-4 mb-1 text-xs font-bold text-md-on-surface-variant">{tagesname(z)}</h3>
            {/if}
            <div class="flex gap-2.5 py-2 border-b border-md-outline-variant/20">
                <Person p={z.person.p} text={z.person.kuerzel} klein />
                <div class="min-w-0 flex-1 text-xs leading-relaxed text-md-on-surface">
                    <div><span class="font-semibold">{z.person.name}</span>{was ? ` hat ${was}` : ''}</div>
                    {#each einzelheiten(z, m.benennung) as satz}<div class="text-md-on-surface-variant wrap-break-word">{satz}</div>{/each}
                    {#if z.davor && m.darfEinteilen}
                        <button type="button" class="mt-1 p-0 bg-transparent border-0 text-md-primary font-semibold cursor-pointer" onclick={() => zurueckholen = z}>Stand davor zurückholen</button>
                    {/if}
                </div>
                <time class="text-[11px] text-md-on-surface-variant shrink-0" datetime={z.zeit}>{uhrzeit(z)}</time>
            </div>
        {:else}
            {#if geladen && !fehler}
                <p class="mt-6 text-sm text-center text-md-on-surface-variant">{gesucht ? 'Dazu steht nichts im Verlauf.' : 'Noch hat niemand etwas geändert.'}</p>
            {/if}
        {/each}
        {#if mehr}
            <button type="button" class="mt-3 w-full py-2 rounded-md-full border border-md-outline-variant bg-transparent text-md-primary text-xs font-semibold cursor-pointer hover:bg-md-surface-low" onclick={() => hole(zeilen.at(-1)?.nr)}>Ältere zeigen</button>
        {/if}
    </div>
</aside>

<div class="relative z-2000">
    <ConfirmModal
        show={zurueckholen !== null}
        title="Den Plan von davor zurückholen?"
        message={`Er ersetzt für alle, was jetzt zu sehen ist. Auch das lässt sich hier im Verlauf wieder zurückholen. ${m.werNochDa}`}
        confirmText="Zurückholen"
        onConfirm={() => { m.holeDavor(zurueckholen!.nr); zurueckholen = null; }}
        onCancel={() => zurueckholen = null}
    />
</div>
