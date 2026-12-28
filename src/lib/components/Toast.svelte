<script lang="ts">
    import { toastState } from '../toast.svelte';
    import { fly } from 'svelte/transition';

    // Material sieht Meldungen ohne Bild vor. Hier steht eines, wenn etwas schiefging: Viele davon
    // kommen beim Einlesen einer Liste, und was falsch ist, soll nicht untergehen.
    const BILD = { error: 'error', warning: 'warning', info: '', success: '' };
</script>

<!-- Über allem: Dialoge liegen bei 2000 bis 4000 und verdeckten sonst den Fehler. Neben den Klassen so
     breit wie deren Seitenspalte: Weiter links lägen die letzten Kinder darunter und ließen sich nicht ziehen. -->
<div class="fixed bottom-6 inset-x-4 sm:left-auto sm:right-6 sm:w-86 lg:w-72 z-5000 flex flex-col gap-2 pointer-events-none print:hidden">
    {#each toastState.toasts as toast (toast.id)}
        <div
            transition:fly={{ y: 16, duration: 150 }}
            class="pointer-events-auto flex flex-wrap items-center justify-end gap-x-3 min-h-12 py-1 pl-4 pr-1 rounded-md-extra-small shadow-lg bg-md-inverse-surface text-md-inverse-on-surface text-body-medium"
            role={toast.type === 'error' || toast.type === 'warning' ? 'alert' : 'status'}
        >
            {#if BILD[toast.type]}<span aria-hidden="true" class="material-symbols-rounded text-[20px]">{BILD[toast.type]}</span>{/if}
            <div class="flex-1 basis-40 py-2 whitespace-pre-wrap">{toast.message}</div>
            {#if toast.aktion}
                {const { text, tu } = $derived(toast.aktion)}
                <button type="button" class="knopf text-md-inverse-primary" onclick={() => { toastState.remove(toast.id); tu(); }}>{text}</button>
            {/if}
            <button type="button" class="symbolknopf text-md-inverse-on-surface" aria-label="Schließen" onclick={() => toastState.remove(toast.id)}>
                <span aria-hidden="true" class="material-symbols-rounded text-[20px]">close</span>
            </button>
        </div>
    {/each}
</div>
