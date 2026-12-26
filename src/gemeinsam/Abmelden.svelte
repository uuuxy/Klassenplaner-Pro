<script lang="ts">
    import ConfirmModal from '../lib/components/ConfirmModal.svelte';
    import type { Mitarbeit } from './mitarbeit.svelte';
    import { meldeAb, type Absage } from './sitzung.svelte';

    /**
     * Abmelden, auf jeder Seite an derselben Stelle. Meist ist längst alles gespeichert. Ist die letzte
     * Änderung noch unterwegs, wartet der Knopf auf sie, und erst wenn sie nicht ankommt, fragt er.
     */
    let { m }: { m?: Mitarbeit } = $props();

    const GEDULD = 3000;
    let wartet = $state(false);
    let fragt = $state(false);
    let fehler = $state('');

    $effect(() => {
        if (!wartet) return;
        if (!m?.unterwegs) return void geh();
        // Ohne Verbindung sagt das schon der Balken oben, und sobald sie wieder da ist, geht es hier weiter.
        const wecker = setTimeout(() => fragt = !m.unterbrochen, GEDULD);
        return () => clearTimeout(wecker);
    });

    function bleib() {
        wartet = fragt = false;
        fehler = '';
    }

    async function geh() {
        bleib();
        try {
            await meldeAb();
        } catch (e) {
            fehler = (e as Absage).message;
        }
    }
</script>

<button type="button" class="knopf text-md-on-surface-variant max-lg:px-2.5" onclick={() => wartet = true} aria-label="Abmelden" title="Abmelden">
    <span aria-hidden="true" class="material-symbols-rounded">logout</span><span class="max-lg:hidden">Abmelden</span>
</button>

<ConfirmModal
    show={fragt}
    title="Noch nicht alles gespeichert"
    message="Deine letzte Änderung ist noch nicht auf dem Server. Meldest du dich jetzt ab, geht sie verloren."
    confirmText="Trotzdem abmelden"
    cancelText="Angemeldet bleiben"
    loescht
    onConfirm={geh}
    onCancel={bleib}
/>
<ConfirmModal
    show={fehler !== ''}
    title="Du bist noch angemeldet"
    message="Das Abmelden hat nicht geklappt. {fehler}"
    confirmText="Noch einmal versuchen"
    cancelText="Schließen"
    onConfirm={geh}
    onCancel={bleib}
/>
