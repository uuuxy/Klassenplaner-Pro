<script lang="ts">
    import Herkunft from '../lib/components/Herkunft.svelte';
    import ThemeSchalter from '../lib/components/ThemeSchalter.svelte';
    import { Absage, adresse, frage, meldeAb, PLANNAME, sitzung, type Ich } from './sitzung.svelte';

    /** Alles, was vor dem Plan kommt: anmelden, warten, Jahrgang wählen. */
    let { phase, hinweis = '', onAngemeldet }: {
        phase: 'laden' | 'probe' | 'anmelden' | 'warten' | 'planwahl' | 'ende';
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

    const feld = 'w-full mt-1 px-4 py-2.5 rounded-md-small border border-md-outline bg-md-surface-lowest text-md-on-surface text-sm outline-none focus:border-md-primary focus:ring-1 focus:ring-md-primary';
    const knopf = 'bg-md-primary text-md-on-primary font-semibold py-2.5 px-6 rounded-md-full shadow-sm hover:shadow-md transition-all cursor-pointer text-sm disabled:opacity-50 no-underline inline-flex items-center justify-center gap-2';
    const wahl = 'flex items-center gap-3 p-3 rounded-md-medium bg-md-surface-low border border-md-outline-variant/30 hover:border-md-primary transition-colors no-underline text-md-on-surface text-left';
</script>

<main class="min-h-screen bg-md-surface flex items-center justify-center p-6">
    <div class="w-full {phase === 'probe' ? 'max-w-xl' : 'max-w-md'} bg-md-surface-lowest border border-md-outline-variant/30 rounded-md-large shadow-lg p-8">
        <div class="flex items-start justify-between mb-6">
            <div>
                <h1 class="m-0 text-2xl font-bold text-md-primary tracking-tight font-google">Klassenplaner <span class="text-md-secondary font-medium">Pro</span></h1>
                {#if sitzung.start?.schule}<p class="m-0 mt-1 text-sm text-md-on-surface-variant">{sitzung.start.schule}</p>{/if}
            </div>
            <ThemeSchalter />
        </div>

        {#if phase === 'laden'}
            <p class="m-0 text-sm text-md-on-surface-variant" role="status">{hinweis || 'Einen Augenblick …'}</p>
        {:else if phase === 'probe'}
            <h2 class="m-0 text-lg font-bold text-md-on-surface font-google">Zum Ausprobieren: Wer bist du?</h2>
            <p class="mt-1 mb-4 text-sm text-md-on-surface-variant leading-relaxed">
                Alle Personen sind erfunden. Öffne diese Seite in zwei Fenstern und sei in jedem jemand anders, oder nimm gleich beide nebeneinander.
            </p>
            <a class="{knopf} w-full mb-4" href="/?nebeneinander">
                <span class="material-symbols-rounded text-[20px]">splitscreen_right</span>Klara Meier und Arne Schulz nebeneinander
            </a>
            <ul class="m-0 p-0 list-none grid sm:grid-cols-2 gap-2">
                {#each sitzung.start?.leute ?? [] as x (x.konto)}
                    <li>
                        <a class={wahl} href={adresse(undefined, x.konto)}>
                            <span class="min-w-0">
                                <span class="block text-sm font-semibold">{x.name}</span>
                                <span class="block text-xs text-md-on-surface-variant">{x.rollen.join(', ') || 'noch keine Rolle'}</span>
                            </span>
                        </a>
                    </li>
                {/each}
            </ul>
        {:else if phase === 'anmelden'}
            <form onsubmit={anmelden}>
                <p class="m-0 mb-4 text-sm text-md-on-surface-variant">Melde dich mit deinem Schulkonto an.</p>
                <label class="block text-xs font-semibold text-md-on-surface-variant mb-3">Anmeldename
                    <!-- svelte-ignore a11y_autofocus -->
                    <input class={feld} type="text" autocomplete="username" autocapitalize="none" spellcheck="false" required autofocus bind:value={kennung}>
                </label>
                <label class="block text-xs font-semibold text-md-on-surface-variant mb-4">Passwort
                    <input class={feld} type="password" autocomplete="current-password" required bind:value={passwort}>
                </label>
                {#if fehler}<p class="m-0 mb-4 text-sm text-md-error font-medium" role="alert">{fehler}</p>{/if}
                <button type="submit" class="{knopf} w-full" disabled={laeuft}>{laeuft ? 'Wird geprüft …' : 'Anmelden'}</button>
            </form>
        {:else if phase === 'warten'}
            <h2 class="m-0 text-lg font-bold text-md-on-surface font-google">Fast geschafft, {sitzung.ich?.name}</h2>
            <p class="mt-2 mb-6 text-sm text-md-on-surface-variant leading-relaxed" role="status">
                Dir fehlt noch eine Rolle. Die Schulleitung sieht dich jetzt unter „Personen und Rollen“ und kann dir eine geben. Diese Seite geht dann von selbst weiter.
            </p>
            {@render hinaus()}
        {:else if phase === 'planwahl'}
            <h2 class="m-0 mb-4 text-lg font-bold text-md-on-surface font-google">Welchen Jahrgang?</h2>
            <ul class="m-0 mb-6 p-0 list-none flex flex-col gap-2">
                {#each sitzung.ich?.plaene ?? [] as x (x.id)}
                    <li>
                        <a class={wahl} href={adresse(x.id)}>
                            <span class="material-symbols-rounded text-[24px] text-md-primary">school</span>
                            <span>
                                <span class="block text-sm font-semibold">{PLANNAME[x.id]}</span>
                                <span class="block text-xs text-md-on-surface-variant">{x.einteilen ? 'Klassen einteilen' : 'Schülerliste pflegen, Einteilung ansehen'}</span>
                            </span>
                        </a>
                    </li>
                {/each}
            </ul>
            {@render hinaus()}
        {:else}
            <p class="m-0 mb-6 text-sm text-md-on-surface leading-relaxed" role="alert">{hinweis}</p>
            <button type="button" class={knopf} onclick={() => location.reload()}>Neu laden</button>
        {/if}

        <div class="mt-8 text-center"><Herkunft /></div>
    </div>
</main>

{#snippet hinaus()}
    {#if sitzung.start?.probe}
        <a class="text-sm font-semibold text-md-primary" href="/">Jemand anders sein</a>
    {:else}
        <button type="button" class="p-0 bg-transparent border-0 text-sm font-semibold text-md-primary cursor-pointer" onclick={meldeAb}>Abmelden</button>
    {/if}
{/snippet}
