<script lang="ts">
    import { untrack } from 'svelte';
    import { uiState, domainState } from '../state/index';

    /**
     * Sagt jederzeit, ob alles gespeichert ist. Einen Knopf dafür gibt es nicht: Jede Änderung ist in
     * dem Augenblick gespeichert, in dem sie geschieht, und genau das soll man hier sehen.
     */
    const STAND = {
        browser: ['check_circle', 'Gespeichert', 'Jede Änderung wird sofort in diesem Browser gespeichert.'],
        gestoert: ['error', 'Nicht gespeichert', 'Der Browser speichert nicht. Sichere den Plan über das Menü als Datei, bevor du das Fenster schließt.'],
        fertig: ['cloud_done', 'Gespeichert', 'Jede Änderung wird sofort auf dem Server gespeichert.'],
        laeuft: ['cloud_upload', 'Speichert …', 'Deine letzte Änderung ist unterwegs zum Server.'],
        getrennt: ['cloud_off', 'Keine Verbindung', 'Der Server ist gerade nicht zu erreichen.']
    } as const;

    // Meist ist es in wenigen Millisekunden erledigt. So kurz sähe es nach einem Flackern aus.
    let ebenNoch = $state(false);
    $effect(() => {
        if (domainState.anschluss?.speicherstand === 'laeuft') {
            ebenNoch = true;
        } else if (untrack(() => ebenNoch)) {
            const wecker = setTimeout(() => ebenNoch = false, 700);
            return () => clearTimeout(wecker);
        }
    });

    let stand = $derived.by((): keyof typeof STAND => {
        const { anschluss } = domainState;
        if (!anschluss) return uiState.speicherGestoert ? 'gestoert' : 'browser';
        return ebenNoch && anschluss.speicherstand === 'fertig' ? 'laeuft' : anschluss.speicherstand;
    });
    let [icon, text, hinweis] = $derived(STAND[stand]);
</script>

<span
    class="flex items-center gap-1.5 px-2 text-body-medium whitespace-nowrap {stand === 'gestoert' ? 'text-md-error' : 'text-md-on-surface-variant'}"
    title={hinweis} role="img" aria-label={text}
>
    <span aria-hidden="true" class="material-symbols-rounded text-[20px]">{icon}</span>
    <span class="max-lg:hidden">{text}</span>
</span>
