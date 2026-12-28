<script lang="ts">
    import Kachel from '../lib/components/Kachel.svelte';
    import Rahmen from './Rahmen.svelte';
    import { abgemeldet, Absage, frage, PLANNAME, sitzung, type Ich } from './sitzung.svelte';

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
</script>

<Rahmen>
    {#if phase === 'planwahl'}
        <section class="pt-[8vh] text-center">
            <h2 class="mb-8 text-headline-small">Willkommen, {sitzung.ich?.name}</h2>
            <nav class="flex flex-wrap justify-center gap-4">
                {#each sitzung.ich?.plaene ?? [] as x (x.id)}
                    <Kachel ziel="/?plan={x.id}" icon={x.id === 'j5' ? 'child_care' : 'school'} name={PLANNAME[x.id]} text={x.einteilen ? 'Klassen einteilen' : 'Schülerliste pflegen'} />
                {/each}
                {#if sitzung.ich?.vergibtRollen}<Kachel ziel="/?rollen" icon="manage_accounts" name="Rollen und Rechte" text="Wer mitarbeiten darf" />{/if}
            </nav>
        </section>
    {:else}
        <section class={['flaeche max-w-md mx-auto mt-[8vh] p-10 max-sm:p-6 text-center', { spaet: phase === 'laden' && !hinweis }]}>
            {#if phase === 'laden'}
                <p class="text-body-large text-md-on-surface-variant" role="status">{hinweis || 'Einen Augenblick …'}</p>
            {:else if phase === 'anmelden'}
                {#if abgemeldet && !hinweis}
                    <p class="mb-6 px-4 py-3 rounded-md-medium bg-md-erfolg-container text-md-on-erfolg-container flex items-center gap-3 text-left" role="status">
                        <span aria-hidden="true" class="material-symbols-rounded text-[20px]">check_circle</span>Du bist abgemeldet. Alles ist gespeichert.
                    </p>
                {/if}
                <h2 class="text-headline-small">Anmelden</h2>
                {#if hinweis}<p class="mt-2 text-body-large" role="alert">{hinweis} Melde dich noch einmal an, dann geht es hier weiter.</p>{/if}
                <p class="mt-2 mb-8 text-body-large text-md-on-surface-variant">
                    {#if sitzung.start?.probe}Zum Ausprobieren: Anmeldename <b class="text-md-on-surface">admin</b>, Passwort <b class="text-md-on-surface">probe</b>
                    {:else}Mit deinem Schulkonto{/if}
                </p>
                <form class="flex flex-col gap-6 text-left" onsubmit={anmelden}>
                    <label class="feld">
                        <span>Anmeldename</span>
                        <!-- svelte-ignore a11y_autofocus -->
                        <input type="text" autocomplete="username" autocapitalize="none" spellcheck="false" required autofocus bind:value={kennung}>
                    </label>
                    <label class="feld">
                        <span>Passwort</span>
                        <input type="password" autocomplete="current-password" required bind:value={passwort}>
                    </label>
                    {#if fehler}<p class="text-md-error" role="alert">{fehler}</p>{/if}
                    <button type="submit" class="knopf voll" disabled={laeuft}>{laeuft ? 'Wird geprüft …' : 'Anmelden'}</button>
                </form>
            {:else if phase === 'warten'}
                <h2 class="text-headline-small">Dir fehlt noch eine Rolle</h2>
                <p class="mt-2 text-body-large text-md-on-surface-variant" role="status">
                    Die Schulleitung kann sie dir unter „Rollen und Rechte“ geben. Dann geht es hier von selbst weiter.
                </p>
            {:else}
                <p class="mb-6 text-body-large" role="alert">{hinweis}</p>
                <button type="button" class="knopf voll" onclick={() => location.reload()}>Neu laden</button>
            {/if}
        </section>
    {/if}
</Rahmen>

<style>
    /* Meist ist die nächste Seite sofort da. Eine Karte, die nur aufblitzt, sähe nach einem Fehler aus. */
    .spaet { animation: zeigen 0.2s 0.5s both; }
    @keyframes zeigen { from { opacity: 0; } }
</style>
