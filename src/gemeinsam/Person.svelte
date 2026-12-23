<script lang="ts">
    /** Das runde Zeichen einer Person: ihre Farbe und ihr Kürzel. */
    let { p, text, klein = false }: { p: number; text: string; klein?: boolean } = $props();
</script>

<span
    class="inline-flex items-center justify-center rounded-md-full font-bold shrink-0 select-none {klein ? 'w-6 h-6 text-[10px]' : 'w-8 h-8 text-[11px]'}"
    style="background: var(--person-{p % 8}); color: var(--person-schrift)"
    aria-hidden="true"
>{text}</span>
