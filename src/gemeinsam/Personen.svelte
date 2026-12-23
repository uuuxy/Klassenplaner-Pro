<script lang="ts">
    import { frage, sitzung, type Absage } from './sitzung.svelte';

    /** Wer hat welche Rolle. Änderungen gelten sofort, auch in Fenstern, die schon offen sind. */
    let { onZu }: { onZu: () => void } = $props();

    interface Zeile { konto: string; name: string; rollen: string[]; fest?: boolean }
    interface Liste { rollen: { id: string; name: string; beschreibung: string }[]; personen: Zeile[]; wartend: Zeile[] }

    let liste = $state.raw<Liste | null>(null);
    let fehler = $state('');
    let neu = $state('');

    // Wer auf eine Rolle wartet, steht oben. Danach bleibt die Reihenfolge, solange die Liste offen ist:
    // Sonst spränge die Zeile unter dem Mauszeiger weg, sobald jemand die letzte Rolle verliert.
    const reihe: string[] = [];
    let zeilen = $derived.by(() => {
        const alle = liste ? [...liste.wartend, ...liste.personen] : [];
        for (const x of alle) if (!reihe.includes(x.konto)) reihe.push(x.konto);
        return alle.sort((a, b) => reihe.indexOf(a.konto) - reihe.indexOf(b.konto));
    });

    // Eine Anfrage nach der anderen: So zeigt die letzte Antwort auch bei schnellen Klicks den letzten Stand.
    let vorige: Promise<unknown> = Promise.resolve();
    function hole(schritt?: { konto: string; rolle: string; an: boolean }): Promise<boolean> {
        const diese = vorige.then(async () => {
            try {
                liste = await frage<Liste>('/api/rollen', schritt);
                fehler = '';
                return true;
            } catch (e) {
                fehler = (e as Absage).message;
                return false;
            }
        });
        vorige = diese;
        return diese;
    }
    void hole();

    async function setze(konto: string, rolle: string, feld: HTMLInputElement) {
        const an = feld.checked;
        // Abgelehnt: Der Haken zeigt wieder, was wirklich gilt.
        if (!(await hole({ konto, rolle, an }))) feld.checked = !an;
    }

    async function nimmAuf(rolle: string) {
        if (neu.trim() && await hole({ konto: neu.trim(), rolle, an: true })) neu = '';
    }
</script>

<svelte:window onkeydown={(e) => { if (e.key === 'Escape') onZu(); }} />

<div class="fixed inset-0 z-1000 bg-black/40 flex items-center justify-center p-4 print:hidden">
    <div class="bg-md-surface-lowest border border-md-outline-variant/30 rounded-md-large shadow-lg w-full max-w-3xl max-h-[85vh] flex flex-col" role="dialog" aria-modal="true" aria-label="Personen und Rollen">
        <div class="flex items-center justify-between p-6 pb-3">
            <h2 class="m-0 text-xl font-bold text-md-on-surface font-google">Personen und Rollen</h2>
            <button type="button" class="p-1.5 rounded-md-full bg-transparent border-0 text-md-on-surface-variant hover:bg-md-surface-low cursor-pointer flex" onclick={onZu} aria-label="Schließen">
                <span class="material-symbols-rounded text-[22px]">close</span>
            </button>
        </div>
        <div class="overflow-y-auto px-6 pb-6">
            {#if fehler}<p class="m-0 mb-3 text-sm text-md-error font-medium" role="alert">{fehler}</p>{/if}
            {#if liste}
                {@const rollen = liste.rollen}
                <table class="w-full border-collapse text-xs text-md-on-surface">
                    <thead>
                        <tr class="align-bottom">
                            <th class="text-left font-semibold py-2 pr-3">Person</th>
                            {#each rollen as r (r.id)}<th class="font-semibold py-2 px-2 w-28" title={r.beschreibung}>{r.name}</th>{/each}
                        </tr>
                    </thead>
                    <tbody>
                        {#each zeilen as x (x.konto)}
                            {@const eigene = x.konto === sitzung.ich?.konto}
                            <tr class="border-t border-md-outline-variant/30">
                                <th class="text-left font-normal py-2 pr-3">
                                    <span class="block font-semibold">{x.name || x.konto}</span>
                                    <span class="block text-md-on-surface-variant">
                                        {x.konto}{eigene ? ' · das bist du' : ''}{x.fest ? ' · darf in jedem Fall Rollen vergeben' : ''}
                                        {#if x.rollen.length === 0}<span class="font-semibold text-amber-800"> · wartet auf eine Rolle</span>{/if}
                                    </span>
                                </th>
                                {#each rollen as r (r.id)}
                                    <td class="text-center py-2 px-2">
                                        <input
                                            type="checkbox" class="w-4.5 h-4.5 accent-md-primary cursor-pointer disabled:cursor-not-allowed"
                                            checked={x.rollen.includes(r.id)} disabled={eigene}
                                            aria-label="{x.name || x.konto}: {r.name}"
                                            onchange={(e) => setze(x.konto, r.id, e.currentTarget)}
                                        >
                                    </td>
                                {/each}
                            </tr>
                        {/each}
                    </tbody>
                </table>
                <ul class="mt-5 mb-0 p-0 list-none text-xs text-md-on-surface-variant flex flex-col gap-1">
                    {#each rollen as r (r.id)}<li><span class="font-semibold text-md-on-surface">{r.name}:</span> {r.beschreibung}</li>{/each}
                </ul>
                {#if !sitzung.start?.probe}
                    <div class="mt-5 pt-4 border-t border-md-outline-variant/30">
                        <label class="block text-xs font-semibold text-md-on-surface">Jemanden vorab eintragen
                            <input type="text" placeholder="Anmeldename" autocapitalize="none" spellcheck="false" bind:value={neu} class="block mt-1 w-64 max-w-full px-3 py-2 rounded-md-small border border-md-outline bg-md-surface-lowest text-md-on-surface text-xs">
                        </label>
                        <div class="flex flex-wrap gap-2 mt-2">
                            {#each rollen as r (r.id)}
                                <button type="button" disabled={!neu.trim()} class="px-3 py-1.5 rounded-md-full border border-md-outline-variant bg-transparent text-md-primary text-xs font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed" onclick={() => nimmAuf(r.id)}>als {r.name}</button>
                            {/each}
                        </div>
                        <p class="m-0 mt-2 text-xs text-md-on-surface-variant">Nötig ist das nicht: Wer sich zum ersten Mal anmeldet, erscheint hier von selbst.</p>
                    </div>
                {/if}
            {/if}
        </div>
    </div>
</div>
