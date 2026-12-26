<script lang="ts">
    import { uiState, domainState } from '../state/index';
    import Dialog from './Dialog.svelte';
    import Herkunft from './Herkunft.svelte';
    import Knopfgruppe from './Knopfgruppe.svelte';
    import Kopfleiste from './Kopfleiste.svelte';
    import Menue from './Menue.svelte';
    import Menuepunkt from './Menuepunkt.svelte';
    import Speicherstand from './Speicherstand.svelte';
    import ThemeSchalter from './ThemeSchalter.svelte';
    import type { Student } from '../types';
    import { liesProjektdatei, liesSchuelerliste } from '../dateien';
    import { downloadMultiSheetXLSX } from '../utils/excelUtils';
    import { sanitizeCSVField, zaehleAuf } from '../utils/stringUtils';
    import type { ProjectData } from '../types';
    import ExportModal from './ExportModal.svelte';
    import ConfirmModal from './ConfirmModal.svelte';
    import ImportAssistent from './ImportAssistent.svelte';
    import { analysiereDatei, decodeCSVBuffer, type SpaltenZuordnung } from '../parser/csvParser';

    let fileInput: HTMLInputElement;
    let projectInput: HTMLInputElement;

    /** Nur im gerade gewählten Zweig – die Aktion wirkt auch nur dort. */
    let hatFixierteImZweig = $derived(
        domainState.rawStudentsData.some(s => s.isLocked && s.schulform === uiState.activeTab)
    );
    let zweigNamen = $derived(domainState.selectedProfile?.id === 'j5'
        ? { R: 'Gymnasium', H: 'Förderklasse' }
        : { R: 'Realschule', H: 'Hauptschule' });
    let lastScrolledStudentId = $state<number | null>(null);

    /** Wer es gleich mit abbekommt, wenn sich der ganze Plan ändert. */
    let mitarbeitende = $derived(domainState.anschluss?.werNochDa ?? '');

    let showWarningModal = $state(false);
    let showExportModal = $state(false);
    let confirmReset = $state(false);
    /** Geprüft und bereit, aber noch nicht geladen: Es würde den offenen Plan ersetzen. */
    let wartendesProjekt = $state.raw<ProjectData | null>(null);
    let pendingBuffer = $state<ArrayBuffer | null>(null);

    // Import-Assistent: zeigt die erkannte Spaltenzuordnung und lässt sie korrigieren.
    let showAssistent = $state(false);
    let analyse = $state<ReturnType<typeof analysiereDatei> | null>(null);
    /** 'neu' = frischer Import (alles ersetzen), 'sync' = Smart Sync. */
    let importModus = $state<'neu' | 'sync'>('neu');

    /** Kinder, die beim Aktualisieren aus dem Plan fielen; solange die Zuordnung wartet, fragt das Programm nach. */
    let fehlende = $state.raw<Student[]>([]);
    let wartendeZuordnung = $state.raw<SpaltenZuordnung | null>(null);

    function oeffneAssistent(modus: 'neu' | 'sync') {
        if (!pendingBuffer) return;
        importModus = modus;
        analyse = analysiereDatei(decodeCSVBuffer(pendingBuffer), domainState.selectedProfile?.tags ?? []);
        showAssistent = true;
    }

    function fuehreImportAus(zuordnung: SpaltenZuordnung) {
        showAssistent = false;
        if (!pendingBuffer) return;
        if (importModus === 'sync') {
            fehlende = domainState.fehlenAufListe(pendingBuffer, zuordnung);
            if (fehlende.length > 0) {
                wartendeZuordnung = zuordnung;
                return;
            }
        }
        schliesseImportAb(zuordnung);
    }

    function schliesseImportAb(zuordnung: SpaltenZuordnung) {
        wartendeZuordnung = null;
        if (!pendingBuffer) return;
        if (importModus === 'sync') domainState.smartSyncCSVFromBuffer(pendingBuffer, zuordnung);
        else domainState.importCSVFromBuffer(pendingBuffer, zuordnung);
        pendingBuffer = null;
        analyse = null;
    }

    // Watch for unique search query matches
    $effect(() => {
        const query = uiState.searchQuery.trim().toLowerCase();
        if (query.length < 2) {
            lastScrolledStudentId = null;
            return;
        }

        const matches = domainState.rawStudentsData.filter(s => 
            s.fullname.toLowerCase().includes(query)
        );

        if (matches.length === 1) {
            const matchedStudent = matches[0];
            if (lastScrolledStudentId !== matchedStudent.id) {
                lastScrolledStudentId = matchedStudent.id;
                uiState.scrollToStudent(matchedStudent);
            }
        } else {
            lastScrolledStudentId = null;
        }
    });

    function handleSearchKeyDown(e: KeyboardEvent) {
        if (e.key === 'Enter') {
            const query = uiState.searchQuery.trim().toLowerCase();
            if (query.length === 0) return;

            const matches = domainState.rawStudentsData.filter(s => 
                s.fullname.toLowerCase().includes(query)
            );

            if (matches.length > 0) {
                uiState.scrollToStudent(matches[0]);
                lastScrolledStudentId = matches[0].id;
            }
        }
    }

    async function handleFile(e: Event) {
        const input = e.target as HTMLInputElement;
        const datei = input.files?.[0];
        input.value = ''; // sonst löst dieselbe Datei beim zweiten Mal nichts aus
        const inhalt = datei && await liesSchuelerliste(datei);
        if (!inhalt) return;

        pendingBuffer = inhalt;
        if (domainState.isDataLoaded) {
            showWarningModal = true;
        } else {
            oeffneAssistent('neu');
        }
    }

    function handleSmartSync() {
        showWarningModal = false;
        oeffneAssistent('sync');
    }

    function handleFreshImport() {
        showWarningModal = false;
        oeffneAssistent('neu');
    }

    function cancelImport() {
        pendingBuffer = null;
        showWarningModal = false;
    }

    async function handleProjectImport(e: Event) {
        const input = e.target as HTMLInputElement;
        const datei = input.files?.[0];
        input.value = '';
        if (datei) wartendesProjekt = await liesProjektdatei(datei, domainState.selectedProfile?.id);
    }

    let exportMode = $state<'csv' | 'excel' | null>(null);

    function handleExportLusdLanis() {
        exportMode = 'csv';
        showExportModal = true;
    }

    function executeExportCsv(keys: string[]) {
        const separator = ';';
        if (keys.length === 0) return;

        let csv = keys.map(k => sanitizeCSVField(k, separator)).join(separator) + '\n';
        
        [...domainState.rawStudentsData]
            .sort((a, b) => a.nachname.localeCompare(b.nachname))
            .forEach(student => {
                const row = keys.map(key => {
                    if (key === 'Nachname') return sanitizeCSVField(student.nachname, separator);
                    if (key === 'Vorname') return sanitizeCSVField(student.vorname, separator);
                    if (key === 'Klasse_neu') return sanitizeCSVField(student.zugewiesenZu ? domainState.anzeigeName(student.zugewiesenZu) : '', separator);
                    
                    const rawVal = student.rawData?.[key] || '';
                    return sanitizeCSVField(rawVal, separator);
                });
                csv += row.join(separator) + '\n';
            });

        let link = document.createElement("a");
        let csvUrl = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: 'text/csv;charset=utf-8;' }));
        link.setAttribute("href", csvUrl);
        link.setAttribute("download", "Klassenliste_Export.csv");
        link.click();
        URL.revokeObjectURL(csvUrl);
    }


    function encodeCell(r: number, c: number): string {
        let colStr = '';
        let tempC = c;
        while (tempC >= 0) {
            colStr = String.fromCharCode((tempC % 26) + 65) + colStr;
            tempC = Math.floor(tempC / 26) - 1;
        }
        return `${colStr}${r + 1}`;
    }

    function handleExportSideBySideXLSXClick() {
        exportMode = 'excel';
        showExportModal = true;
    }

    function executeExportSideBySideXLSX(keys: string[]) {
        if (!domainState.isDataLoaded || keys.length === 0) return;

        const isJ5 = domainState.selectedProfile?.id === 'j5';
        const filename = isJ5 ? 'klassenlisten_druckversion_05.xlsx' : 'klassenlisten_druckversion_07.xlsx';
        const colsPerClass = keys.length + 1;

        const tabConfigs = (['R', 'H'] as const).map(typ => ({ name: zweigNamen[typ], typ }));

        // Farbzuteilung für Grundschulen vorbereiten (Pastellfarben)
        const baseColors = ["FFB3BA", "FFDFBA", "FFFFBA", "BAFFC9", "BAE1FF", "E8BAFF", "FFBAE1", "E2F0CB", "FFB7B2", "FFDAC1"];
        let colorIndex = 0;
        const gsColors = new Map<string, string>();

        const sheets = tabConfigs.map(config => {
            const targetKlassen = domainState.klassen
                .filter(k => k.typ === config.typ)
                .sort((a, b) => a.name.localeCompare(b.name, 'de'));

            const numClasses = targetKlassen.length;
            if (numClasses === 0) {
                return {
                    name: config.name,
                    rows: [['Keine Klassen vorhanden']],
                    styles: []
                };
            }

            const maxMembers = Math.max(...targetKlassen.map(k => k.mitglieder.length), 0);
            const rows: (string | number | boolean)[][] = [];
            const styles: { cell: string, style: any }[] = [];

            // 1. Zeile: Klassennamen
            const classRow: string[] = [];
            targetKlassen.forEach((k, idx) => {
                const startIdx = idx * colsPerClass;
                // Daneben bleibt frei: Neben einer Zelle mit leerem Text schnitte Excel einen langen Namen ab.
                classRow[startIdx] = domainState.anzeigeName(k.name);
                styles.push({ cell: encodeCell(0, startIdx), style: { font: { bold: true, sz: 14 } } });
            });
            rows.push(classRow);

            // 2. Zeile: Spaltenüberschriften
            const headerRow: string[] = [];
            targetKlassen.forEach((_, idx) => {
                const startIdx = idx * colsPerClass;
                keys.forEach((key, keyIdx) => {
                    headerRow[startIdx + keyIdx] = key;
                });
                headerRow[startIdx + keys.length] = ''; // Spacer
                
                for (let i = 0; i < colsPerClass; i++) {
                    styles.push({ cell: encodeCell(1, startIdx + i), style: { font: { bold: true } } });
                }
            });
            rows.push(headerRow);

            // Sortierte Mitglieder pro Klasse vorbereiten
            const sortedMembersPerClass = targetKlassen.map(k => {
                return [...k.mitglieder].sort((a, b) => {
                    const ln = a.nachname.localeCompare(b.nachname, 'de');
                    if (ln !== 0) return ln;
                    return a.vorname.localeCompare(b.vorname, 'de');
                });
            });

            // 3. Zeile und folgende: Schülerdaten
            for (let r = 0; r < maxMembers; r++) {
                const dataRow: string[] = [];
                const rowIndex = r + 2; // +2 for Class Name row and Headers row

                targetKlassen.forEach((_, classIdx) => {
                    const s = sortedMembersPerClass[classIdx][r];
                    const startIdx = classIdx * colsPerClass;
                    
                    if (s) {
                        keys.forEach((key, keyIdx) => {
                            if (key === 'Nachname') {
                                dataRow[startIdx + keyIdx] = s.nachname;
                            } else if (key === 'Vorname') {
                                dataRow[startIdx + keyIdx] = s.vorname;
                            } else if (key === 'Klasse_neu') {
                                dataRow[startIdx + keyIdx] = s.zugewiesenZu ? domainState.anzeigeName(s.zugewiesenZu) : '';
                            } else {
                                dataRow[startIdx + keyIdx] = s.rawData?.[key] || '';
                            }
                        });
                        dataRow[startIdx + keys.length] = ''; // Spacer
                        
                        // Farbzuteilung (immer anwenden, wenn Schüler eine Grundschule hat, unabhängig von gewählten Spalten)
                        if (s.grundschule) {
                            if (!gsColors.has(s.grundschule)) {
                                gsColors.set(s.grundschule, baseColors[colorIndex % baseColors.length]);
                                colorIndex++;
                            }
                            const bgColor = gsColors.get(s.grundschule);
                            if (bgColor) {
                                // Färbe die gesamte Zeile des Schülers (alle Daten-Spalten, Spacer ausgenommen)
                                for (let i = 0; i < keys.length; i++) {
                                    styles.push({
                                        cell: encodeCell(rowIndex, startIdx + i),
                                        style: { fill: { fgColor: { rgb: bgColor } } }
                                    });
                                }
                            }
                        }
                    } else {
                        for (let i = 0; i < colsPerClass; i++) {
                            dataRow[startIdx + i] = '';
                        }
                    }
                });
                rows.push(dataRow);
            }

            return {
                name: config.name,
                rows: rows,
                styles: styles,
                spaltenJeKlasse: colsPerClass
            };
        });

        downloadMultiSheetXLSX(sheets, filename);
    }
</script>

<input type="file" accept=".csv,.xlsx,.xls" class="hidden" bind:this={fileInput} onchange={handleFile}>
<input type="file" accept=".json" class="hidden" bind:this={projectInput} onchange={handleProjectImport}>

<Kopfleiste zusatz={domainState.selectedProfile?.id === 'j5' ? 'Jahrgang 5' : 'Jahrgang 7'}>
    <Knopfgruppe name="Seite" class="max-sm:*:flex-1">
        <button type="button" aria-pressed={uiState.currentView === 'board'} onclick={() => uiState.currentView = 'board'}>
            <span aria-hidden="true" class="material-symbols-rounded max-lg:hidden">groups</span>Klassen
        </button>
        <button type="button" aria-pressed={uiState.currentView === 'dashboard'} onclick={() => uiState.currentView = 'dashboard'}>
            <span aria-hidden="true" class="material-symbols-rounded max-lg:hidden">bar_chart</span>Auswertung
        </button>
    </Knopfgruppe>
    <div class="suchfeld flex-1 min-w-32 max-w-lg">
        <span aria-hidden="true" class="material-symbols-rounded">search</span>
        <input type="search" placeholder="Kind suchen" aria-label="Kind suchen" bind:value={uiState.searchQuery} onkeydown={handleSearchKeyDown}>
    </div>

    {#snippet rechts()}
        <Speicherstand />
        {#if domainState.anschluss}<domainState.anschluss.Kopf />{/if}
        <ThemeSchalter />
        <Menue>
            {#snippet knopf(angaben)}
                <button type="button" class="symbolknopf" aria-label="Menü" title="Menü" {...angaben}>
                    <span aria-hidden="true" class="material-symbols-rounded">more_vert</span>
                </button>
            {/snippet}
            <Menuepunkt icon="upload_file" text="Schülerliste laden" tu={() => fileInput.click()} />
            {#if domainState.darfEinteilen}<Menuepunkt icon="folder_open" text="Plan aus Datei öffnen" tu={() => projectInput.click()} />{/if}
            <hr>
            <Menuepunkt icon="print" text="Drucken" tu={() => window.print()} />
            <Menuepunkt icon="table_view" text="Klassenlisten für Excel" tu={handleExportSideBySideXLSXClick} />
            <Menuepunkt icon="download" text="Liste für LUSD und LANIS" tu={handleExportLusdLanis} />
            <Menuepunkt icon="save" text="Plan als Datei sichern" tu={() => domainState.exportProject()} />
            <!-- Neben den Klassen ist erst ab dieser Breite Platz für die Zahlen. -->
            <hr class="max-xl:hidden">
            <Menuepunkt
                class="max-xl:hidden" icon="monitoring" text="Zahlen am Rand {uiState.showStatsPane ? 'ausblenden' : 'zeigen'}"
                aus={uiState.currentView !== 'board'} tu={() => uiState.showStatsPane = !uiState.showStatsPane}
            />
            {#if domainState.darfEinteilen}
                <hr>
                <Menuepunkt
                    icon="lock_open" text="Alle Fixierungen aufheben" zusatz="Nur {zweigNamen[uiState.activeTab]}, verteilt neu" aus={!hatFixierteImZweig}
                    tu={() => domainState.nachRueckfrage('Alle Fixierungen aufheben und neu verteilen', () => domainState.unlockAllStudents(uiState.activeTab))}
                />
                <Menuepunkt icon="delete" text={domainState.anschluss ? 'Plan für alle löschen' : 'Plan löschen'} tu={() => confirmReset = true} />
            {/if}
            {#snippet fuss()}
                <hr>
                <div class="px-3 py-2"><Herkunft /></div>
            {/snippet}
        </Menue>
    {/snippet}
</Kopfleiste>

{#snippet moeglichkeit(icon: string, titel: string, text: string, tu: () => void)}
    <button type="button" class="antippbar w-full flex gap-4 p-4 rounded-md-large bg-md-surface text-left" onclick={tu}>
        <span aria-hidden="true" class="material-symbols-rounded text-md-primary">{icon}</span>
        <span>
            <span class="block text-title-medium text-md-on-surface">{titel}</span>
            <span class="block mt-0.5 text-md-on-surface-variant">{text}</span>
        </span>
    </button>
{/snippet}

{#if showWarningModal}
    <Dialog titel="Was soll mit dem jetzigen Plan geschehen?" breite="max-w-lg" onZu={cancelImport}>
        <div class="flex flex-col gap-2">
            {@render moeglichkeit('sync', 'Aktualisieren', 'Übernimmt geänderte Angaben und neue Kinder. Klassen und Fixierungen bleiben, wie sie sind. Fehlen Kinder auf der neuen Liste, wirst du vor dem Entfernen gefragt.', handleSmartSync)}
            {#if domainState.darfEinteilen}
                {@render moeglichkeit('restart_alt', 'Neu anfangen', 'Verwirft den jetzigen Plan mit allem, was von Hand gesetzt ist, und beginnt mit der neuen Liste von vorn.', handleFreshImport)}
            {/if}
        </div>
        {#if mitarbeitende}<p class="mt-4">{mitarbeitende}</p>{/if}
        {#snippet knoepfe()}<button type="button" class="knopf" onclick={cancelImport}>Abbrechen</button>{/snippet}
    </Dialog>
{/if}

{#if showExportModal}
    <ExportModal
        title={exportMode === 'excel' ? 'Welche Spalten sollen in die Klassenlisten?' : 'Welche Spalten sollen in die Liste für LUSD und LANIS?'}
        onConfirm={(keys) => {
            if (exportMode === 'csv') executeExportCsv(keys);
            if (exportMode === 'excel') executeExportSideBySideXLSX(keys);
            showExportModal = false;
        }}
        onClose={() => showExportModal = false}
    />
{/if}

<ConfirmModal
    show={confirmReset}
    title={domainState.anschluss ? 'Plan für alle löschen?' : 'Plan löschen?'}
    message={domainState.anschluss
        ? `Schülerliste, Klassen, Einstellungen und Verlauf dieses Jahrgangs werden auf dem Server gelöscht. Das lässt sich nicht zurücknehmen. ${mitarbeitende}`
        : 'Schülerliste, Klassen und Einstellungen werden aus diesem Browser gelöscht. Solange das Fenster offen ist, holt Rückgängig sie zurück.'}
    confirmText={domainState.anschluss ? 'Endgültig löschen' : 'Löschen'}
    loescht
    onConfirm={() => { confirmReset = false; domainState.resetData(); }}
    onCancel={() => confirmReset = false}
/>

<ConfirmModal
    show={wartendeZuordnung !== null}
    title={fehlende.length === 1 ? 'Ein Kind entfernen?' : `${fehlende.length} Kinder entfernen?`}
    message={`Auf der neuen Liste ${fehlende.length === 1 ? 'fehlt' : 'fehlen'}: ${zaehleAuf(fehlende)}. Enthält sie nur Nachzügler, brich ab und nimm die vollständige Liste.`}
    confirmText="Entfernen"
    loescht
    onConfirm={() => schliesseImportAb(wartendeZuordnung!)}
    onCancel={() => { wartendeZuordnung = null; pendingBuffer = null; analyse = null; }}
/>

<ConfirmModal
    show={wartendesProjekt !== null}
    title="Offenen Plan ersetzen?"
    message={`Die Datei ersetzt Schülerliste, Klassen und Einstellungen, die gerade geöffnet sind. Rückgängig holt sie zurück. ${mitarbeitende}`}
    confirmText="Ersetzen"
    onConfirm={() => { domainState.importProject(wartendesProjekt!); wartendesProjekt = null; }}
    onCancel={() => wartendesProjekt = null}
/>

<ImportAssistent
    show={showAssistent}
    headers={analyse?.headers ?? []}
    vorschau={analyse?.vorschau ?? []}
    zeilen={analyse?.zeilen ?? 0}
    zuordnung={analyse?.zuordnung!}
    profileTags={domainState.selectedProfile?.tags ?? []}
    onConfirm={fuehreImportAus}
    onCancel={() => { showAssistent = false; pendingBuffer = null; analyse = null; }}
/>
