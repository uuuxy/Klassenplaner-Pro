<script lang="ts">
    import { domainState } from '../lib/state/index';
    import type { Mitarbeit } from './mitarbeit.svelte';
    import Person from './Person.svelte';
    import { adresse, meldeAb, sitzung } from './sitzung.svelte';

    /** Wer gerade mitarbeitet, und das Menü der Serverfassung. */
    let m = $derived(domainState.anschluss as Mitarbeit);
    let offen = $state(false);

    /** Mehr Zeichen sprengten die Kopfzeile; der Rest steht als Zahl da und im Menü mit Namen. */
    const HOECHSTENS = 4;
    let gezeigt = $derived(m.andere.slice(0, HOECHSTENS));
    let uebrige = $derived(m.andere.length - gezeigt.length);
    let namen = $derived([...m.andere.map(x => x.name), 'du'].join(', '));

    const eintrag = 'w-full text-left px-4 py-2 text-xs text-md-on-surface hover:bg-md-surface-low flex items-center gap-2 cursor-pointer transition-colors font-medium';
</script>

<svelte:window onkeydown={(e) => { if (e.key === 'Escape') offen = false; }} />

<div class="relative">
    <button
        type="button"
        class="flex items-center gap-2 rounded-md-full p-1 pr-2.5 hover:bg-md-surface-low transition-colors cursor-pointer text-md-on-surface-variant"
        onclick={() => offen = !offen}
        aria-expanded={offen}
        aria-label={m.andere.length > 0 ? `${m.personen.length} arbeiten mit: ${namen}` : 'Nur du arbeitest gerade an diesem Plan'}
        title={m.andere.length > 0 ? `Gerade dabei: ${namen}` : 'Nur du bist gerade hier'}
    >
        <!-- Überlappend, damit die Kopfzeile auch mit mehreren Personen in einer Zeile bleibt. -->
        <span class="flex items-center *:not-first:-ml-2 *:ring-2 *:ring-md-surface-lowest">
            {#each gezeigt as x (x.p)}<Person p={x.p} text={x.kuerzel} />{/each}
            {#if uebrige > 0}<span class="inline-flex items-center justify-center w-8 h-8 rounded-md-full bg-md-surface-high text-md-on-surface text-[11px] font-bold">+{uebrige}</span>{/if}
            <Person p={m.ich} text="Du" />
        </span>
        {#if m.andere.length > 0}
            <span class="text-xs font-semibold whitespace-nowrap max-sm:hidden">{m.personen.length} arbeiten mit</span>
        {/if}
    </button>

    {#if offen}
        <button class="fixed inset-0 z-10 cursor-default bg-transparent border-none outline-none" onclick={() => offen = false} aria-label="Menü schließen" tabindex="-1"></button>
        <div class="absolute right-0 mt-2 w-64 bg-md-surface-lowest rounded-md-medium shadow-lg border border-md-outline-variant/30 z-20 py-2 text-left">
            <ul class="m-0 px-4 py-1 list-none flex flex-col gap-2">
                <li class="flex items-center gap-2 text-xs text-md-on-surface"><Person p={m.ich} text="Du" klein />{sitzung.ich?.name}</li>
                {#each m.andere as x (x.p)}
                    <li class="flex items-center gap-2 text-xs text-md-on-surface"><Person p={x.p} text={x.kuerzel} klein />{x.name}</li>
                {/each}
            </ul>
            <p class="m-0 px-4 pt-2 pb-1 text-[11px] text-md-on-surface-variant flex items-center gap-1.5">
                <span class="material-symbols-rounded text-[16px]">cloud_done</span>Jede Änderung ist sofort gespeichert.
            </p>
            <div class="border-t border-md-outline-variant/20 my-1.5"></div>
            <button type="button" class={eintrag} onclick={() => { offen = false; sitzung.blatt = 'verlauf'; }}>
                <span class="material-symbols-rounded text-[16px] text-md-on-surface-variant">history</span>Verlauf
            </button>
            {#if sitzung.ich?.vergibtRollen}
                <button type="button" class={eintrag} onclick={() => { offen = false; sitzung.blatt = 'personen'; }}>
                    <span class="material-symbols-rounded text-[16px] text-md-on-surface-variant">group</span>Personen und Rollen
                </button>
            {/if}
            {#if (sitzung.ich?.plaene.length ?? 0) > 1}
                <a class="{eintrag} no-underline" href={adresse()}>
                    <span class="material-symbols-rounded text-[16px] text-md-on-surface-variant">swap_horiz</span>Anderer Jahrgang
                </a>
            {/if}
            {#if sitzung.start?.probe}
                <a class="{eintrag} no-underline" href="/">
                    <span class="material-symbols-rounded text-[16px] text-md-on-surface-variant">logout</span>Jemand anders sein
                </a>
            {:else}
                <button type="button" class={eintrag} onclick={meldeAb}>
                    <span class="material-symbols-rounded text-[16px] text-md-on-surface-variant">logout</span>Abmelden
                </button>
            {/if}
        </div>
    {/if}
</div>
