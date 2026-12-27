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
    import Rollen from './Rollen.svelte';
    import { Absage, frage, gewuenschterPlan, PLANNAME, sitzung, zuDenRollen, type Ich, type PlanId, type Start } from './sitzung.svelte';
    import Verlauf from './Verlauf.svelte';

    /** Rahmen der Serverfassung: anmelden, Jahrgang öffnen, danach das Programm wie in der Einzeldatei. */
    let phase = $state<'laden' | 'anmelden' | 'warten' | 'planwahl' | 'rollen' | 'ende' | 'plan'>('laden');
    let hinweis = $state('');
    let plan = $state<PlanId>('j7');
    let m = $state.raw<Mitarbeit | null>(null);
    /** Wer an `m` arbeitet. */
    let konto = '';
    let leitung: Leitung | undefined;
    /** Nach zwölf Stunden und nach jedem Neustart des Servers. Wortgleich in `server/anmeldung.go`. */
    const ABGELAUFEN = 'Deine Anmeldung ist abgelaufen.';
    let wecker: ReturnType<typeof setTimeout> | undefined;
    async function beginne() {
        try {
            sitzung.start ??= await frage<Start>('/api/start');
            weiter(await frage<Ich>('/api/ich'));
        } catch (e) {
            if (e instanceof Absage && e.code === 401) {
                hinweis = '';
                phase = 'anmelden';
                return;
            }
            hinweis = `${(e as Error).message} Der nächste Versuch läuft schon …`;
            wecker = setTimeout(beginne, 3000);
        }
    }

    function weiter(ich: Ich) {
        const wahl = ich.plaene.find(x => x.id === gewuenschterPlan) ?? (ich.plaene.length === 1 ? ich.plaene[0] : undefined);
        // Was in diesem Fenster noch offen ist, darf nicht unter einem anderen Namen oder in einem anderen Plan landen.
        if (m && (ich.konto !== konto || wahl?.id !== plan)) {
            sitzung.geht = true;
            location.reload();
            return;
        }
        sitzung.ich = ich;
        konto = ich.konto;
        if (zuDenRollen && ich.vergibtRollen) phase = 'rollen';
        else if (wahl) oeffne(wahl.id);
        else if (ich.plaene.length > 0) phase = 'planwahl';
        else {
            phase = 'warten';
            wecker = setTimeout(beginne, 5000);
        }
    }

    function oeffne(id: PlanId) {
        plan = id;
        phase = 'plan';
        // Wer sich hier neu anmelden musste, macht mit demselben weiter: Darin steht noch, was der Server nicht bestätigt hat.
        const mitarbeit = m ?? new Mitarbeit(domainState, { Kopf, Marke }, n => leitung?.schicke(n));
        const wo = new URL(`/api/plan/${id}/verbindung`, location.href.replace(/^http/, 'ws'));
        wo.searchParams.set('fenster', mitarbeit.fenster);
        leitung = new Leitung(wo.href, {
            nachricht: n => mitarbeit.empfange(n),
            getrennt: () => mitarbeit.getrennt(),
            abgewiesen: grund => {
                if (sitzung.geht) return;
                hinweis = grund;
                if (grund !== ABGELAUFEN) phase = 'ende';
                else {
                    sitzung.ich = null;
                    phase = 'anmelden';
                }
            },
            frageGrund: async () => {
                try {
                    const ich = await frage<Ich>('/api/ich');
                    return ich.plaene.some(x => x.id === id) ? '' : 'Du hast für diesen Plan keine Rolle mehr.';
                } catch (e) {
                    return (e as Absage).code === 401 ? ABGELAUFEN : '';
                }
            }
        });
        if (!m) {
            domainState.anschluss = mitarbeit;
            domainState.selectProfile(id);
            m = mitarbeit;
        }
        leitung.verbinde();
    }

    void beginne();
    onDestroy(() => {
        clearTimeout(wecker);
        leitung?.schliesse();
    });

    // Die anderen sehen, welches Kind hier ausgewählt oder im Dialog offen ist.
    $effect(() => m?.markiere('waehlt', uiState.gewaehltId));
    $effect(() => m?.markiere('bearbeitet', uiState.isEditorOpen ? uiState.editingId : null));
    // Nach einer neuen Fassung auf dem Server lädt sich die Seite neu, sobald hier nichts mehr offen ist.
    $effect(() => {
        if (m?.veraltet && !m.unterwegs && !uiState.isEditorOpen) location.reload();
    });

    async function erfinde() {
        const { erfundeneListe } = await import('./erfundeneKinder');
        domainState.importCSVFromBuffer(new TextEncoder().encode(erfundeneListe(plan, plan === 'j5' ? 130 : 110)).buffer as ArrayBuffer);
    }
</script>

<svelte:head><title>{m ? `${PLANNAME[plan]} · ` : ''}Klassenplaner Pro</title></svelte:head>
<svelte:window
    ononline={() => leitung?.verbinde()}
    onbeforeunload={(e) => { if (m?.unterwegs && !sitzung.geht) e.preventDefault(); }}
/>
<!-- Beim Aufklappen des Rechners nicht erst den nächsten Versuch abwarten. -->
<svelte:document onvisibilitychange={() => { if (!document.hidden) leitung?.verbinde(); }} />

{#if phase === 'rollen'}
    <Rollen />
{:else if phase !== 'plan' || !m?.geladen}
    <Eingang phase={phase === 'plan' ? 'laden' : phase} hinweis={m?.unterbrochen && phase === 'plan' ? 'Der Server ist gerade nicht zu erreichen. Der nächste Versuch läuft schon …' : hinweis} onAngemeldet={weiter} />
{:else}
    <!-- Ohne Verbindung steht alles still: Was man jetzt täte, sähe niemand sonst. -->
    <div inert={m.unterbrochen} class={m.unterbrochen ? 'opacity-60' : ''}>
        <App />
        {#if sitzung.start?.probe && !domainState.isDataLoaded}
            <div class="fixed bottom-0 inset-x-0 p-4 flex flex-wrap justify-center items-center gap-3 bg-md-surface-high">
                Zum Ausprobieren:
                <button type="button" class="knopf ton" onclick={erfinde}>Mit erfundenen Kindern füllen</button>
            </div>
        {/if}
        {#if sitzung.blatt === 'verlauf'}<Verlauf {m} {plan} onZu={() => sitzung.blatt = null} />{/if}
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
            <p class="flex items-center gap-3 px-5 py-3 rounded-md-large shadow-lg bg-md-warnung-container text-md-on-warnung-container text-label-large">
                <span aria-hidden="true" class="material-symbols-rounded text-[20px]">cloud_off</span>
                Keine Verbindung zum Server. Es geht von selbst weiter, sobald sie wieder da ist.
            </p>
        </div>
    {/if}
    <p class="sr-only" aria-live="polite">{m.ansage}</p>
{/if}
