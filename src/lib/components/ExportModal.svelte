<script lang="ts">
    import { domainState } from '../state/index';
    import { sanitizeCSVField } from '../utils/stringUtils';

    let { title = 'Export konfigurieren', onClose, onConfirm } = $props<{ title?: string, onClose: () => void, onConfirm: (keys: string[]) => void }>();

    // Alle verfügbaren Raw-Data-Schlüssel aus den Schülerdaten ermitteln.
    // Die Reihenfolge entspricht der Spaltenreihenfolge der importierten Tabelle
    // (Object.keys behält die Einfüge-/Header-Reihenfolge bei).
    let rawKeys = $derived.by(() => {
        const keys = new Set<string>();
        domainState.rawStudentsData.forEach(student => {
            if (student.rawData) {
                Object.keys(student.rawData).forEach(k => keys.add(k));
            }
        });
        return Array.from(keys);
    });

    // Basis-Schlüssel: Nachname/Vorname stecken bereits in den Rohdaten (in
    // Original-Reihenfolge), daher hier nur die berechnete neue Klasse anbieten,
    // um Dopplungen zu vermeiden. Legacy-Projekte ohne Rohdaten fallen auf die
    // klassischen Namensspalten zurück.
    let baseKeys = $derived(rawKeys.length === 0 ? ['Nachname', 'Vorname', 'Klasse_neu'] : ['Klasse_neu']);

    // Zustand für die Checkboxen (alle Keys anfangs true)
    let selectedKeys = $state<Record<string, boolean>>({});

    $effect(() => {
        if (Object.keys(selectedKeys).length === 0) {
            const initial: Record<string, boolean> = {};
            baseKeys.forEach(k => initial[k] = true);
            rawKeys.forEach(k => initial[k] = true);
            selectedKeys = initial;
        }
    });

    function handleConfirm() {
        const activeBaseKeys = baseKeys.filter(k => selectedKeys[k]);
        const activeRawKeys = rawKeys.filter(k => selectedKeys[k]);
        const allActiveKeys = [...activeBaseKeys, ...activeRawKeys];

        if (allActiveKeys.length === 0) {
            alert('Bitte wähle mindestens eine Spalte für den Export aus.');
            return;
        }

        onConfirm(allActiveKeys);
        onClose();
    }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="modal-overlay" onclick={onClose}>
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="modal-content" onclick={e => e.stopPropagation()}>
        <div class="modal-header">
            <h2>{title}</h2>
            <button class="close-btn" onclick={onClose}>&times;</button>
        </div>

        <div class="modal-body">
            <p>Wähle aus, welche Spalten (inklusive der importierten Originaldaten) exportiert werden sollen:</p>
            
            <div class="checkbox-list">
                <h3>Standard-Spalten</h3>
                {#each baseKeys as key}
                    <label class="checkbox-item">
                        <input type="checkbox" bind:checked={selectedKeys[key]} />
                        <span>{key}</span>
                    </label>
                {/each}

                <h3>Importierte Rohdaten</h3>
                {#if rawKeys.length === 0}
                    <p class="empty-state">Keine Rohdaten vorhanden.</p>
                {/if}
                {#each rawKeys as key}
                    <label class="checkbox-item">
                        <input type="checkbox" bind:checked={selectedKeys[key]} />
                        <span>{key}</span>
                    </label>
                {/each}
            </div>
        </div>

        <div class="modal-footer">
            <button class="btn secondary" onclick={onClose}>Abbrechen</button>
            <button class="btn primary" onclick={handleConfirm}>Exportieren</button>
        </div>
    </div>
</div>

<style>
    .modal-overlay {
        position: fixed;
        top: 0;
        left: 0;
        width: 100vw;
        height: 100vh;
        background: rgba(0, 0, 0, 0.4);
        display: flex;
        align-items: center;
        justify-content: center;
        z-index: 1000;
        backdrop-filter: blur(2px);
    }

    .modal-content {
        background: var(--color-md-surface-lowest);
        border-radius: 12px;
        width: 90%;
        max-width: 500px;
        max-height: 90vh;
        display: flex;
        flex-direction: column;
        box-shadow: 0 10px 25px rgba(0,0,0,0.1);
        overflow: hidden;
    }

    .modal-header {
        padding: 1rem 1.5rem;
        border-bottom: 1px solid var(--color-md-outline-variant);
        display: flex;
        justify-content: space-between;
        align-items: center;
    }

    .modal-header h2 {
        margin: 0;
        font-size: 1.25rem;
        color: var(--color-md-on-surface);
    }

    .close-btn {
        background: none;
        border: none;
        font-size: 1.5rem;
        cursor: pointer;
        color: var(--color-md-on-surface-variant);
        padding: 0;
        line-height: 1;
    }

    .modal-body {
        padding: 1.5rem;
        overflow-y: auto;
    }

    .modal-body p {
        margin-top: 0;
        color: var(--color-md-on-surface-variant);
    }

    .checkbox-list {
        display: flex;
        flex-direction: column;
        gap: 0.5rem;
    }

    .checkbox-list h3 {
        font-size: 0.9rem;
        text-transform: uppercase;
        color: var(--color-md-on-surface-variant);
        margin: 1rem 0 0.5rem 0;
        letter-spacing: 0.05em;
    }

    .checkbox-list h3:first-child {
        margin-top: 0;
    }

    .checkbox-item {
        display: flex;
        align-items: center;
        gap: 0.75rem;
        cursor: pointer;
        padding: 0.5rem;
        border-radius: 6px;
        transition: background 0.2s;
    }

    .checkbox-item:hover {
        background: var(--color-md-surface-low);
    }

    .checkbox-item input[type="checkbox"] {
        width: 1.1rem;
        height: 1.1rem;
        cursor: pointer;
    }

    .empty-state {
        color: var(--color-md-outline) !important;
        font-style: italic;
    }

    .modal-footer {
        padding: 1rem 1.5rem;
        border-top: 1px solid var(--color-md-outline-variant);
        display: flex;
        justify-content: flex-end;
        gap: 1rem;
        background: var(--color-md-surface-low);
    }

    .btn {
        padding: 0.5rem 1rem;
        border-radius: 6px;
        border: none;
        font-size: 0.95rem;
        font-weight: 500;
        cursor: pointer;
        transition: all 0.2s;
    }

    .btn.secondary {
        background: var(--color-md-surface-container);
        color: var(--color-md-on-surface-variant);
    }

    .btn.secondary:hover {
        background: var(--color-md-surface-high);
    }

    .btn.primary {
        background: var(--color-md-primary);
        color: var(--color-md-on-primary);
    }

    .btn.primary:hover {
        background: var(--color-md-primary-container);
        color: var(--color-md-on-primary-container);
    }
</style>
