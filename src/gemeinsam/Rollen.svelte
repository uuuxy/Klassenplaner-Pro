<script lang="ts">
    import ConfirmModal from '../lib/components/ConfirmModal.svelte';
    import Dialog from '../lib/components/Dialog.svelte';
    import Rahmen from './Rahmen.svelte';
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
    let offen = $state(false);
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
        if (await hole({ ...neu })) schliesse();
    }

    function schliesse() {
        offen = false;
        fehler = '';
        neu.konto = '';
    }

    const name = (x: Person) => (x.konto === sitzung.ich?.konto ? sitzung.ich.name : x.name) || x.konto;
    const kuerzel = (x: Person) => name(x).split(/[ .]/).filter((w, i, alle) => w && (i === 0 || i === alle.length - 1)).map(w => w[0]).join('').toUpperCase();
    const rechte = (rolle: string) => liste.rollen.find(r => r.id === rolle)?.rechte;
    const zelle = 'px-6 max-sm:px-3 py-3 text-left';
</script>

<!-- Wer sich inzwischen angemeldet hat, steht da, sobald man wieder hersieht. -->
<svelte:window onfocus={() => { if (!offen) void hole(); }} />

<Rahmen>
    <section class="max-w-5xl mx-auto">
        <div class="flex flex-wrap items-center justify-between gap-4 py-3">
            <h2 class="flex items-center gap-2 text-headline-small">
                <a class="symbolknopf -ml-2" href="/" aria-label="Zurück" title="Zurück"><span aria-hidden="true" class="material-symbols-rounded">arrow_back</span></a>
                Rollen und Rechte
            </h2>
            <button type="button" class="knopf voll" onclick={() => offen = true}>
                <span aria-hidden="true" class="material-symbols-rounded">person_add</span>Person hinzufügen
            </button>
        </div>
        {#if fehler && !offen}<p class="mb-3 text-md-error" role="alert">{fehler}</p>{/if}
        <div class="flaeche overflow-x-auto">
            <table class="w-full">
                <thead class="text-md-on-surface-variant">
                    <tr>
                        <th class="{zelle} w-[34%]">Person</th>
                        <th class="{zelle} w-[27%]">Rolle</th>
                        <th class="{zelle} max-sm:hidden">Rechte</th>
                        <th class="w-16 max-sm:w-10"><span class="sr-only">Entfernen</span></th>
                    </tr>
                </thead>
                <tbody>
                    {#each liste.personen as x (x.konto)}
                        {const ich = $derived(x.konto === sitzung.ich?.konto)}
                        <tr class="border-t border-md-outline-variant">
                            <td class={zelle}>
                                <span class="flex items-center gap-4">
                                    <span class="max-sm:hidden w-10 h-10 shrink-0 inline-flex items-center justify-center rounded-md-full bg-md-secondary-container text-md-on-secondary-container text-label-large" aria-hidden="true">{kuerzel(x)}</span>
                                    <span class="min-w-0">
                                        <span class="block text-body-large">{name(x)}{#if ich}<span class="ml-1 text-md-on-surface-variant">(du)</span>{/if}</span>
                                        <span class="block text-md-on-surface-variant">{x.name || ich || x.rolle === ADMIN ? x.konto : 'noch nicht angemeldet'}</span>
                                    </span>
                                </span>
                            </td>
                            <td class={zelle}>
                                {#if ich || x.rolle === ADMIN}
                                    <span class="text-body-large">{liste.rollen.find(r => r.id === x.rolle)?.name}</span>
                                {:else}
                                    <div class="feld min-w-42">
                                        <select
                                            aria-label="Rolle von {name(x)}"
                                            value={x.rolle}
                                            onchange={async (e) => { const wahl = e.currentTarget; if (!await hole({ konto: x.konto, rolle: wahl.value })) wahl.value = x.rolle; }}
                                        >
                                            {#if !x.rolle}<option value="" disabled hidden>Rolle wählen</option>{/if}
                                            {#each waehlbar as r (r.id)}<option value={r.id}>{r.name}</option>{/each}
                                        </select>
                                    </div>
                                {/if}
                            </td>
                            <td class="{zelle} text-md-on-surface-variant max-sm:hidden">
                                {#if x.rolle}{rechte(x.rolle)}{:else}<span class="flex items-center gap-2 text-md-warnung font-medium"><span aria-hidden="true" class="material-symbols-rounded text-[20px]">hourglass_top</span>wartet auf eine Rolle</span>{/if}
                            </td>
                            <td class="pr-4 max-sm:pr-1 text-right">
                                {#if x.rolle !== ADMIN && !ich}
                                    <button
                                        type="button" class="symbolknopf" aria-label="{name(x)} entfernen" title="Entfernen"
                                        onclick={() => x.rolle ? (entfernt = x) : hole({ konto: x.konto, rolle: '' })}
                                    ><span aria-hidden="true" class="material-symbols-rounded">delete</span></button>
                                {/if}
                            </td>
                        </tr>
                    {/each}
                </tbody>
            </table>
        </div>
        <p class="px-6 max-sm:px-3 py-4 text-md-on-surface-variant">Jede Änderung ist sofort gespeichert und gilt gleich.</p>
    </section>
</Rahmen>

{#if offen}
    <Dialog titel="Person hinzufügen" onZu={schliesse}>
        <form id="neue-person" class="flex flex-col gap-5 pt-2" onsubmit={fuegeHinzu}>
            <label class="feld">
                <span>Anmeldename</span>
                <input type="text" autocapitalize="none" autocomplete="off" spellcheck="false" required data-fokus bind:value={neu.konto}>
                <small>{sitzung.start?.probe ? 'Beim Ausprobieren gilt jeder Name, das Passwort ist „probe“.' : 'Derselbe wie beim Schulkonto'}</small>
            </label>
            <label class="feld">
                <span>Rolle</span>
                <select bind:value={neu.rolle}>
                    {#each waehlbar as r (r.id)}<option value={r.id}>{r.name}</option>{/each}
                </select>
                <small>{rechte(neu.rolle)}</small>
            </label>
            {#if fehler}<p class="text-md-error" role="alert">{fehler}</p>{/if}
        </form>
        {#snippet knoepfe()}
            <button type="button" class="knopf" onclick={schliesse}>Abbrechen</button>
            <button type="submit" form="neue-person" class="knopf voll">Hinzufügen</button>
        {/snippet}
    </Dialog>
{/if}

<ConfirmModal
    show={entfernt !== null}
    title="{entfernt ? name(entfernt) : ''} entfernen?"
    message="Der Zugang endet sofort. Am Plan ändert sich dadurch nichts."
    confirmText="Entfernen"
    loescht
    onConfirm={() => { if (entfernt) void hole({ konto: entfernt.konto, rolle: '' }); entfernt = null; }}
    onCancel={() => entfernt = null}
/>
