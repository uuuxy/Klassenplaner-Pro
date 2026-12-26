<script lang="ts">
    /** Eine große Wahl auf den Startseiten: ein Bild, ein Name, ein Satz dazu. Führt auf eine Seite oder tut etwas. */
    let { icon, name, text, ziel, onWahl }: { icon: string; name: string; text: string; ziel?: string; onWahl?: () => void } = $props();
</script>

<svelte:element
    this={ziel ? 'a' : 'button'} href={ziel} onclick={onWahl} role={ziel ? 'link' : 'button'} tabindex="0"
    class="flaeche antippbar w-72 max-w-full p-6 flex flex-col items-center gap-1 text-center text-md-on-surface"
>
    <span class="mb-3 p-4 rounded-md-full bg-md-secondary-container text-md-on-secondary-container flex">
        <span aria-hidden="true" class="material-symbols-rounded text-[32px]">{icon}</span>
    </span>
    <span class="text-title-large">{name}</span>
    <span class="text-body-medium text-md-on-surface-variant">{text}</span>
</svelte:element>
