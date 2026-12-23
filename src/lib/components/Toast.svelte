<script lang="ts">
    import { toastState } from '../toast.svelte';
    import { slide } from 'svelte/transition';
</script>

<!-- Über allem: Startbildschirm und Dialoge liegen bei 2000 bis 4000 und verdeckten sonst den Fehler. -->
<div class="fixed bottom-6 right-6 z-5000 flex flex-col gap-2 pointer-events-none">
    {#each toastState.toasts as toast (toast.id)}
        <div 
            transition:slide={{ duration: 300 }}
            class="pointer-events-auto flex items-center p-3.5 w-full max-w-sm rounded-md-small shadow-md border 
            {toast.type === 'info' ? 'bg-md-primary-container text-md-on-primary-container border-md-primary-container' : ''}
            {toast.type === 'success' ? 'bg-green-50 text-green-800 border-green-100' : ''}
            {toast.type === 'error' ? 'bg-md-error-container text-md-on-error-container border-md-error/20' : ''}
            {toast.type === 'warning' ? 'bg-amber-50 text-amber-800 border-amber-100' : ''}"
            role="alert"
        >
            <div class="inline-flex items-center justify-center shrink-0 w-6 h-6 mr-2 rounded-md-full">
                {#if toast.type === 'success'}
                    <span class="material-symbols-rounded text-green-700 text-[18px]">check_circle</span>
                {:else if toast.type === 'error'}
                    <span class="material-symbols-rounded text-md-error text-[18px]">error</span>
                {:else if toast.type === 'warning'}
                    <span class="material-symbols-rounded text-amber-600 text-[18px]">warning</span>
                {:else}
                    <span class="material-symbols-rounded text-md-primary text-[18px]">info</span>
                {/if}
            </div>
            <div class="ml-1 text-xs font-semibold pr-4 whitespace-pre-wrap flex-1">{toast.message}</div>
            <button 
                type="button" 
                class="ml-auto -mx-1.5 -my-1.5 rounded-md-full focus:ring-2 p-1.5 inline-flex items-center justify-center h-7 w-7 cursor-pointer opacity-70 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/5 transition-all" 
                aria-label="Schließen" 
                onclick={() => toastState.remove(toast.id)}
            >
                <span class="material-symbols-rounded text-[16px]">close</span>
            </button>
        </div>
    {/each}
</div>
