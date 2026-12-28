<script lang="ts">
    import { tick } from 'svelte';
    import type { Student } from '../types';
    import { getEffectiveSize } from '../algorithm/klassen';
    import { domainState, uiState } from '../state/index';
    import { toastState } from '../toast.svelte';
    import ConfirmModal from './ConfirmModal.svelte';
    import Dialog from './Dialog.svelte';
    import Speicherstand from './Speicherstand.svelte';
    import { WUNSCHTEXT } from './Wunschmarke.svelte';

    /**
     * Ein Kind bearbeiten oder hinzufügen.
     *
     * Bei einem Kind aus der Liste gilt jede Angabe sofort, wie überall sonst im Programm: Wer ein Feld
     * verlässt oder etwas ankreuzt, hat es gespeichert, und Rückgängig nimmt es einzeln zurück. Einen
     * Knopf zum Speichern gibt es nicht, also kann ihn auch niemand vergessen.
     *
     * Ein neues Kind entsteht erst mit „Hinzufügen“: Ohne Namen kann es nicht in der Liste stehen.
     */
    type Textfeld = 'vorname' | 'nachname' | 'alteKlasse' | 'grundschule' | 'schulzweigempfehlung' | 'w1' | 'w2' | 'w3' | 'dn1' | 'dn2';

    const id = uiState.editingId;
    let istNeu = $derived(id === null);
    const suche = () => domainState.rawStudentsData.find(s => s.id === id);
    let kind = $derived(suche());
    let neu = $state<Partial<Student>>({ geschlecht: 'M', schulform: uiState.activeTab, zugewiesenZu: null, customTags: {} });
    let angaben = $derived<Partial<Student>>(kind ?? neu);
    let begonnen = $state(false);
    let fragtNach = $state(false);
    /** Was gerade getippt wird. Ändert jemand anders dasselbe Feld, stünde sonst mitten im Wort dessen Text darin. */
    let getippt = $state<{ name: Textfeld; text: string } | null>(null);

    let j5 = $derived(domainState.selectedProfile?.id === 'j5');
    /** Klassen des gewählten Zweigs; steht er nicht fest, gibt es keine. */
    let klassen = $derived(domainState.klassen.filter(k => k.typ === angaben.schulform));
    let staende = $derived(kind ? domainState.wunschstand(kind) : []);
    let namen = $derived(domainState.rawStudentsData.filter(s => s.id !== id).map(s => s.fullname).sort((a, b) => a.localeCompare(b, 'de')));

    $effect(() => {
        // Andere können es aus der Liste nehmen, während es hier offen ist, und Rückgängig kann es auch.
        if (id !== null && !kind) {
            toastState.add('Dieses Kind steht nicht mehr in der Liste.', 'warning');
            uiState.closeEditor();
        }
        // Wer es war, steht in der Meldung darüber.
        if (domainState.abgeschlossen) uiState.closeEditor();
    });

    function setze(aenderung: Partial<Student>) {
        if (id === null) Object.assign(neu, aenderung);
        else domainState.updateStudent(id, aenderung);
    }

    /** Das Feld zeigt danach, was wirklich gespeichert ist: Leerzeichen fallen weg, ein eindeutiger Name wird ergänzt. */
    async function zeigeGespeichertes(feld: HTMLInputElement | HTMLSelectElement, name: keyof Student) {
        await tick();
        const s = suche();
        if (s) feld.value = String(s[name] ?? '');
    }

    /** Kommt auch noch, wenn das Fenster samt Feld gerade verschwindet. `kind` rechnet dann nicht mehr nach. */
    function verlasse(feld: HTMLInputElement, name: Textfeld) {
        getippt = null;
        const s = suche();
        if (!s) return;
        const leer = feld.value.trim() === '' && (name === 'vorname' || name === 'nachname');
        if (!leer && feld.value !== (s[name] ?? '')) setze({ [name]: feld.value });
        void zeigeGespeichertes(feld, name);
    }

    function fuegeHinzu(e: SubmitEvent) {
        e.preventDefault();
        if (id !== null) return;
        domainState.addStudent($state.snapshot(neu));
        uiState.closeEditor();
    }

    function schliesse() {
        // Esc verlässt das Feld nicht von selbst, und was darin steht, soll gelten.
        (document.activeElement as HTMLElement | null)?.blur();
        if (istNeu && begonnen) fragtNach = true;
        else uiState.closeEditor();
    }
</script>

<!-- Ein neues Kind steht noch nirgends. Beim Schließen des Fensters wäre das Getippte weg. -->
<svelte:window onbeforeunload={(e) => { if (istNeu && begonnen) e.preventDefault(); }} />

{#snippet text(name: Textfeld, beschriftung: string, wie: { pflicht?: boolean; ausListe?: boolean; hinweis?: string; fehler?: boolean } = {})}
    <label class="feld">
        <span>{beschriftung}{wie.pflicht ? ' *' : ''}</span>
        <input
            type="text" autocomplete="off" required={wie.pflicht} list={wie.ausListe ? 'alle-kinder' : undefined}
            data-fokus={istNeu && name === 'vorname' ? '' : undefined}
            value={getippt?.name === name ? getippt.text : angaben[name] ?? ''}
            oninput={({ currentTarget: { value } }) => {
                if (istNeu) { neu[name] = value; begonnen = true; }
                else getippt = { name, text: value };
            }}
            onchange={(e) => verlasse(e.currentTarget, name)}
            onblur={() => (getippt = null)}
        >
        {#if wie.hinweis}<small class={wie.fehler ? 'text-md-warnung' : ''}>{wie.hinweis}</small>{/if}
    </label>
{/snippet}

{#snippet wunsch(name: Textfeld, beschriftung: string, stand: (typeof staende)[number] = null)}
    {const unbekannt = $derived(!!angaben[name] && domainState.isUnknownName(angaben[name]))}
    {@render text(name, beschriftung, {
        ausListe: true, fehler: unbekannt,
        hinweis: unbekannt && !istNeu ? 'Steht nicht in der Schülerliste' : stand ? WUNSCHTEXT[stand] : ''
    })}
{/snippet}

{#snippet haken(beschriftung: string, an: boolean, tu: (an: boolean) => void, aus = false)}
    <label class="flex items-center gap-3 min-h-10 text-body-large text-md-on-surface {aus ? 'opacity-38' : 'cursor-pointer'}">
        <input type="checkbox" class="haken" checked={an} disabled={aus} onchange={(e) => tu(e.currentTarget.checked)}>{beschriftung}
    </label>
{/snippet}

<Dialog titel={kind ? `${kind.vorname} ${kind.nachname}` : 'Kind hinzufügen'} breite="max-w-2xl" onZu={schliesse}>
    <datalist id="alle-kinder">{#each namen as name}<option value={name}></option>{/each}</datalist>
    <form id="kind" class="flex flex-col gap-6 pt-2" onsubmit={fuegeHinzu}>
        <div class="grid sm:grid-cols-2 gap-x-4 gap-y-5">
            {@render text('vorname', 'Vorname', { pflicht: true })}
            {@render text('nachname', 'Nachname', { pflicht: true })}
            <label class="feld">
                <span>Schulzweig</span>
                <select value={angaben.schulform} onchange={(e) => setze({ schulform: e.currentTarget.value, ...(istNeu ? { zugewiesenZu: null } : {}) })}>
                    <option value="R">{domainState.zweige.R}</option>
                    <option value="H">{domainState.zweige.H}</option>
                    <option value="schwebend">Steht noch nicht fest</option>
                </select>
            </label>
            {#if domainState.darfEinteilen && klassen.length > 0}
                <label class="feld">
                    <span>Neue Klasse</span>
                    <select
                        value={angaben.zugewiesenZu ?? ''}
                        onchange={(e) => { setze({ zugewiesenZu: e.currentTarget.value || null }); void zeigeGespeichertes(e.currentTarget, 'zugewiesenZu'); }}
                    >
                        <option value="">Automatisch verteilen</option>
                        {#each klassen as k (k.name)}
                            <option value={k.name}>{domainState.anzeigeName(k.name)} ({getEffectiveSize(k)} von {k.max} Plätzen)</option>
                        {/each}
                    </select>
                    <small>{kind?.isLocked ? 'Fixiert, bleibt beim Neuwürfeln stehen' : 'Wählst du eine Klasse, wird das Kind dort fixiert'}</small>
                </label>
            {/if}
            <label class="feld">
                <span>Geschlecht</span>
                <select value={angaben.geschlecht} onchange={(e) => setze({ geschlecht: e.currentTarget.value })}>
                    <option value="M">männlich</option>
                    <option value="W">weiblich</option>
                </select>
                {#if kind?.geschlechtGeraten}
                    <small class="text-md-warnung">Aus dem Vornamen geschätzt</small>
                {/if}
            </label>
            {@render text('alteKlasse', 'Bisherige Klasse')}
            {#if domainState.selectedProfile?.showGS}
                {@render text('grundschule', 'Grundschule')}
                {@render text('schulzweigempfehlung', 'Empfehlung der Grundschule')}
            {/if}
            {#if kind?.geschlechtGeraten}
                <button type="button" class="knopf klein justify-self-start" onclick={() => setze({ geschlecht: kind.geschlecht })}>
                    <span aria-hidden="true" class="material-symbols-rounded">check</span>Geschlecht stimmt
                </button>
            {/if}
        </div>

        <fieldset>
            <legend class="mb-1 text-title-small">Merkmale</legend>
            <div class="grid sm:grid-cols-2 gap-x-4">
                {#if j5}
                    {#each domainState.selectedProfile?.tags ?? [] as string[] as tag (tag)}
                        {@render haken(tag, !!angaben.customTags?.[tag], an => setze({ customTags: { ...angaben.customTags, [tag]: an } }))}
                    {/each}
                {:else}
                    {const nurOben = $derived(angaben.schulform === 'H')}
                    {@render haken('Bekenntnisunterricht (BKU)', !!angaben.bku, bku => setze({ bku }), nurOben)}
                    {@render haken('Spanisch', !!angaben.spanisch, spanisch => setze({ spanisch }), nurOben)}
                {/if}
                {@render haken('Förderschwerpunkt (IB)', !!angaben.hasFSP, hasFSP => setze({ hasFSP }))}
            </div>
        </fieldset>

        <fieldset>
            <legend class="mb-4 text-title-small">Wünsche und Trennungen</legend>
            <div class="grid sm:grid-cols-2 gap-x-4 gap-y-5">
                {@render wunsch('w1', 'Wunsch 1', staende[0])}
                {@render wunsch('dn1', 'Trennung 1')}
                {@render wunsch('w2', 'Wunsch 2', staende[1])}
                {@render wunsch('dn2', 'Trennung 2')}
                {@render wunsch('w3', 'Wunsch 3', staende[2])}
            </div>
        </fieldset>
    </form>

    {#snippet knoepfe()}
        {#if kind}
            <button type="button" class="knopf fehler mr-auto -ml-3" onclick={() => { uiState.zuLoeschen = kind; }}>
                <span aria-hidden="true" class="material-symbols-rounded">delete</span>Löschen
            </button>
            <Speicherstand />
            <button type="button" class="knopf voll" onclick={schliesse}>Fertig</button>
        {:else}
            <button type="button" class="knopf" onclick={schliesse}>Abbrechen</button>
            <button type="submit" form="kind" class="knopf voll">Hinzufügen</button>
        {/if}
    {/snippet}
</Dialog>

<ConfirmModal
    show={fragtNach}
    title="Angaben verwerfen?"
    message="Das Kind steht noch nicht in der Liste. Erst „Hinzufügen“ nimmt es auf."
    confirmText="Verwerfen"
    cancelText="Weiter bearbeiten"
    loescht
    onConfirm={() => uiState.closeEditor()}
    onCancel={() => fragtNach = false}
/>
