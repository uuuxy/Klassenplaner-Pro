<script lang="ts">
  import Dashboard from './lib/components/Dashboard.svelte';
  import Controls from './lib/components/Controls.svelte';
  import StatsPanel from './lib/components/StatsPanel.svelte';
  import ClassBoard from './lib/components/ClassBoard.svelte';
  import DistributionSettings from './lib/components/DistributionSettings.svelte';
  import LiveStats from './lib/components/LiveStats.svelte';
  import PrintView from './lib/components/PrintView.svelte';
  import ThemeSchalter from './lib/components/ThemeSchalter.svelte';
  import ImportAssistent from './lib/components/ImportAssistent.svelte';
  import ConfirmModal from './lib/components/ConfirmModal.svelte';
  import Herkunft from './lib/components/Herkunft.svelte';
  import { analysiereDatei, decodeCSVBuffer, type SpaltenZuordnung } from './lib/parser/csvParser';
  import Toast from './lib/components/Toast.svelte';
  import StudentEditorModal from './lib/components/StudentEditorModal.svelte';
  import { uiState, domainState } from './lib/state/index';
  import { liesProjektdatei, liesSchuelerliste } from './lib/dateien';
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

  function handleKeyDown(e: KeyboardEvent) {
      if (!(e.metaKey || e.ctrlKey) || uiState.angehalten) return;
      const taste = e.key.toLowerCase();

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
  onstorage={() => pruefeAnderesFenster(uiState)}
  onfocus={() => pruefeAnderesFenster(uiState)}
  onbeforeunload={(e) => { if (uiState.speicherGestoert && domainState.isDataLoaded) e.preventDefault(); }}
/>

<Toast />

{#if domainState.selectedProfile === null}
  <!-- Fullscreen Gatekeeper UI in clean Material Design 3 Look -->
  <div class="fixed inset-0 bg-md-surface flex items-center justify-center p-6 z-2000 overflow-y-auto">
    <div class="max-w-2xl w-full bg-md-surface-lowest border border-md-outline-variant/30 rounded-md-large shadow-lg p-8 md:p-12 text-center flex flex-col items-center">
      <span class="material-symbols-rounded text-[64px] text-md-primary mb-6">school</span>
      <h1 class="text-3xl font-extrabold text-md-on-surface mb-3 font-google tracking-tight">Neues Einteilungs-Projekt starten</h1>
      <p class="text-md-on-surface-variant text-sm max-w-md mb-10 leading-relaxed">
        Willkommen beim Klassenplaner. Bitte wähle das Profil für dein Einteilungs-Projekt aus:
      </p>
      
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-6 w-full">
        <!-- Card J5 -->
        <button 
          onclick={() => domainState.selectProfile('j5')}
          class="flex flex-col items-center text-center p-8 bg-md-surface-low border border-md-outline-variant/20 hover:border-md-primary/50 hover:bg-md-primary/5 rounded-md-medium shadow-sm hover:shadow-md transition-all active:scale-98 cursor-pointer group text-inherit"
        >
          <span class="material-symbols-rounded text-[40px] text-md-primary mb-4 bg-md-primary-container p-4 rounded-full group-hover:scale-110 transition-transform">child_care</span>
          <h3 class="text-lg font-bold text-md-on-surface mb-2 font-google">Jahrgang 5 Planer</h3>
          <p class="text-xs text-md-on-surface-variant/80 leading-relaxed mb-4">
            Für die Einteilung von Klassen der Orientierungsstufe (Gymnasium / Förderklasse).
          </p>
          <div class="flex flex-wrap justify-center gap-1 mt-auto">
            <span class="bg-md-surface-high/50 text-md-on-surface-variant px-2.5 py-1 rounded-md-full text-[10px] font-bold">Grundschule</span>
            <span class="bg-md-surface-high/50 text-md-on-surface-variant px-2.5 py-1 rounded-md-full text-[10px] font-bold">Bläser/Singklassen</span>
          </div>
        </button>

        <!-- Card J7 -->
        <button 
          onclick={() => domainState.selectProfile('j7')}
          class="flex flex-col items-center text-center p-8 bg-md-surface-low border border-md-outline-variant/20 hover:border-md-primary/50 hover:bg-md-primary/5 rounded-md-medium shadow-sm hover:shadow-md transition-all active:scale-98 cursor-pointer group text-inherit"
        >
          <span class="material-symbols-rounded text-[40px] text-md-primary mb-4 bg-md-primary-container p-4 rounded-full group-hover:scale-110 transition-transform">school</span>
          <h3 class="text-lg font-bold text-md-on-surface mb-2 font-google">Jahrgang 7 Planer</h3>
          <p class="text-xs text-md-on-surface-variant/80 leading-relaxed mb-4">
            Für die Differenzierung ab Klasse 7 (Realschule / Hauptschule).
          </p>
          <div class="flex flex-wrap justify-center gap-1 mt-auto">
            <span class="bg-md-surface-high/50 text-md-on-surface-variant px-2.5 py-1 rounded-md-full text-[10px] font-bold">BKU / Bili</span>
            <span class="bg-md-surface-high/50 text-md-on-surface-variant px-2.5 py-1 rounded-md-full text-[10px] font-bold">Spanisch-Wahl</span>
          </div>
        </button>
      </div>
      <div class="mt-8"><Herkunft /></div>
    </div>
  </div>
{:else}
  <main class="max-w-450 mx-auto min-h-screen px-4 pb-8">
    <!-- Bei geladenen Daten übernimmt die App-Bar im Dashboard Logo und
         Ansicht-Umschalter; der separate Header entfällt (eine Leiste weniger). -->
    {#if !domainState.isDataLoaded}
      <header class="flex flex-col sm:flex-row justify-between items-center gap-4 mb-6 border-b border-md-outline-variant/30 pb-4 pt-4 print:hidden">
        <h1 class="text-2xl font-bold text-md-primary tracking-tight m-0 font-google">
          Klassenplaner <span class="text-md-secondary font-medium">Pro</span>
        </h1>
        <div class="flex items-center gap-1">
          {#if domainState.anschluss}<domainState.anschluss.Kopf />{/if}
          <ThemeSchalter />
        </div>
      </header>
    {/if}

    {#if domainState.isDataLoaded}
      <div class="print:hidden">
        <Dashboard />
      </div>
      {#if uiState.currentView === 'board'}
        <div class="print:hidden">
          <Controls />
          <DistributionSettings />
        </div>
        <!-- Auf Papier ersetzt PrintView das Karten-Board (siehe dort). -->
        <PrintView />
        <!-- Supporting Pane: Live-Analyse dockt auf breiten Bildschirmen rechts an -->
        <div class="flex gap-4 items-start print:hidden">
          <div class="flex-1 min-w-0">
            <ClassBoard />
          </div>
          <!-- Die Übersicht hat ihre eigene Seitenspalte und zeigt die Live-Analyse dort. -->
          {#if uiState.showStatsPane && uiState.boardAnsicht !== 'uebersicht'}
            <aside class="hidden xl:block w-80 shrink-0 mt-4 print:hidden">
              <LiveStats />
            </aside>
          {/if}
        </div>
      {:else}
        <StatsPanel />
      {/if}
    {:else}
      <div class="mt-20 flex flex-col items-center justify-center text-center p-12 bg-md-surface-lowest rounded-md-large shadow-md border border-md-outline-variant/20 max-w-2xl mx-auto">
          <span class="material-symbols-rounded text-[64px] text-md-primary mb-4">school</span>
          <h2 class="text-2xl font-bold text-md-on-surface mb-2 font-google">Willkommen im Klassenplaner Pro</h2>
          <p class="text-md-on-surface-variant mb-8 max-w-md text-sm leading-relaxed">
              {domainState.anschluss
                  ? `Noch liegt hier kein Plan für ${domainState.selectedProfile.title}. Lädt eine Person die Schülerliste (Excel oder CSV) hoch, steht er sofort für alle bereit.`
                  : 'Öffne eine Schülerliste (Excel oder CSV) oder eine gespeicherte Projektdatei. Alle Daten bleiben auf diesem Rechner.'}
          </p>
          <div class="flex gap-4">
              <input type="file" accept=".csv,.xlsx,.xls" class="hidden" bind:this={emptyFileInput} onchange={handleFile}>
              <button 
                  class="bg-md-primary hover:bg-md-primary/95 text-white font-semibold py-3 px-6 rounded-md-full shadow-md hover:shadow-lg transition-all active:scale-95 cursor-pointer flex items-center gap-2 text-sm"
                  onclick={() => emptyFileInput?.click()}
              >
                  <span class="material-symbols-rounded text-[20px]">upload_file</span>
                  CSV / Excel importieren
              </button>
              
              <input type="file" accept=".json" class="hidden" bind:this={emptyProjectInput} onchange={handleProjectImport}>
              {#if domainState.darfEinteilen}
              <button 
                  class="border border-md-outline hover:bg-md-primary/5 text-md-primary font-semibold py-3 px-6 rounded-md-full transition-all active:scale-95 cursor-pointer flex items-center gap-2 text-sm"
                  onclick={() => emptyProjectInput?.click()}
              >
                  <span class="material-symbols-rounded text-[20px]">folder_open</span>
                  Projekt laden
              </button>
              {/if}
          </div>
          <div class="mt-8 pt-6 border-t border-md-outline-variant/30 w-full text-center">
              {#if !domainState.anschluss}
              <button 
                  onclick={() => domainState.selectProfile(null)}
                  class="text-md-on-surface-variant hover:text-md-primary text-sm font-medium transition-colors flex items-center gap-1.5 justify-center mx-auto cursor-pointer"
              >
                  <span class="material-symbols-rounded text-[18px]">arrow_back</span>
                  Falsches Profil? Zurück zur Auswahl
              </button>
              {/if}
              <div class="mt-6"><Herkunft /></div>
          </div>
      </div>
    {/if}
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
  <StudentEditorModal 
    student={uiState.editingStudent}
    activeTab={uiState.activeTab}
    onClose={() => uiState.closeEditor()}
    onSave={(data) => domainState.saveEditorData(data)}
  />
{/if}

{#if uiState.isLoading}
  <div class="fixed inset-0 bg-black/40 backdrop-blur-[2px] flex items-center justify-center z-3000 pointer-events-auto">
    <div class="bg-md-surface-lowest border border-md-outline-variant/30 rounded-md-medium shadow-lg p-6 max-w-xs w-full flex flex-col items-center text-center">
      <div class="w-10 h-10 border-4 border-md-primary/30 border-t-md-primary rounded-full animate-spin mb-4"></div>
      <p class="text-sm font-bold text-md-on-surface font-google">
        {uiState.loadingMessage || 'Klassen werden berechnet...'}
      </p>
      <p class="text-[10px] text-md-on-surface-variant/80 mt-2">
        Dies kann einen kurzen Moment dauern.
      </p>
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
    cancelText={domainState.isDataLoaded ? 'Älteren Stand als Datei sichern' : ''}
    onConfirm={() => location.reload()}
    onCancel={() => domainState.exportProject()}
  />
</div>
