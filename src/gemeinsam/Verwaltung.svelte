<script lang="ts">
    import ConfirmModal from '../lib/components/ConfirmModal.svelte';
    import ThemeSchalter from '../lib/components/ThemeSchalter.svelte';
    import { frage, meldeAb, sitzung, type Absage } from './sitzung.svelte';

    /** Wer mitarbeiten darf: je Rolle ein Kasten mit den Leuten darin. Änderungen gelten sofort. */
    interface Person { konto: string; name: string; rollen: string[]; fest?: boolean }
    interface Rolle { id: string; name: string; beschreibung: string }
    interface Liste { rollen: Rolle[]; personen: Person[]; wartend: Person[] }

    let liste = $state.raw<Liste | null>(null);
    let fehler = $state({ wo: '', text: '' });
    let neu = $state<Record<string, string>>({});
    let entfernt = $state.raw<{ person: Person; rolle: Rolle } | null>(null);

    async function hole(wo = '', schritt?: { konto: string; rolle: string; an: boolean }) {
        try {
            liste = await frage<Liste>('/api/rollen', schritt);
            fehler = { wo: '', text: '' };
            return true;
        } catch (e) {
            fehler = { wo, text: (e as Absage).message };
            return false;
        }
    }
    void hole();

    async function trageEin(e: SubmitEvent, rolle: string) {
        e.preventDefault();
        const konto = neu[rolle]?.trim();
        if (konto && await hole(rolle, { konto, rolle, an: true })) neu[rolle] = '';
    }

    const anzeige = (x: Person) => x.name || x.konto;
    const kasten = 'bg-md-surface-lowest border border-md-outline-variant/30 rounded-md-large shadow-sm p-5';
    const textknopf = 'bg-transparent border-0 p-0 text-sm font-semibold text-md-primary cursor-pointer no-underline inline-flex items-center gap-1.5';
</script>

<main class="min-h-screen bg-md-surface px-4 py-6">
    <div class="max-w-4xl mx-auto">
        <div class="flex items-center justify-between mb-6">
            <a class={textknopf} href="/"><span class="material-symbols-rounded text-[20px]">arrow_back</span>Zurück</a>
            <div class="flex items-center gap-3">
                <ThemeSchalter />
                <button type="button" class={textknopf} onclick={meldeAb}>Abmelden</button>
            </div>
        </div>
        <h1 class="m-0 text-2xl font-bold text-md-on-surface font-google">Verwaltung</h1>
        <p class="mt-1 mb-6 text-sm text-md-on-surface-variant">
            Trag hier ein, wer mitarbeiten darf. Alle melden sich mit ihrem Schulkonto an.
            {#if sitzung.start?.probe}Beim Ausprobieren gilt für alle das Passwort „probe“.{/if}
        </p>
        {#if fehler.text && !fehler.wo}<p class="m-0 mb-4 text-sm text-md-error font-medium" role="alert">{fehler.text}</p>{/if}

        {#if liste}
            {@const rollen = liste.rollen}
            {#if liste.wartend.length > 0}
                <section class="{kasten} mb-4">
                    <h2 class="m-0 text-base font-bold text-md-on-surface font-google">Noch ohne Rolle</h2>
                    <p class="mt-0.5 mb-2 text-xs text-md-on-surface-variant">Haben sich angemeldet und warten darauf, dass du sie zuordnest.</p>
                    <ul class="m-0 p-0 list-none">
                        {#each liste.wartend as x (x.konto)}
                            <li class="flex items-center justify-between gap-3 py-1.5 text-sm text-md-on-surface">
                                <span class="min-w-0 truncate"><span class="font-semibold">{anzeige(x)}</span> <span class="text-xs text-md-on-surface-variant">{x.konto}</span></span>
                                <select
                                    class="px-3 py-1.5 rounded-md-small border border-md-outline bg-md-surface-lowest text-md-on-surface text-sm cursor-pointer"
                                    aria-label="Rolle für {anzeige(x)}"
                                    onchange={(e) => hole('', { konto: x.konto, rolle: e.currentTarget.value, an: true })}
                                >
                                    <option value="" selected disabled>Rolle wählen</option>
                                    {#each rollen as r (r.id)}<option value={r.id}>{r.name}</option>{/each}
                                </select>
                            </li>
                        {/each}
                    </ul>
                </section>
            {/if}
            <div class="grid md:grid-cols-2 gap-4">
                {#each rollen as r (r.id)}
                    <section class="{kasten} flex flex-col">
                        <h2 class="m-0 text-base font-bold text-md-on-surface font-google">{r.name}</h2>
                        <p class="mt-0.5 mb-2 text-xs text-md-on-surface-variant">{r.beschreibung}</p>
                        <ul class="m-0 mb-3 p-0 list-none">
                            {#each liste.personen.filter(x => x.rollen.includes(r.id)) as x (x.konto)}
                                <li class="flex items-center justify-between gap-3 py-1 text-sm text-md-on-surface">
                                    <span class="min-w-0 truncate"><span class="font-semibold">{anzeige(x)}</span> <span class="text-xs text-md-on-surface-variant">{x.name && x.konto}</span></span>
                                    {#if x.konto === sitzung.ich?.konto}
                                        <span class="text-xs text-md-on-surface-variant whitespace-nowrap">das bist du</span>
                                    {:else}
                                        <button
                                            type="button" class="flex p-1 rounded-md-full bg-transparent border-0 text-md-on-surface-variant hover:bg-md-surface-low hover:text-md-error cursor-pointer"
                                            aria-label="{anzeige(x)} entfernen" title="Entfernen" onclick={() => entfernt = { person: x, rolle: r }}
                                        ><span class="material-symbols-rounded text-[20px]">close</span></button>
                                    {/if}
                                </li>
                            {:else}
                                <li class="py-1 text-sm text-md-on-surface-variant">Noch niemand.</li>
                            {/each}
                        </ul>
                        <form class="mt-auto flex gap-2" onsubmit={(e) => trageEin(e, r.id)}>
                            <input
                                type="text" placeholder="Anmeldename" aria-label="Anmeldename für {r.name}" autocapitalize="none" autocomplete="off" spellcheck="false"
                                class="min-w-0 flex-1 px-3 py-2 rounded-md-small border border-md-outline bg-md-surface-lowest text-md-on-surface text-sm outline-none focus:border-md-primary focus:ring-1 focus:ring-md-primary"
                                bind:value={neu[r.id]}
                            >
                            <button type="submit" class="px-4 py-2 rounded-md-full bg-md-primary text-md-on-primary border-0 text-sm font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-default" disabled={!neu[r.id]?.trim()}>Eintragen</button>
                        </form>
                        {#if fehler.wo === r.id}<p class="m-0 mt-2 text-sm text-md-error font-medium" role="alert">{fehler.text}</p>{/if}
                    </section>
                {/each}
            </div>
            <p class="mt-4 mb-0 text-xs text-md-on-surface-variant">
                Immer Zugang zur Verwaltung: {liste.personen.filter(x => x.fest).map(anzeige).join(', ')}. Das steht in den Einstellungen des Servers.
            </p>
        {/if}
    </div>
</main>

<ConfirmModal
    show={entfernt !== null}
    title="{entfernt ? anzeige(entfernt.person) : ''} entfernen?"
    message="Die Rolle „{entfernt?.rolle.name}“ endet sofort. Am Plan ändert sich dadurch nichts."
    confirmText="Entfernen"
    onConfirm={() => { if (entfernt) void hole('', { konto: entfernt.person.konto, rolle: entfernt.rolle.id, an: false }); entfernt = null; }}
    onCancel={() => entfernt = null}
/>
