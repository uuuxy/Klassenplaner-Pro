<script lang="ts">
    import Rahmen, { feld, karte, knopf } from './Rahmen.svelte';
    import { Absage, frage, PLANNAME, sitzung, type Ich } from './sitzung.svelte';

    /** Alles, was vor dem Plan kommt: anmelden, warten, auswählen. */
    let { phase, hinweis = '', onAngemeldet }: {
        phase: 'laden' | 'anmelden' | 'warten' | 'planwahl' | 'ende';
        hinweis?: string;
        onAngemeldet: (ich: Ich) => void;
    } = $props();

    let kennung = $state('');
    let passwort = $state('');
    let fehler = $state('');
    let laeuft = $state(false);

    async function anmelden(e: SubmitEvent) {
        e.preventDefault();
        if (laeuft) return;
        laeuft = true;
        fehler = '';
        try {
            onAngemeldet(await frage<Ich>('/api/anmelden', { kennung, passwort }));
        } catch (e) {
            fehler = (e as Absage).message;
        } finally {
            passwort = '';
            laeuft = false;
        }
    }

    const titel = 'm-0 text-2xl font-bold text-md-on-surface font-google';
    const text = 'mt-2 mb-6 text-sm text-md-on-surface-variant leading-relaxed';
</script>

{#snippet kachel(ziel: string, icon: string, name: string, wozu: string)}
    <a class="{karte} group w-64 p-8 flex flex-col items-center no-underline hover:border-md-primary/50 hover:shadow-lg transition-all" href={ziel}>
        <span class="material-symbols-rounded text-[40px] text-md-primary mb-4 bg-md-primary-container p-4 rounded-full group-hover:scale-110 transition-transform">{icon}</span>
        <span class="text-lg font-bold text-md-on-surface font-google">{name}</span>
        <span class="mt-1 text-xs text-md-on-surface-variant">{wozu}</span>
    </a>
{/snippet}

<Rahmen>
    {#if phase === 'planwahl'}
        <section class="pt-[6vh] text-center">
            <h2 class="{titel} mb-8">Willkommen, {sitzung.ich?.name}</h2>
            <nav class="flex flex-wrap justify-center gap-6">
                {#each sitzung.ich?.plaene ?? [] as x (x.id)}
                    {@render kachel(`/?plan=${x.id}`, x.id === 'j5' ? 'child_care' : 'school', PLANNAME[x.id], x.einteilen ? 'Klassen einteilen' : 'Schülerliste pflegen')}
                {/each}
                {#if sitzung.ich?.vergibtRollen}{@render kachel('/?rollen', 'manage_accounts', 'Rollen und Rechte', 'Wer mitarbeiten darf')}{/if}
            </nav>
        </section>
    {:else}
        <section class="{karte} max-w-md mx-auto mt-[6vh] p-8 text-center" class:spaet={phase === 'laden' && !hinweis}>
            <span class="material-symbols-rounded text-[56px] text-md-primary mb-3">school</span>
            {#if phase === 'laden'}
                <p class="m-0 text-sm text-md-on-surface-variant" role="status">{hinweis || 'Einen Augenblick …'}</p>
            {:else if phase === 'anmelden'}
                <h2 class={titel}>Anmelden</h2>
                <p class={text}>
                    {#if sitzung.start?.probe}Zum Ausprobieren: Anmeldename <b class="text-md-on-surface">admin</b>, Passwort <b class="text-md-on-surface">probe</b>
                    {:else}Mit deinem Schulkonto{/if}
                </p>
                <form class="text-left" onsubmit={anmelden}>
                    <label class="block text-xs font-semibold text-md-on-surface-variant mb-4">Anmeldename
                        <!-- svelte-ignore a11y_autofocus -->
                        <input class={feld} type="text" autocomplete="username" autocapitalize="none" spellcheck="false" required autofocus bind:value={kennung}>
                    </label>
                    <label class="block text-xs font-semibold text-md-on-surface-variant mb-6">Passwort
                        <input class={feld} type="password" autocomplete="current-password" required bind:value={passwort}>
                    </label>
                    {#if fehler}<p class="m-0 mb-4 text-sm text-md-error font-medium" role="alert">{fehler}</p>{/if}
                    <button type="submit" class="{knopf} w-full" disabled={laeuft}>{laeuft ? 'Wird geprüft …' : 'Anmelden'}</button>
                </form>
            {:else if phase === 'warten'}
                <h2 class={titel}>Dir fehlt noch eine Rolle</h2>
                <p class="{text} mb-0" role="status">
                    Die Schulleitung kann sie dir unter „Rollen und Rechte“ geben. Dann geht es hier von selbst weiter.
                </p>
            {:else}
                <p class="mt-0 mb-6 text-sm text-md-on-surface leading-relaxed" role="alert">{hinweis}</p>
                <button type="button" class={knopf} onclick={() => location.reload()}>Neu laden</button>
            {/if}
        </section>
    {/if}
</Rahmen>

<style>
    /* Meist ist die nächste Seite sofort da. Eine Karte, die nur aufblitzt, sähe nach einem Fehler aus. */
    .spaet { animation: zeigen 0.2s 0.5s both; }
    @keyframes zeigen { from { opacity: 0; } }
</style>
