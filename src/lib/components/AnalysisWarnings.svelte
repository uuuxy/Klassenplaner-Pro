<script lang="ts">
    import { uiState } from '../state/index';
    import { sammleHinweise } from '../state/hinweise';

    /** Alles, was an der Einteilung oder an der Liste nicht stimmt. Ein Klick auf ein Kind führt zu ihm. */
    let hinweise = $derived(sammleHinweise());
    let suche = $derived(uiState.searchQuery.trim().toLowerCase());

    /** Nach der Suche in der Kopfzeile gefiltert. Hinweise ohne Aufzählung betreffen kein einzelnes Kind. */
    let gefiltert = $derived(!suche ? hinweise : hinweise
        .map(h => ({ ...h, eintraege: h.eintraege.filter(e => `${e.titel} ${e.text ?? ''}`.toLowerCase().includes(suche)) }))
        .filter(h => h.eintraege.length > 0));
</script>

<section id="hinweise" class="scroll-mt-4 print:break-before-page" aria-label="Hinweise">
    <h2 class="px-2 py-3 text-title-large print:px-0 print:pt-0">Hinweise</h2>
    <div class="grid grid-cols-1 lg:grid-cols-2 gap-3 items-start print:block">
        {#each gefiltert as h (h.titel)}
            <div class="flaeche p-6 max-sm:p-4">
                <h3 class="flex items-center gap-2 text-title-medium">
                    <span aria-hidden="true" class="material-symbols-rounded {h.schwer ? 'text-md-error' : 'text-md-warnung'}">{h.schwer ? 'error' : 'warning'}</span>
                    {h.titel}{h.eintraege.length > 1 ? ` (${h.eintraege.length})` : ''}
                </h3>
                <p class="mt-1 text-md-on-surface-variant">{h.text}</p>
                {#if h.eintraege.length > 0}
                    <ul class="mt-3 -mx-3 max-h-72 overflow-y-auto print:max-h-none print:overflow-visible">
                        {#each h.eintraege as { kind, titel, text }}
                            <li class="break-inside-avoid">
                                {#snippet inhalt()}
                                    <span class="min-w-0 flex-1">
                                        <span class="block text-md-on-surface">{titel}</span>
                                        {#if text}<span class="block text-body-small text-md-on-surface-variant">{text}</span>{/if}
                                    </span>
                                {/snippet}
                                {#if kind}
                                    <button type="button" class="antippbar w-full flex items-center gap-3 px-3 py-2 rounded-md-small text-left -outline-offset-3" title="Bei den Klassen zeigen" onclick={() => uiState.scrollToStudent(kind)}>
                                        {@render inhalt()}<span aria-hidden="true" class="material-symbols-rounded text-[20px] text-md-on-surface-variant print:hidden">chevron_right</span>
                                    </button>
                                {:else}
                                    <div class="px-3 py-2">{@render inhalt()}</div>
                                {/if}
                            </li>
                        {/each}
                    </ul>
                {/if}
            </div>
        {:else}
            <div class="flaeche p-6 max-sm:p-4 flex items-center gap-3 lg:col-span-2">
                {#if suche}
                    <span aria-hidden="true" class="material-symbols-rounded text-md-on-surface-variant">search_off</span>
                    Zu „{uiState.searchQuery.trim()}“ gibt es keinen Hinweis.
                {:else}
                    <span aria-hidden="true" class="material-symbols-rounded text-md-erfolg">check_circle</span>
                    Alles in Ordnung: keine Trennungs-Konflikte, keine überfüllte Klasse, keine unbekannten Namen.
                {/if}
            </div>
        {/each}
    </div>
</section>
