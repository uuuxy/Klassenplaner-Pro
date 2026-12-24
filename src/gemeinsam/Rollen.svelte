<script lang="ts">
    import ConfirmModal from '../lib/components/ConfirmModal.svelte';
    import Rahmen, { feld, karte, knopf, leiserKnopf } from './Rahmen.svelte';
    import { frage, sitzung, type Absage } from './sitzung.svelte';

    /** Wer mitarbeiten darf und was: eine Zeile je Person, jede mit genau einer Rolle. Alles gilt sofort. */
    interface Person { konto: string; name: string; rolle: string }
    interface Rolle { id: string; name: string; rechte: string }
    interface Liste { rollen: Rolle[]; personen: Person[] }

    /** Steht in den Einstellungen des Servers und ist hier nicht zu ändern, siehe `server/rollen.go`. */
    const ADMIN = 'admin';

    let liste = $state.raw<Liste>({ rollen: [], personen: [] });
    let waehlbar = $derived(liste.rollen.filter(r => r.id !== ADMIN));
    let fehler = $state('');
    let entfernt = $state.raw<Person | null>(null);
    let dialog = $state<HTMLDialogElement>();
    let neu = $state({ konto: '', rolle: 'klasse6' });

    async function hole(aenderung?: { konto: string; rolle: string }) {
        try {
            liste = await frage<Liste>('/api/rollen', aenderung);
            fehler = '';
            return true;
        } catch (e) {
            // Abgelaufen oder selbst nicht mehr berechtigt: Von vorn, dort steht, wie es weitergeht.
            if ([401, 403].includes((e as Absage).code)) location.reload();
            fehler = (e as Absage).message;
            return false;
        }
    }
    void hole();

    async function fuegeHinzu(e: SubmitEvent) {
        e.preventDefault();
        if (await hole({ ...neu })) dialog?.close();
    }

    const name = (x: Person) => (x.konto === sitzung.ich?.konto ? sitzung.ich.name : x.name) || x.konto;
    const kuerzel = (x: Person) => name(x).split(/[ .]/).filter((w, i, alle) => w && (i === 0 || i === alle.length - 1)).map(w => w[0]).join('').toUpperCase();
    const rechte = (rolle: string) => liste.rollen.find(r => r.id === rolle)?.rechte;
    const zelle = 'px-5 max-sm:px-2 py-3 text-left';
</script>

<!-- Wer sich inzwischen angemeldet hat, steht da, sobald man wieder hersieht. -->
<svelte:window onfocus={() => { if (!dialog?.open) void hole(); }} />

{#snippet meldung()}
    {#if fehler}<p class="m-0 my-4 text-sm text-md-error font-medium" role="alert">{fehler}</p>{/if}
{/snippet}

<Rahmen>
    <section class="max-w-5xl mx-auto">
        <div class="flex flex-wrap items-center justify-between gap-4 mb-5">
            <h2 class="m-0 flex items-center gap-1 text-2xl font-bold text-md-on-surface font-google">
                <a class="flex p-2 -ml-2 rounded-md-full text-md-on-surface-variant hover:bg-md-surface-container no-underline" href="/" aria-label="Zurück" title="Zurück"><span class="material-symbols-rounded text-[24px]">arrow_back</span></a>
                Rollen und Rechte
            </h2>
            <button type="button" class={knopf} onclick={() => dialog?.showModal()}>
                <span class="material-symbols-rounded text-[20px]">person_add</span>Person hinzufügen
            </button>
        </div>
        {@render meldung()}
        <div class="{karte} overflow-x-auto">
            <table class="w-full border-collapse text-sm text-md-on-surface">
                <thead class="bg-md-surface-low text-xs text-md-on-surface-variant">
                    <tr>
                        <th class="{zelle} font-semibold w-[34%]">Person</th>
                        <th class="{zelle} font-semibold w-[27%]">Rolle</th>
                        <th class="{zelle} font-semibold max-sm:hidden">Rechte</th>
                        <th class="w-16 max-sm:w-10"><span class="sr-only">Entfernen</span></th>
                    </tr>
                </thead>
                <tbody>
                    {#each liste.personen as x (x.konto)}
                        {@const ich = x.konto === sitzung.ich?.konto}
                        <tr class="border-t border-md-outline-variant/30">
                            <td class={zelle}>
                                <span class="flex items-center gap-3">
                                    <span class="max-sm:hidden w-9 h-9 shrink-0 inline-flex items-center justify-center rounded-md-full bg-md-primary-container text-md-on-primary-container text-xs font-bold" aria-hidden="true">{kuerzel(x)}</span>
                                    <span class="min-w-0">
                                        <span class="block font-semibold">{name(x)}{#if ich}<span class="ml-1 font-normal text-md-on-surface-variant">(du)</span>{/if}</span>
                                        <span class="block text-xs text-md-on-surface-variant">{x.name || ich || x.rolle === ADMIN ? x.konto : 'noch nicht angemeldet'}</span>
                                    </span>
                                </span>
                            </td>
                            <td class={zelle}>
                                {#if ich || x.rolle === ADMIN}
                                    {liste.rollen.find(r => r.id === x.rolle)?.name}
                                {:else}
                                    <select
                                        class="w-full min-w-42 px-3 max-sm:px-1.5 py-2 rounded-md-small border border-md-outline-variant hover:border-md-primary bg-md-surface-lowest text-md-on-surface text-sm cursor-pointer outline-none focus:border-md-primary"
                                        aria-label="Rolle von {name(x)}"
                                        value={x.rolle}
                                        onchange={async (e) => { const wahl = e.currentTarget; if (!await hole({ konto: x.konto, rolle: wahl.value })) wahl.value = x.rolle; }}
                                    >
                                        {#if !x.rolle}<option value="" disabled hidden>Rolle wählen</option>{/if}
                                        {#each waehlbar as r (r.id)}<option value={r.id}>{r.name}</option>{/each}
                                    </select>
                                {/if}
                            </td>
                            <td class="{zelle} text-md-on-surface-variant max-sm:hidden">
                                {#if x.rolle}{rechte(x.rolle)}{:else}<span class="inline-block bg-amber-50 text-amber-800 border border-amber-200 rounded-md-full px-3 py-1 text-xs font-semibold">wartet auf eine Rolle</span>{/if}
                            </td>
                            <td class="pr-4 max-sm:pr-1 text-right">
                                {#if x.rolle !== ADMIN && !ich}
                                    <button
                                        type="button" class="inline-flex p-2 rounded-md-full bg-transparent border-0 text-md-on-surface-variant hover:bg-md-error-container hover:text-md-on-error-container transition-colors cursor-pointer"
                                        aria-label="{name(x)} entfernen" title="Entfernen"
                                        onclick={() => x.rolle ? (entfernt = x) : hole({ konto: x.konto, rolle: '' })}
                                    ><span class="material-symbols-rounded text-[20px]">delete</span></button>
                                {/if}
                            </td>
                        </tr>
                    {/each}
                </tbody>
            </table>
        </div>
    </section>
</Rahmen>

<dialog
    bind:this={dialog} aria-labelledby="neue-person" onclose={() => { fehler = ''; neu.konto = ''; }}
    class="m-auto w-[calc(100%-2rem)] max-w-md p-7 border-0 rounded-md-large shadow-lg bg-md-surface-lowest text-md-on-surface backdrop:bg-black/40"
>
    <form onsubmit={fuegeHinzu}>
        <h2 id="neue-person" class="m-0 mb-5 text-xl font-bold font-google">Person hinzufügen</h2>
        <label class="block text-xs font-semibold text-md-on-surface-variant">Anmeldename
            <input class={feld} type="text" autocapitalize="none" autocomplete="off" spellcheck="false" required bind:value={neu.konto}>
        </label>
        <p class="mt-1.5 mb-5 text-xs text-md-on-surface-variant">{sitzung.start?.probe ? 'Beim Ausprobieren gilt jeder Name, das Passwort ist „probe“.' : 'Derselbe wie beim Schulkonto.'}</p>
        <label class="block text-xs font-semibold text-md-on-surface-variant">Rolle
            <select class="{feld} cursor-pointer" bind:value={neu.rolle}>
                {#each waehlbar as r (r.id)}<option value={r.id}>{r.name}</option>{/each}
            </select>
        </label>
        <p class="mt-1.5 mb-0 text-xs text-md-on-surface-variant">{rechte(neu.rolle)}</p>
        {@render meldung()}
        <div class="flex justify-end gap-2 mt-7">
            <button type="button" class={leiserKnopf} onclick={() => dialog?.close()}>Abbrechen</button>
            <button type="submit" class={knopf}>Hinzufügen</button>
        </div>
    </form>
</dialog>

<ConfirmModal
    show={entfernt !== null}
    title="{entfernt ? name(entfernt) : ''} entfernen?"
    message="Der Zugang endet sofort. Am Plan ändert sich dadurch nichts."
    confirmText="Entfernen"
    onConfirm={() => { if (entfernt) void hole({ konto: entfernt.konto, rolle: '' }); entfernt = null; }}
    onCancel={() => entfernt = null}
/>
