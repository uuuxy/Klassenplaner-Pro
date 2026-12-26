<script lang="ts">
  import { on } from 'svelte/events';
  import Dashboard from './lib/components/Dashboard.svelte';
  import Controls from './lib/components/Controls.svelte';
  import StatsPanel from './lib/components/StatsPanel.svelte';
  import ClassBoard from './lib/components/ClassBoard.svelte';
  import DistributionSettings from './lib/components/DistributionSettings.svelte';
  import LiveStats from './lib/components/LiveStats.svelte';
  import PrintView from './lib/components/PrintView.svelte';
  import Kachel from './lib/components/Kachel.svelte';
  import Kopfleiste from './lib/components/Kopfleiste.svelte';
  import ThemeSchalter from './lib/components/ThemeSchalter.svelte';
  import ImportAssistent from './lib/components/ImportAssistent.svelte';
  import ConfirmModal from './lib/components/ConfirmModal.svelte';
  import Herkunft from './lib/components/Herkunft.svelte';
  import { analysiereDatei, decodeCSVBuffer, type SpaltenZuordnung } from './lib/parser/csvParser';
  import Toast from './lib/components/Toast.svelte';
  import StudentEditorModal from './lib/components/StudentEditorModal.svelte';
  import { uiState, domainState } from './lib/state/index';
  import { liesProjektdatei, liesSchuelerliste } from './lib/dateien';
  import { toastState } from './lib/toast.svelte';
  import { pruefeAnderesFenster } from './lib/persistence';

  // $state, weil die Komponente durch die Runes unten im Runes-Modus läuft und
  // bind:this-Referenzen dort reaktiv deklariert sein müssen.
  let emptyFileInput = $state<HTMLInputElement>();
  let emptyProjectInput = $state<HTMLInputElement>();

  // Import-Assistent für den Erstimport (leerer Startbildschirm).
  let showAssistent = $state(false);
  let analyse = $state<ReturnType<typeof analysiereDatei> | null>(null);
  let pendingBuffer = $state<ArrayBuffer | null>(null);

  async function handleFile(e: Event) {
      const input = e.target as HTMLInputElement;
      const datei = input.files?.[0];
      input.value = ''; // sonst löst dieselbe Datei beim zweiten Mal nichts aus
      const inhalt = datei && await liesSchuelerliste(datei);
      if (!inhalt) return;

      // Nicht sofort importieren: erst die erkannte Spaltenzuordnung zeigen.
      pendingBuffer = inhalt;
      analyse = analysiereDatei(decodeCSVBuffer(inhalt), domainState.selectedProfile?.tags ?? []);
      showAssistent = true;
  }

  function fuehreImportAus(zuordnung: SpaltenZuordnung) {
      showAssistent = false;
      if (pendingBuffer) domainState.importCSVFromBuffer(pendingBuffer, zuordnung);
      pendingBuffer = null;
      analyse = null;
  }

  async function handleProjectImport(e: Event) {
      const input = e.target as HTMLInputElement;
      const datei = input.files?.[0];
      input.value = '';
      const projekt = datei && await liesProjektdatei(datei, domainState.selectedProfile?.id);
      if (projekt) domainState.importProject(projekt);
  }

  /**
   * Wer mitten im Tippen schliesst, soll auch das letzte Feld gespeichert haben. Das Feld nur zu
   * verlassen (`blur`) reicht nicht: Beim Schliessen nimmt Safari das nicht mehr an, und das iPad
   * kennt kein `beforeunload`. Dort endet ein Fenster oft schon, wenn es in den Hintergrund geht.
   */
  function sichereEingabe() {
      const feld = document.activeElement;
      if (feld?.matches('input:not([type=checkbox], [type=file])')) feld.dispatchEvent(new Event('change', { bubbles: true }));
  }
  // Vor allen anderen (capture), damit die Serverfassung danach weiss, dass noch etwas unterwegs ist.
  $effect(() => on(window, 'beforeunload', sichereEingabe, { capture: true }));

  function handleKeyDown(e: KeyboardEvent) {
      if (!(e.metaKey || e.ctrlKey) || uiState.angehalten) return;
      const taste = e.key.toLowerCase();

      // Aus Gewohnheit gedrückt. Der Browser legte sonst die ganze Seite als Datei ab.
      if (taste === 's' && domainState.isDataLoaded) {
          e.preventDefault();
          sichereEingabe();
          if (uiState.speicherGestoert) domainState.exportProject();
          else toastState.add('Alles ist gespeichert. Das geschieht bei jeder Änderung von selbst.', 'success');
          return;
      }

      // Im Textfeld nimmt Strg+Z das Getippte zurück, wie überall sonst auch.
      if ((e.target as Element).matches?.('input:not([type=checkbox])')) return;

      // Strg+Umschalt+Z und Strg+Y sind beide gebräuchlich – wir nehmen beide an.
      const willWiederherstellen = (taste === 'z' && e.shiftKey) || taste === 'y';
      if (willWiederherstellen) {
          if (domainState.canRedo) {
              e.preventDefault();
              domainState.redo();
          }
          return;
      }

      if (taste === 'z' && domainState.canUndo) {
          e.preventDefault();
          domainState.undo();
      }
  }
</script>

<!--
  Beim Schliessen fragt der Browser nur nach, wenn der Plan nirgends gespeichert ist. Sonst
  steht jede Änderung längst im Browser, und die Frage wäre bloss lästig.
-->
<svelte:window
  onkeydown={handleKeyDown}
  onpagehide={sichereEingabe}
  onstorage={() => pruefeAnderesFenster(uiState)}
  onfocus={() => pruefeAnderesFenster(uiState)}
  onbeforeunload={(e) => { if (uiState.speicherGestoert && domainState.isDataLoaded) e.preventDefault(); }}
/>
<svelte:document onvisibilitychange={() => { if (document.hidden) sichereEingabe(); }} />

<Toast />

{#if domainState.isDataLoaded}
  <Dashboard />
  {#if uiState.currentView === 'board'}
    <main class="px-6 max-sm:px-4 pb-4 print:hidden">
      <Controls />
      <DistributionSettings />
      <div class="flex gap-3 items-start mt-3">
        <div class="flex-1 min-w-0"><ClassBoard /></div>
        <!-- Die Übersicht hat ihre eigene Seitenspalte und zeigt die Zahlen dort. -->
        {#if uiState.showStatsPane && uiState.boardAnsicht !== 'uebersicht'}
          <aside class="flaeche hidden xl:block w-80 shrink-0 p-4 sticky top-3"><LiveStats /></aside>
        {/if}
      </div>
    </main>
    <!-- Auf Papier ersetzt PrintView das Karten-Board (siehe dort). -->
    <PrintView />
  {:else}
    <StatsPanel />
  {/if}
{:else}
  <Kopfleiste zusatz={domainState.selectedProfile ? (domainState.selectedProfile.id === 'j5' ? 'Jahrgang 5' : 'Jahrgang 7') : ''}>
    {#snippet rechts()}
      {#if domainState.anschluss}<domainState.anschluss.Kopf />{/if}
      <ThemeSchalter />
    {/snippet}
  </Kopfleiste>
  <main class="px-6 max-sm:px-4 pt-[8vh] pb-8 flex flex-col items-center text-center">
    {#if domainState.selectedProfile === null}
      <h2 class="mb-8 text-headline-small">Welchen Jahrgang möchtest du einteilen?</h2>
      <div class="flex flex-wrap justify-center gap-4">
        <Kachel icon="child_care" name="Jahrgang 5" text="Gymnasium und Förderklasse, mit Grundschulgruppen, Bläser- und Singklasse" onWahl={() => domainState.selectProfile('j5')} />
        <Kachel icon="school" name="Jahrgang 7" text="Realschule und Hauptschule, mit Bekenntnisunterricht und Spanisch" onWahl={() => domainState.selectProfile('j7')} />
      </div>
    {:else}
      <div class="flaeche w-full max-w-xl p-10 max-sm:p-6 flex flex-col items-center">
        <span class="mb-4 p-4 rounded-md-full bg-md-secondary-container text-md-on-secondary-container flex">
          <span aria-hidden="true" class="material-symbols-rounded text-[32px]">upload_file</span>
        </span>
        <h2 class="mb-2 text-headline-small">Womit möchtest du anfangen?</h2>
        <p class="mb-8 max-w-md text-body-large text-md-on-surface-variant">
          {domainState.anschluss
            ? 'Lade die Schülerliste aus Excel oder als CSV. Danach steht sie sofort für alle bereit, die diesen Plan bearbeiten.'
            : 'Lade eine Schülerliste aus Excel oder als CSV, oder öffne einen gesicherten Plan. Alle Daten bleiben auf diesem Rechner.'}
        </p>
        <input type="file" accept=".csv,.xlsx,.xls" class="hidden" bind:this={emptyFileInput} onchange={handleFile}>
        <input type="file" accept=".json" class="hidden" bind:this={emptyProjectInput} onchange={handleProjectImport}>
        <div class="flex flex-wrap justify-center gap-2">
          <button type="button" class="knopf voll" onclick={() => emptyFileInput?.click()}>
            <span aria-hidden="true" class="material-symbols-rounded">upload_file</span>Schülerliste laden
          </button>
          {#if domainState.darfEinteilen}
            <button type="button" class="knopf rand" onclick={() => emptyProjectInput?.click()}>
              <span aria-hidden="true" class="material-symbols-rounded">folder_open</span>Plan aus Datei öffnen
            </button>
          {/if}
        </div>
        {#if !domainState.anschluss}
          <button type="button" class="knopf mt-6" onclick={() => domainState.selectProfile(null)}>
            <span aria-hidden="true" class="material-symbols-rounded">arrow_back</span>Anderer Jahrgang
          </button>
        {/if}
      </div>
    {/if}
    <div class="mt-10"><Herkunft /></div>
  </main>
{/if}

<!-- In der Serverfassung kann jemand anders schneller sein: Dann liegt schon eine Liste da, und diese hier wischte sie weg. -->
<ImportAssistent
  show={showAssistent && !domainState.isDataLoaded}
  headers={analyse?.headers ?? []}
  vorschau={analyse?.vorschau ?? []}
  zeilen={analyse?.zeilen ?? 0}
  zuordnung={analyse?.zuordnung!}
  profileTags={domainState.selectedProfile?.tags ?? []}
  onConfirm={fuehreImportAus}
  onCancel={() => { showAssistent = false; pendingBuffer = null; analyse = null; }}
/>

{#if uiState.isEditorOpen}
  <StudentEditorModal />
{/if}

<ConfirmModal
  show={uiState.zuLoeschen !== null}
  title="{uiState.zuLoeschen?.fullname} löschen?"
  message="Das Kind kommt aus der Schülerliste. Rückgängig holt es zurück."
  confirmText="Löschen"
  loescht
  onConfirm={() => {
    const { id } = uiState.zuLoeschen!;
    uiState.zuLoeschen = null;
    uiState.closeEditor();
    domainState.deleteStudent(id);
  }}
  onCancel={() => uiState.zuLoeschen = null}
/>

{#if uiState.isLoading}
  <div class="fixed inset-0 z-3000 flex items-center justify-center p-4 bg-black/32 print:hidden" role="status">
    <div class="dialog max-w-xs p-6 flex-row items-center gap-5">
      <span class="w-10 h-10 shrink-0 rounded-md-full border-4 border-md-secondary-container border-t-md-primary animate-spin"></span>
      <span class="text-body-large">{uiState.loadingMessage || 'Klassen werden berechnet …'}</span>
    </div>
  </div>
{/if}

<!--
  Eigene Ebene über Startbildschirm und offenen Dialogen: Was in einem angehaltenen Fenster
  noch geschieht, wird nicht gespeichert. Neu laden statt den Stand hier auszutauschen, weil
  dabei auch offene Dialoge, Auswahl und Rückgängig-Schritte des alten Standes verschwinden.
-->
<div class="relative z-4000 print:hidden">
  <ConfirmModal
    show={uiState.angehalten}
    zwingend
    title="Plan in einem anderen Fenster geändert"
    message="Dieses Fenster zeigt einen älteren Stand und ist angehalten, damit nichts überschrieben wird. Beim Weiterarbeiten lädt es den neuesten Stand."
    confirmText="Hier weiterarbeiten"
    cancelText={domainState.isDataLoaded ? 'Älteren Stand sichern' : ''}
    onConfirm={() => location.reload()}
    onCancel={() => domainState.exportProject()}
  />
</div>
