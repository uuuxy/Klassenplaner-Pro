<script lang="ts">
    import { fly, fade } from 'svelte/transition';
    import type { Student } from '../types';
    import { untrack } from 'svelte';
    import { domainState } from '../state/index';

    let {
        student = null as Partial<Student> | null,
        onClose,
        onSave,
        activeTab = 'R'
    }: {
        student?: Partial<Student> | null;
        onClose: () => void;
        onSave: (data: Partial<Student>) => void;
        activeTab?: 'R' | 'H';
    } = $props();

    let isEdit = $derived(!!student && !!student.id);

    let formData = $state<Partial<Student>>(untrack(() => {
        const base = student ? { ...student } : {
            nachname: '',
            vorname: '',
            geschlecht: 'M',
            alteKlasse: '',
            w1: '',
            w2: '',
            w3: '',
            dn1: '',
            dn2: '',
            schulform: activeTab,
            bku: false,
            spanisch: false,
            hasFSP: false,
            grundschule: '',
            schulzweigempfehlung: '',
            customTags: {}
        };
        if (!base.customTags) {
            base.customTags = {};
        }
        if (domainState.selectedProfile?.tags) {
            domainState.selectedProfile.tags.forEach((tag: string) => {
                if (base.customTags && base.customTags[tag] === undefined) {
                    base.customTags[tag] = false;
                }
            });
        }
        return base;
    }));

    /** Klassen des gewählten Zweigs; "schwebend" hat keine. */
    let waehlbareKlassen = $derived(domainState.klassen.filter(k => k.typ === formData.schulform));

    /** Nach einem Zweigwechsel passt die alte Klasse nicht mehr – zurück auf "automatisch". */
    function schulformGewechselt() {
        if (formData.zugewiesenZu && !waehlbareKlassen.some(k => k.name === formData.zugewiesenZu)) {
            formData.zugewiesenZu = null;
        }
    }

    function handleSubmit(e: Event) {
        e.preventDefault();
        onSave(formData);
    }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="modal-backdrop" transition:fade={{duration: 200}} onclick={onClose}>
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="modal-content" transition:fly={{y: 20, duration: 300}} onclick={e => e.stopPropagation()}>
        <header class="modal-header font-google">
            <h2 class="font-google font-bold">{isEdit ? 'Schüler bearbeiten' : 'Neuen Schüler hinzufügen'}</h2>
            <button class="close-btn" onclick={onClose} aria-label="Schließen">
                <span class="material-symbols-rounded">close</span>
            </button>
        </header>

        <form onsubmit={handleSubmit} class="modal-form">
            <div class="form-grid">
                <div class="form-group">
                    <label for="vorname">Vorname</label>
                    <input type="text" id="vorname" bind:value={formData.vorname} required />
                </div>
                
                <div class="form-group">
                    <label for="nachname">Nachname</label>
                    <input type="text" id="nachname" bind:value={formData.nachname} required />
                </div>

                <div class="form-group">
                    <label for="geschlecht">Geschlecht</label>
                    <select id="geschlecht" bind:value={formData.geschlecht}>
                        <option value="M">Männlich</option>
                        <option value="W">Weiblich</option>
                    </select>
                </div>

                <div class="form-group">
                    <label for="schulform">Schulform</label>
                    <select id="schulform" bind:value={formData.schulform} onchange={schulformGewechselt}>
                        <option value="R">{domainState.selectedProfile?.id === 'j5' ? 'Gymnasium' : 'Realschule'}</option>
                        <option value="H">{domainState.selectedProfile?.id === 'j5' ? 'Förderklasse' : 'Hauptschule'}</option>
                        <option value="schwebend">Ungeklärt / Schwebend</option>
                    </select>
                </div>

                <div class="form-group">
                    <label for="alteKlasse">Alte Klasse</label>
                    <input type="text" id="alteKlasse" bind:value={formData.alteKlasse} />
                </div>

                {#if domainState.klassen.length > 0 && domainState.darfEinteilen}
                    <div class="form-group">
                        <label for="zugewiesenZu">Neue Klasse</label>
                        <select id="zugewiesenZu" bind:value={formData.zugewiesenZu} disabled={formData.schulform === 'schwebend'}>
                            <option value={null}>Automatisch verteilen</option>
                            {#each waehlbareKlassen as k (k.name)}
                                <option value={k.name}>{domainState.anzeigeName(k.name)}</option>
                            {/each}
                        </select>
                        <span class="form-hint">Eine gewählte Klasse wird fixiert und vom nächsten Durchlauf nicht mehr verändert.</span>
                    </div>
                {/if}

                <div class="form-group">
                    <label for="hasFSP">IB-Schüler (Förderschwerpunkt)</label>
                    <div class="checkbox-wrapper">
                        <input type="checkbox" id="hasFSP" bind:checked={formData.hasFSP} />
                        <span>Ja</span>
                    </div>
                </div>

                {#if domainState.selectedProfile?.showGS}
                    <div class="form-group">
                        <label for="grundschule">Abgebende Grundschule</label>
                        <input type="text" id="grundschule" bind:value={formData.grundschule} />
                    </div>
                    <div class="form-group">
                        <label for="schulzweigempfehlung">Schulzweigempfehlung</label>
                        <input type="text" id="schulzweigempfehlung" bind:value={formData.schulzweigempfehlung} />
                    </div>
                {/if}
            </div>

            {#if domainState.selectedProfile?.id === 'j5'}
                <div class="form-section">
                    <h3>Spezifische Profile / Optionen</h3>
                    <div class="form-grid">
                        {#each domainState.selectedProfile.tags as tag}
                            <div class="form-group">
                                <label for="tag-{tag}">{tag}</label>
                                <div class="checkbox-wrapper">
                                    <input 
                                        type="checkbox" 
                                        id="tag-{tag}" 
                                        bind:checked={formData.customTags![tag]} 
                                    />
                                    <span>Ja</span>
                                </div>
                            </div>
                        {/each}
                    </div>
                </div>
            {:else}
                <div class="form-section">
                    <h3>Spezielle Kurse (nur Realschule)</h3>
                    <div class="form-grid">
                        <div class="form-group">
                            <label for="bku">BKU / Bili</label>
                            <div class="checkbox-wrapper">
                                <input type="checkbox" id="bku" bind:checked={formData.bku} disabled={formData.schulform === 'H'} />
                                <span>Ja</span>
                            </div>
                        </div>
                        <div class="form-group">
                            <label for="spanisch">Spanisch</label>
                            <div class="checkbox-wrapper">
                                <input type="checkbox" id="spanisch" bind:checked={formData.spanisch} disabled={formData.schulform === 'H'} />
                                <span>Ja</span>
                            </div>
                        </div>
                    </div>
                </div>
            {/if}

            <div class="form-section">
                <h3>Wünsche & Trennungen (Namen exakt eingeben)</h3>
                <div class="form-grid">
                    <div class="form-group">
                        <label for="w1">Wunsch 1</label>
                        <input type="text" id="w1" bind:value={formData.w1} placeholder="Max Mustermann" />
                    </div>
                    <div class="form-group">
                        <label for="w2">Wunsch 2</label>
                        <input type="text" id="w2" bind:value={formData.w2} placeholder="Erika Musterfrau" />
                    </div>
                    <div class="form-group">
                        <label for="w3">Wunsch 3</label>
                        <input type="text" id="w3" bind:value={formData.w3} placeholder="Optional" />
                    </div>
                    <div class="form-group">
                        <label for="dn1">Trennung 1</label>
                        <input type="text" id="dn1" bind:value={formData.dn1} placeholder="Name" />
                    </div>
                    <div class="form-group">
                        <label for="dn2">Trennung 2</label>
                        <input type="text" id="dn2" bind:value={formData.dn2} placeholder="Name" />
                    </div>
                </div>
            </div>

            <footer class="modal-footer">
                <button type="button" class="btn-cancel" onclick={onClose}>Abbrechen</button>
                <button type="submit" class="btn-primary">{isEdit ? 'Speichern' : 'Hinzufügen'}</button>
            </footer>
        </form>
    </div>
</div>

<style>
    .modal-backdrop {
        position: fixed;
        top: 0;
        left: 0;
        width: 100vw;
        height: 100vh;
        background: rgba(15, 20, 30, 0.4);
        backdrop-filter: blur(6px);
        z-index: 1000;
        display: flex;
        justify-content: center;
        align-items: center;
        padding: 1rem;
    }

    .modal-content {
        background: var(--color-md-surface-lowest);
        border: 1px solid var(--color-md-outline-variant);
        border-radius: var(--radius-md-large);
        width: 100%;
        max-width: 600px;
        max-height: 90vh;
        overflow-y: auto;
        box-shadow: 0 12px 32px rgba(0, 0, 0, 0.12);
    }

    .modal-header {
        display: flex;
        justify-content: space-between;
        align-items: center;
        padding: 1.5rem 1.5rem 1rem 1.5rem;
        background: var(--color-md-surface-lowest);
        border-bottom: 1px solid var(--color-md-outline-variant);
        position: sticky;
        top: 0;
        z-index: 10;
    }

    .modal-header h2 {
        margin: 0;
        font-size: 1.25rem;
        color: var(--color-md-on-surface);
    }

    .close-btn {
        background: none;
        border: none;
        color: var(--color-md-on-surface-variant);
        cursor: pointer;
        padding: 6px;
        border-radius: 9999px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        transition: background-color 0.2s, color 0.2s;
    }

    .close-btn:hover {
        background-color: var(--color-md-surface-low);
        color: var(--color-md-on-surface);
    }

    .modal-form {
        padding: 1.5rem;
        display: flex;
        flex-direction: column;
        gap: 1.5rem;
    }

    .form-section h3 {
        margin: 0 0 1rem 0;
        font-size: 0.95rem;
        font-weight: 600;
        font-family: 'Outfit', sans-serif;
        color: var(--color-md-primary);
        border-bottom: 1px solid var(--color-md-outline-variant);
        padding-bottom: 0.5rem;
    }

    .form-grid {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 1rem;
    }

    .form-group {
        display: flex;
        flex-direction: column;
        gap: 0.375rem;
    }

    .form-group label {
        font-size: 0.75rem;
        font-weight: 600;
        color: var(--color-md-on-surface-variant);
    }

    .form-hint {
        font-size: 0.7rem;
        color: var(--color-md-on-surface-variant);
        line-height: 1.3;
    }

    .form-group input[type="text"],
    .form-group select {
        padding: 0.625rem 0.875rem;
        border: 1px solid var(--color-md-outline);
        border-radius: var(--radius-md-extra-small);
        background: var(--color-md-surface-lowest);
        color: var(--color-md-on-surface);
        font-size: 0.875rem;
        transition: border-color 0.2s, box-shadow 0.2s;
    }

    .form-group input[type="text"]:focus,
    .form-group select:focus {
        outline: none;
        border-color: var(--color-md-primary);
        box-shadow: 0 0 0 2px rgba(11, 87, 208, 0.15);
    }

    .checkbox-wrapper {
        display: flex;
        align-items: center;
        gap: 0.5rem;
        height: 38px;
    }

    .checkbox-wrapper input[type="checkbox"] {
        accent-color: var(--color-md-primary);
        width: 18px;
        height: 18px;
        cursor: pointer;
    }

    .checkbox-wrapper span {
        font-size: 0.875rem;
        color: var(--color-md-on-surface);
    }

    .modal-footer {
        display: flex;
        justify-content: flex-end;
        gap: 0.75rem;
        padding-top: 1.5rem;
        border-top: 1px solid var(--color-md-outline-variant);
        margin-top: 0.5rem;
    }

    .btn-cancel {
        padding: 0.625rem 1.25rem;
        background: transparent;
        border: 1px solid var(--color-md-outline);
        border-radius: var(--radius-md-full);
        color: var(--color-md-primary);
        cursor: pointer;
        font-weight: 600;
        font-size: 0.875rem;
        transition: background-color 0.2s;
    }

    .btn-cancel:hover {
        background-color: var(--color-md-surface-low);
    }

    .btn-primary {
        padding: 0.625rem 1.5rem;
        background: var(--color-md-primary);
        border: none;
        border-radius: var(--radius-md-full);
        color: var(--color-md-on-primary);
        cursor: pointer;
        font-weight: 600;
        font-size: 0.875rem;
        transition: background-color 0.2s, box-shadow 0.2s;
    }

    .btn-primary:hover {
        background-color: #0b57d0f0;
        box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
    }
</style>
