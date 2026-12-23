<script lang="ts">
    import { onDestroy } from 'svelte';
    import App from '../App.svelte';
    import ConfirmModal from '../lib/components/ConfirmModal.svelte';
    import { domainState, uiState } from '../lib/state/index';
    import { neueKennung } from './abgleich';
    import Eingang from './Eingang.svelte';
    import Kopf from './Kopf.svelte';
    import { Leitung } from './leitung';
    import Marke from './Marke.svelte';
    import { Mitarbeit } from './mitarbeit.svelte';
    import Personen from './Personen.svelte';
    import { Absage, als, frage, gewuenschterPlan, nebeneinander, PLANNAME, sitzung, type Ich, type PlanId, type Start } from './sitzung.svelte';
    import Verlauf from './Verlauf.svelte';

    /** Rahmen der Serverfassung: anmelden, Jahrgang öffnen, danach das Programm wie in der Einzeldatei. */
    let phase = $state<'laden' | 'probe' | 'anmelden' | 'warten' | 'planwahl' | 'ende' | 'plan'>('laden');
    let hinweis = $state('');
    let plan = $state<PlanId>('j7');
    let m = $state.raw<Mitarbeit | null>(null);
    let leitung: Leitung | undefined;
    let wecker: ReturnType<typeof setTimeout> | undefined;

    async function beginne() {
        try {
            sitzung.start ??= await frage<Start>('/api/start');
            if (sitzung.start.probe && (!als || nebeneinander)) phase = 'probe';
            else weiter(await frage<Ich>('/api/ich'));
        } catch (e) {
            if (e instanceof Absage && e.code === 401) {
                phase = sitzung.start?.probe ? 'probe' : 'anmelden';
                return;
            }
            hinweis = `${(e as Error).message} Der nächste Versuch läuft schon …`;
            wecker = setTimeout(beginne, 3000);
        }
    }

    function weiter(ich: Ich) {
        sitzung.ich = ich;
        const wahl = ich.plaene.find(x => x.id === gewuenschterPlan) ?? (ich.plaene.length === 1 ? ich.plaene[0] : undefined);
        if (wahl) oeffne(wahl.id);
        else if (ich.plaene.length > 0) phase = 'planwahl';
        else {
            phase = 'warten';
            wecker = setTimeout(beginne, 5000);
        }
    }

    function oeffne(id: PlanId) {
        plan = id;
        phase = 'plan';
        const mitarbeit = new Mitarbeit(domainState, { Kopf, Marke }, n => leitung?.schicke(n));
        const wo = new URL(`/api/plan/${id}/verbindung`, location.href.replace(/^http/, 'ws'));
        wo.searchParams.set('fenster', mitarbeit.fenster);
        if (als) wo.searchParams.set('als', als);
        leitung = new Leitung(wo.href, {
            nachricht: n => mitarbeit.empfange(n),
            getrennt: () => mitarbeit.getrennt(),
            abgewiesen: grund => {
                hinweis = grund;
                phase = 'ende';
            },
            frageGrund: async () => {
                try {
                    const ich = await frage<Ich>('/api/ich');
                    return ich.plaene.some(x => x.id === id) ? '' : 'Du hast für diesen Plan keine Rolle mehr.';
                } catch (e) {
                    return (e as Absage).code === 401 ? 'Deine Anmeldung ist abgelaufen.' : '';
                }
            }
        });
        domainState.anschluss = mitarbeit;
        domainState.selectProfile(id);
        m = mitarbeit;
        leitung.verbinde();
    }

    if (nebeneinander) void frage<Start>('/api/start').then(s => (sitzung.start = s), () => {});
    else void beginne();
    onDestroy(() => {
        clearTimeout(wecker);
        leitung?.schliesse();
    });

    // Die anderen sehen, welches Kind hier ausgewählt oder im Dialog offen ist.
    $effect(() => m?.markiere('waehlt', uiState.gewaehltId));
    $effect(() => m?.markiere('bearbeitet', uiState.isEditorOpen ? uiState.editingStudent?.id : null));
    // Nach einer neuen Fassung auf dem Server lädt sich die Seite neu, sobald hier nichts mehr offen ist.
    $effect(() => {
        if (m?.veraltet && !m.unterwegs && !uiState.isEditorOpen) location.reload();
    });

    async function erfinde() {
        const { erfundeneListe } = await import('./erfundeneKinder');
        domainState.importCSVFromBuffer(new TextEncoder().encode(erfundeneListe(plan, plan === 'j5' ? 130 : 110)).buffer as ArrayBuffer);
    }

    const paar = [['k.meier', 'Klara Meier'], ['a.schulz', 'Arne Schulz']];
</script>

<svelte:head><title>{m ? `${PLANNAME[plan]} · ` : ''}Klassenplaner Pro</title></svelte:head>
<svelte:window
    ononline={() => leitung?.verbinde()}
    onbeforeunload={(e) => { if (m?.unterwegs) e.preventDefault(); }}
/>
<!-- Beim Aufklappen des Rechners nicht erst den nächsten Versuch abwarten. -->
<svelte:document onvisibilitychange={() => { if (!document.hidden) leitung?.verbinde(); }} />

{#if nebeneinander}
    <div class="fixed inset-0 flex gap-1 bg-md-outline-variant">
        {#each paar as [konto, name] (konto)}
            <section class="flex-1 min-w-0 flex flex-col bg-md-surface">
                <h2 class="m-0 px-4 py-1.5 text-sm font-semibold text-md-on-surface bg-md-surface-high">Fenster von {name}</h2>
                <iframe class="flex-1 w-full border-0" title="Fenster von {name}" src="/?plan=j7&als={konto}"></iframe>
            </section>
        {/each}
    </div>
{:else if phase !== 'plan' || !m?.geladen}
    <Eingang phase={phase === 'plan' ? 'laden' : phase} hinweis={m?.unterbrochen && phase === 'plan' ? 'Der Server ist gerade nicht zu erreichen. Der nächste Versuch läuft schon …' : hinweis} onAngemeldet={weiter} />
{:else}
    <!-- Ohne Verbindung steht alles still: Was man jetzt täte, sähe niemand sonst. -->
    <div inert={m.unterbrochen} class={m.unterbrochen ? 'opacity-60' : ''}>
        <App />
        {#if sitzung.start?.probe && !domainState.isDataLoaded}
            <div class="fixed bottom-0 inset-x-0 p-4 flex justify-center items-center gap-3 bg-md-surface-high text-sm text-md-on-surface">
                Zum Ausprobieren:
                <button type="button" class="bg-md-primary text-md-on-primary font-semibold py-2 px-5 rounded-md-full cursor-pointer text-sm" onclick={erfinde}>Mit erfundenen Kindern füllen</button>
            </div>
        {/if}
        {#if sitzung.blatt === 'verlauf'}<Verlauf {m} {plan} onZu={() => sitzung.blatt = null} />{/if}
        {#if sitzung.blatt === 'personen'}<Personen onZu={() => sitzung.blatt = null} />{/if}
        <ConfirmModal
            show={m.frage !== null}
            zwingend
            title="{m.frage?.was}?"
            message={`${m.werNochDa} Das Ergebnis sehen alle sofort. Mit Rückgängig nimmst du nur deinen eigenen Schritt zurück. Die nächste Nachfrage kommt erst, wenn jemand anders etwas geändert hat.`}
            confirmText="Fortfahren"
            onConfirm={() => m?.beantworte(true)}
            onCancel={() => m?.beantworte(false)}
        />
    </div>
    {#if m.unterbrochen}
        <div class="fixed top-3 inset-x-0 z-4500 flex justify-center px-4 print:hidden" role="alert">
            <p class="m-0 rounded-md-full bg-amber-50 text-amber-800 border border-amber-200 shadow-md px-5 py-2.5 text-sm font-semibold flex items-center gap-2">
                <span class="material-symbols-rounded text-[20px]">cloud_off</span>
                Keine Verbindung zum Server. Es geht von selbst weiter, sobald sie wieder da ist.
            </p>
        </div>
    {/if}
    <p class="sr-only" aria-live="polite">{m.ansage}</p>
{/if}
