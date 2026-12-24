<script lang="ts">
    /** Das runde Zeichen einer Person: ihre Farbe und ihr Kürzel. */
    let { p, text, klein = false }: { p: number; text: string; klein?: boolean } = $props();
</script>

<span
    class="inline-flex items-center justify-center rounded-md-full shrink-0 select-none text-label-small {klein ? 'w-6 h-6' : 'w-8 h-8'}"
    style="background: var(--person-{p % 8}); color: var(--person-schrift)"
    aria-hidden="true"
>{text}</span>
