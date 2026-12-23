<script lang="ts">
    import { fly, fade } from 'svelte/transition';

    let {
        show = false,
        title = 'Zuweisungen überschreiben?',
        message = 'Ein neuer CSV-Import überschreibt alle bisherigen Klassenzuweisungen. Möchtest du wirklich fortfahren?',
        confirmText = 'Fortfahren',
        cancelText = 'Abbrechen',
        zwingend = false,
        onConfirm,
        onCancel
    }: {
        show: boolean;
        title?: string;
        message?: string;
        confirmText?: string;
        /** Leer = kein zweiter Knopf. */
        cancelText?: string;
        /** Verlangt eine Wahl: Ein Klick daneben schliesst nicht, und nichts wird gelöscht. */
        zwingend?: boolean;
        onConfirm: () => void;
        onCancel: () => void;
    } = $props();
</script>

{#if show}
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="modal-backdrop" transition:fade={{duration: 150}} onclick={() => { if (!zwingend) onCancel(); }}>
        <div class="modal-content" transition:fly={{y: 20, duration: 200}} onclick={e => e.stopPropagation()}>
            <div class="modal-body">
                <div class="icon-wrapper">
                    <span class="material-symbols-rounded">warning</span>
                </div>
                <div class="text-content">
                    <h3 class="font-google">{title}</h3>
                    <p>{message}</p>
                </div>
            </div>
            <div class="modal-footer">
                {#if cancelText}
                    <button type="button" class="btn-text" onclick={onCancel}>{cancelText}</button>
                {/if}
                <button type="button" class="btn-confirm" class:harmlos={zwingend} onclick={onConfirm}>{confirmText}</button>
            </div>
        </div>
    </div>
{/if}

<style>
    .modal-backdrop {
        position: fixed;
        top: 0;
        left: 0;
        width: 100vw;
        height: 100vh;
        background: rgba(15, 20, 30, 0.4);
        backdrop-filter: blur(6px);
        z-index: 1100;
        display: flex;
        justify-content: center;
        align-items: center;
        padding: 1.5rem;
    }

    .modal-content {
        background: var(--color-md-surface-lowest);
        border: 1px solid var(--color-md-outline-variant);
        border-radius: var(--radius-md-large);
        width: 100%;
        max-width: 440px;
        box-shadow: 0 12px 32px rgba(0, 0, 0, 0.12);
        display: flex;
        flex-direction: column;
        overflow: hidden;
    }

    .modal-body {
        padding: 1.5rem;
        display: flex;
        gap: 1rem;
        align-items: flex-start;
    }

    .icon-wrapper {
        background: var(--color-md-error-container);
        color: var(--color-md-error);
        width: 40px;
        height: 40px;
        border-radius: var(--radius-md-full);
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
    }

    .icon-wrapper .material-symbols-rounded {
        font-size: 24px;
    }

    .text-content {
        display: flex;
        flex-direction: column;
        gap: 0.5rem;
    }

    .text-content h3 {
        margin: 0;
        font-size: 1.15rem;
        font-weight: 700;
        color: var(--color-md-on-surface);
    }

    .text-content p {
        margin: 0;
        font-size: 0.85rem;
        line-height: 1.5;
        color: var(--color-md-on-surface-variant);
    }

    .modal-footer {
        display: flex;
        justify-content: flex-end;
        gap: 0.5rem;
        padding: 1rem 1.5rem;
        background: var(--color-md-surface-low);
    }

    .btn-text {
        padding: 0.5rem 1rem;
        background: transparent;
        border: none;
        border-radius: var(--radius-md-full);
        color: var(--color-md-primary);
        cursor: pointer;
        font-weight: 600;
        font-size: 0.825rem;
        transition: background-color 0.2s;
    }

    .btn-text:hover {
        background-color: rgba(11, 87, 208, 0.08);
    }

    .btn-confirm {
        padding: 0.5rem 1.25rem;
        background: var(--color-md-error);
        border: none;
        border-radius: var(--radius-md-full);
        color: var(--color-md-on-error);
        cursor: pointer;
        font-weight: 600;
        font-size: 0.825rem;
        transition: background-color 0.2s, box-shadow 0.2s;
    }

    .btn-confirm:hover {
        background-color: #a81818;
        box-shadow: 0 2px 4px rgba(0, 0, 0, 0.15);
    }

    /* Rot bleibt dem vorbehalten, was etwas löscht. */
    .btn-confirm.harmlos,
    .btn-confirm.harmlos:hover {
        background: var(--color-md-primary);
        color: var(--color-md-on-primary);
    }
</style>
