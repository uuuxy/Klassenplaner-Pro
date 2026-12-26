<script lang="ts">
    /** Ein Eintrag in Menue.svelte: ein Knopf oder, mit `ziel`, ein Verweis. */
    let { icon, text, zusatz = '', ziel, tu, aus = false, class: klasse = '' }: {
        icon: string;
        text: string;
        /** Zweite Zeile, wenn der Eintrag mehr tut, als sein Name sagt. */
        zusatz?: string;
        ziel?: string;
        tu?: () => void;
        /** Geht gerade nicht. Der Eintrag bleibt trotzdem stehen und lässt sich ansteuern, sonst suchte man ihn vergeblich. */
        aus?: boolean;
        class?: string;
    } = $props();
</script>

<svelte:element
    this={ziel ? 'a' : 'button'} href={ziel} type={ziel ? undefined : 'button'} class="menuepunkt {klasse}"
    role="menuitem" tabindex="-1" aria-disabled={aus || undefined} onclick={aus ? undefined : tu}
>
    <span class="material-symbols-rounded" aria-hidden="true">{icon}</span>
    <span>{text}{#if zusatz}<small>{zusatz}</small>{/if}</span>
</svelte:element>
