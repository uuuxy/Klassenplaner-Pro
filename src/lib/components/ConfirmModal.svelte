<script lang="ts">
    import Dialog from './Dialog.svelte';

    /** Eine Rückfrage mit höchstens zwei Antworten. Der Titel ist die Frage. */
    let {
        show = false,
        title,
        message,
        confirmText,
        cancelText = 'Abbrechen',
        zwingend = false,
        loescht = false,
        onConfirm,
        onCancel
    }: {
        show: boolean;
        title: string;
        message: string;
        confirmText: string;
        /** Leer = kein zweiter Knopf. */
        cancelText?: string;
        /** Verlangt eine Wahl: Ein Klick daneben schließt nicht. */
        zwingend?: boolean;
        /** Rot bleibt dem vorbehalten, was etwas löscht. */
        loescht?: boolean;
        onConfirm: () => void;
        onCancel: () => void;
    } = $props();
</script>

{#if show}
    <Dialog titel={title} {zwingend} onZu={onCancel}>
        {message}
        {#snippet knoepfe()}
            {#if cancelText}<button type="button" class="knopf" onclick={onCancel}>{cancelText}</button>{/if}
            <button type="button" class="knopf {loescht ? 'fehler' : ''}" onclick={onConfirm}>{confirmText}</button>
        {/snippet}
    </Dialog>
{/if}
