<script lang="ts">
    import Menue from '../lib/components/Menue.svelte';
    import { domainState } from '../lib/state/index';
    import Abmelden from './Abmelden.svelte';
    import type { Mitarbeit } from './mitarbeit.svelte';
    import Person from './Person.svelte';
    import { sitzung } from './sitzung.svelte';

    /** Wer gerade mitarbeitet, mit dem Menü der Serverfassung, und daneben das Abmelden. */
    let m = $derived(domainState.anschluss as Mitarbeit);

    /** Mehr Zeichen sprengten die Kopfzeile; der Rest steht als Zahl da und im Menü mit Namen. */
    const HOECHSTENS = 4;
    let gezeigt = $derived(m.andere.slice(0, HOECHSTENS));
    let uebrige = $derived(m.andere.length - gezeigt.length);
    let namen = $derived([...m.andere.map(x => x.name), 'du'].join(', '));
</script>

<Menue>
    {#snippet knopf(offen, schalte)}
        <button
            type="button"
            class="antippbar flex items-center gap-2 p-1 rounded-md-full {m.andere.length > 0 ? 'lg:pr-3' : ''}"
            onclick={schalte}
            aria-expanded={offen}
            aria-label={m.andere.length > 0 ? `${m.personen.length} arbeiten mit: ${namen}` : 'Nur du arbeitest gerade an diesem Plan'}
            title={m.andere.length > 0 ? `Gerade dabei: ${namen}` : 'Nur du bist gerade hier'}
        >
            <!-- Überlappend, damit die Kopfzeile auch mit mehreren Personen in einer Zeile bleibt. -->
            <span class="flex items-center *:not-first:-ml-2 *:ring-2 *:ring-md-surface-container">
                {#each gezeigt as x (x.p)}<Person p={x.p} text={x.kuerzel} />{/each}
                {#if uebrige > 0}<span class="inline-flex items-center justify-center w-8 h-8 rounded-md-full bg-md-surface-highest text-md-on-surface text-label-small">+{uebrige}</span>{/if}
                <Person p={m.ich} text="Du" />
            </span>
            {#if m.andere.length > 0}
                <span class="max-lg:hidden text-label-large text-md-on-surface-variant whitespace-nowrap">{m.personen.length} arbeiten mit</span>
            {/if}
        </button>
    {/snippet}
    <ul class="px-3 py-2 flex flex-col gap-2">
        <li class="flex items-center gap-3"><Person p={m.ich} text="Du" klein />{sitzung.ich?.name}</li>
        {#each m.andere as x (x.p)}
            <li class="flex items-center gap-3"><Person p={x.p} text={x.kuerzel} klein />{x.name}</li>
        {/each}
    </ul>
    <hr>
    <button type="button" class="menuepunkt" onclick={() => sitzung.blatt = 'verlauf'}>
        <span class="material-symbols-rounded">history</span>Verlauf
    </button>
    {#if (sitzung.ich?.plaene.length ?? 0) > 1}
        <a class="menuepunkt" href="/"><span class="material-symbols-rounded">swap_horiz</span>Anderer Jahrgang</a>
    {/if}
    {#if sitzung.ich?.vergibtRollen}
        <a class="menuepunkt" href="/?rollen"><span class="material-symbols-rounded">manage_accounts</span>Rollen und Rechte</a>
    {/if}
</Menue>
<Abmelden {m} />
