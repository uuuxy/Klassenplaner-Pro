<script lang="ts">
    import { uiState, domainState } from '../state/index';
    import Herkunft from './Herkunft.svelte';
    import ThemeSchalter from './ThemeSchalter.svelte';
    import { toastState } from '../toast.svelte';
    import type { Student } from '../types';
    import { fade, fly } from 'svelte/transition';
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
    let isMenuOpen = $state(false);

    /** Nur im gerade gewählten Zweig – die Aktion wirkt auch nur dort. */
    let hatFixierteImZweig = $derived(
        domainState.rawStudentsData.some(s => s.isLocked && s.schulform === uiState.activeTab)
    );
    let lastScrolledStudentId = $state<number | null>(null);

    // Im gewählten Segment ersetzt der Haken das Icon (M3-Spezifikation, wie bei
    // der Zweig-Wahl). Die Wahl liegt im Skript, nicht im Markup: Ein Literal wie
    // 'board' innerhalb des Icon-Elements hält der Icon-Scanner für einen
    // Icon-Namen und bricht den Build ab - zu Recht.
    let boardIcon = $derived(uiState.currentView === 'board' ? 'check' : 'dashboard');
    let analyseIcon = $derived(uiState.currentView === 'dashboard' ? 'check' : 'analytics');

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

        // Reiterkonfiguration je nach Profil
        const tabConfigs = isJ5 
            ? [
                { name: 'Gymnasium', typ: 'R' },
                { name: 'Förderklasse', typ: 'H' }
              ]
            : [
                { name: 'Realschule', typ: 'R' },
                { name: 'Hauptschule', typ: 'H' }
              ];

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


    let metrics = $derived.by(() => {
        let bkuFailCount = 0;
        let spanMaxLocal = 0;
        let spanMinLocal = 999;
        let rClassCount = 0;

        for (let i = 0; i < domainState.klassen.length; i++) {
            const k = domainState.klassen[i];
            if (k.typ === 'R') {
                rClassCount++;
                let bkuCount = 0;
                let spanischCount = 0;
                for (let j = 0; j < k.mitglieder.length; j++) {
                    const m = k.mitglieder[j];
                    if (m.bku) bkuCount++;
                    if (m.spanisch) spanischCount++;
                }
                if (bkuCount > 15) bkuFailCount++;
                if (spanischCount > spanMaxLocal) spanMaxLocal = spanischCount;
                if (spanischCount < spanMinLocal) spanMinLocal = spanischCount;
            }
        }

        let spanVarLocal = domainState.isDataLoaded && rClassCount > 0 ? spanMaxLocal - spanMinLocal : 0;

        return {
            bkuFail: bkuFailCount,
            spanMax: spanMaxLocal,
            spanMin: spanMinLocal,
            spanVar: spanVarLocal
        };
    });

    let bkuFail = $derived(metrics.bkuFail);
    let spanMax = $derived(metrics.spanMax);
    let spanMin = $derived(metrics.spanMin);
    let spanVar = $derived(metrics.spanVar);

    // Ausnahmeprinzip für die Status-Chips: BKU/Spanisch gelten nur im
    // Realschul-Tab des J7-Profils; sonst zählen sie als "in Ordnung".
    let bkuRelevant = $derived(uiState.activeTab === 'R' && domainState.selectedProfile?.id !== 'j5');
    let spanRelevant = $derived(bkuRelevant && domainState.klassen.some(k => k.typ === 'R'));
    // Erklärt die Quote dort, wo sie steht: Unerfüllbare Wünsche sind nicht mitgezählt,
    // sonst sähe ein gutes Ergebnis schlecht aus, ohne dass jemand etwas daran ändern kann.
    let wunschHinweis = $derived.by(() => {
        const z = domainState.kennzahlen;
        const zeilen = [`${z.erfuellt} von ${z.erfuellbar} erfüllbaren Wünschen sind erfüllt (W1, W2 und W3 gleich gewichtet).`];
        if (z.unerfuellbar > 0) zeilen.push(`${z.unerfuellbar} weitere kann keine Verteilung erfüllen: Das Wunschkind ist im anderen Zweig, gehört in eine andere Musikklasse oder steht nicht in der Liste.`);
        zeilen.push(z.ohneWunsch > 0 ? `${z.ohneWunsch} Kinder sitzen mit keinem ihrer Wunschkinder zusammen.` : 'Kein Kind sitzt ohne Wunschkind da.');
        return [...zeilen, 'Klick zeigt die Aufschlüsselung.'].join('\n');
    });
    let allesInOrdnung = $derived(
        domainState.kennzahlen.konflikte === 0 &&
        domainState.unmatchedWishes.length === 0 &&
        domainState.overfilledClasses.length === 0 &&
        (!bkuRelevant || bkuFail === 0) &&
        (!spanRelevant || spanVar <= 2)
    );
</script>

<div class="bg-md-surface-lowest rounded-md-large xl:rounded-md-full shadow-sm px-4 py-2 border border-md-outline-variant/30 print:hidden mt-4">
    <div class="flex flex-wrap items-center gap-x-4 gap-y-2">

        <h1 class="text-xl font-bold text-md-primary tracking-tight m-0 font-google whitespace-nowrap">
            Klassenplaner <span class="text-md-secondary font-medium">Pro</span>
        </h1>

        <div class="inline-flex p-1 bg-md-surface-low rounded-md-full border border-md-outline-variant/30 shadow-inner" role="group" aria-label="Ansicht-Auswahl">
            <button
                class="flex items-center gap-1.5 px-4 py-1.5 rounded-md-full text-xs font-semibold transition-all duration-200 cursor-pointer {uiState.currentView === 'board' ? 'bg-md-primary-container text-md-on-primary-container shadow-sm' : 'text-md-on-surface-variant hover:bg-md-surface-high/30'}"
                onclick={() => uiState.currentView = 'board'}
            >
                <span class="material-symbols-rounded text-[16px]">{boardIcon}</span>
                Board
            </button>
            <button
                class="flex items-center gap-1.5 px-4 py-1.5 rounded-md-full text-xs font-semibold transition-all duration-200 cursor-pointer {uiState.currentView === 'dashboard' ? 'bg-md-primary-container text-md-on-primary-container shadow-sm' : 'text-md-on-surface-variant hover:bg-md-surface-high/30'}"
                onclick={() => uiState.currentView = 'dashboard'}
            >
                <span class="material-symbols-rounded text-[16px]">{analyseIcon}</span>
                Analyse
            </button>
        </div>

        <div class="relative flex items-center flex-1 min-w-44 max-w-sm">
            <span class="material-symbols-rounded text-md-on-surface-variant absolute left-3.5 select-none pointer-events-none text-[18px]">search</span>
            <input
                type="text"
                placeholder="Schüler suchen..."
                bind:value={uiState.searchQuery}
                onkeydown={handleSearchKeyDown}
                class="w-full pl-10 pr-4 py-2 rounded-md-full border border-md-outline-variant focus:border-md-primary focus:ring-1 focus:ring-md-primary bg-md-surface-low text-md-on-surface text-xs transition-all outline-none"
            >
        </div>

        <!-- Status nach dem Ausnahmeprinzip: Probleme bekommen einen eigenen Chip,
             gesunde Zustände kollabieren zu einem einzigen "Alles in Ordnung". -->
        <div class="flex flex-wrap gap-2 items-center">
            {#if domainState.isDataLoaded}
                {#if domainState.kennzahlen.konflikte > 0}
                    <button
                        onclick={() => uiState.currentView = 'dashboard'}
                        class="px-4 py-1.5 rounded-md-full text-xs font-semibold border transition-all hover:scale-105 active:scale-95 cursor-pointer flex items-center gap-1.5 bg-md-error-container text-md-on-error-container border-md-error/20 hover:bg-md-error-container/90"
                        title="Trennungs-Konflikte im aktuellen Schulzweig ({uiState.activeTab}). Klick wechselt zur Analyse"
                    >
                        <span class="material-symbols-rounded text-[14px]">error</span>
                        {domainState.kennzahlen.konflikte} Konflikt{domainState.kennzahlen.konflikte > 1 ? 'e' : ''}
                    </button>
                {/if}
                {#if domainState.unmatchedWishes.length > 0}
                    <button
                        onclick={() => uiState.currentView = 'dashboard'}
                        class="px-4 py-1.5 rounded-md-full text-xs font-semibold border transition-all hover:scale-105 active:scale-95 cursor-pointer bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100/50 flex items-center gap-1.5"
                        title="Es gibt Wünsche/Trennungen von Namen, die nicht in der Datei sind"
                    >
                        <span class="material-symbols-rounded text-[14px]">warning</span>
                        {domainState.unmatchedWishes.length} unbekannte Wünsche
                    </button>
                {/if}
                {#if domainState.overfilledClasses.length > 0}
                    <div
                        class="px-4 py-1.5 rounded-md-full text-xs font-semibold border bg-md-error-container text-md-on-error-container border-md-error/20 flex items-center gap-1.5"
                        title={"Über Kapazität: " + domainState.overfilledClasses.map(c => `${c.name} (${c.size}/${c.max})`).join(', ') + ".\nKlassenzahl oder Standardgröße erhöhen."}
                    >
                        <span class="material-symbols-rounded text-[14px]">production_quantity_limits</span>
                        {domainState.overfilledClasses.length} Klasse{domainState.overfilledClasses.length > 1 ? 'n' : ''} überfüllt
                    </div>
                {/if}
                {#if bkuRelevant && bkuFail > 0}
                    <button
                        onclick={() => uiState.currentView = 'dashboard'}
                        class="px-4 py-1.5 rounded-md-full text-xs font-semibold border transition-all hover:scale-105 active:scale-95 cursor-pointer flex items-center gap-1.5 bg-md-error-container text-md-on-error-container border-md-error/20 hover:bg-md-error-container/90"
                        title="Mindestens eine Klasse hat mehr als 15 BKU-Schüler. Klick wechselt zur Analyse"
                    >
                        <span class="material-symbols-rounded text-[14px]">error</span>
                        BKU &gt; 15
                    </button>
                {/if}
                {#if spanRelevant && spanVar > 2}
                    <button
                        onclick={() => uiState.currentView = 'dashboard'}
                        class="px-4 py-1.5 rounded-md-full text-xs font-semibold border transition-all hover:scale-105 active:scale-95 cursor-pointer flex items-center gap-1.5 bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100/50"
                        title="Die Spanisch-Schüler sind ungleich verteilt (Spanne über 2). Klick wechselt zur Analyse"
                    >
                        <span class="material-symbols-rounded text-[14px]">warning</span>
                        Spanisch-Spanne: {spanVar}
                    </button>
                {/if}
                {#if allesInOrdnung}
                    <button
                        onclick={() => uiState.currentView = 'dashboard'}
                        class="px-4 py-1.5 rounded-md-full text-xs font-semibold border transition-all hover:scale-105 active:scale-95 cursor-pointer flex items-center gap-1.5 bg-green-50 text-green-800 border-green-200 hover:bg-green-100/50"
                        title="Keine Trennungs-Konflikte, keine überfüllten Klassen, keine unbekannten Wünsche{bkuRelevant ? ', BKU- und Spanisch-Verteilung im Rahmen' : ''}. Klick wechselt zur Analyse"
                    >
                        <span class="material-symbols-rounded text-[14px]">check_circle</span>
                        Alles in Ordnung
                    </button>
                {/if}
                <button
                    onclick={() => uiState.currentView = 'dashboard'}
                    class="px-4 py-1.5 rounded-md-full text-xs font-semibold border transition-all hover:scale-105 active:scale-95 cursor-pointer bg-md-secondary-container text-md-on-secondary-container border-md-secondary-container hover:bg-md-secondary-container/90 flex items-center gap-1.5"
                    title={wunschHinweis}
                >
                    <span class="material-symbols-rounded text-[14px]">stars</span>
                    <span>{domainState.kennzahlen.quote} % der <span class="max-xl:hidden">erfüllbaren</span> Wünsche</span>
                    {#if domainState.kennzahlen.ohneWunsch > 0}
                        <span class="font-normal">· {domainState.kennzahlen.ohneWunsch} ohne</span>
                    {/if}
                </button>
            {/if}
        </div>

        <div class="ml-auto flex items-center gap-1">
            {#if domainState.anschluss}<domainState.anschluss.Kopf />{/if}
            <ThemeSchalter />
            {#if uiState.currentView === 'board'}
                <button
                    class="hidden xl:flex p-2 rounded-md-full transition-colors cursor-pointer items-center justify-center {uiState.showStatsPane ? 'text-md-primary bg-md-primary-container/40' : 'text-md-on-surface-variant hover:bg-md-surface-high/50'}"
                    onclick={() => uiState.showStatsPane = !uiState.showStatsPane}
                    title="Live-Analyse neben dem Board {uiState.showStatsPane ? 'ausblenden' : 'einblenden'}"
                    aria-pressed={uiState.showStatsPane}
                >
                    <span class="material-symbols-rounded text-[22px]">{uiState.showStatsPane ? 'right_panel_close' : 'right_panel_open'}</span>
                </button>
            {/if}
            <div class="relative">
            <input type="file" accept=".csv,.xlsx,.xls" class="hidden" bind:this={fileInput} onchange={handleFile}>
            <input type="file" accept=".json" class="hidden" bind:this={projectInput} onchange={handleProjectImport}>
            
            <button 
                class="p-2 rounded-md-full hover:bg-md-surface-high/50 text-md-on-surface-variant transition-colors cursor-pointer flex items-center justify-center" 
                onclick={() => isMenuOpen = !isMenuOpen}
                title="Aktionen"
            >
                <span class="material-symbols-rounded text-[24px]">more_vert</span>
            </button>

            {#if isMenuOpen}
                <!-- Click outside overlay to close menu -->
                <button class="fixed inset-0 z-10 cursor-default bg-transparent border-none outline-none" onclick={() => isMenuOpen = false} aria-label="Menü schließen" tabindex="-1"></button>
                
                <div class="absolute right-0 mt-2 w-52 bg-md-surface-lowest rounded-md-medium shadow-lg border border-md-outline-variant/30 z-20 py-2 animate-in fade-in slide-in-from-top-2 duration-150 origin-top-right">
                    <button 
                        class="w-full text-left px-4 py-2 text-xs text-md-on-surface hover:bg-md-surface-low flex items-center gap-2 cursor-pointer transition-colors font-medium"
                        onclick={() => { isMenuOpen = false; fileInput.click(); }}
                    >
                        <span class="material-symbols-rounded text-[16px] text-md-on-surface-variant">upload_file</span>
                        CSV / Excel importieren
                    </button>
                    {#if domainState.darfEinteilen}
                    <button 
                        class="w-full text-left px-4 py-2 text-xs text-md-on-surface hover:bg-md-surface-low flex items-center gap-2 cursor-pointer transition-colors font-medium"
                        onclick={() => { isMenuOpen = false; projectInput.click(); }}
                    >
                        <span class="material-symbols-rounded text-[16px] text-md-on-surface-variant">folder_open</span>
                        Projekt laden
                    </button>
                    <div class="border-t border-md-outline-variant/20 my-1.5"></div>
                    <!-- Selten gebraucht, deshalb hier statt in der Werkzeugleiste: Dort
                         stand sie als fünfte gleich aussehende Pille und hat die Rangfolge
                         der täglichen Aktionen verwässert. -->
                    <button
                        class="w-full text-left px-4 py-2 text-xs text-md-on-surface hover:bg-md-surface-low flex items-center gap-2 cursor-pointer transition-colors font-medium disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent"
                        disabled={!hatFixierteImZweig}
                        title="Hebt alle Fixierungen im gerade gewählten Zweig auf"
                        onclick={() => { isMenuOpen = false; domainState.nachRueckfrage('Alle Fixierungen aufheben und neu verteilen', () => domainState.unlockAllStudents(uiState.activeTab)); }}
                    >
                        <span class="material-symbols-rounded text-[16px] text-md-on-surface-variant">lock_open</span>
                        Alle Fixierungen aufheben
                    </button>
                    {/if}
                    <div class="border-t border-md-outline-variant/20 my-1.5"></div>
                    <button
                        class="w-full text-left px-4 py-2 text-xs text-md-on-surface hover:bg-md-surface-low flex items-center gap-2 cursor-pointer transition-colors font-medium disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent"
                        disabled={!domainState.isDataLoaded}
                        onclick={() => { isMenuOpen = false; domainState.exportProject(); }}
                    >
                        <span class="material-symbols-rounded text-[16px] text-md-on-surface-variant">save</span>
                        {domainState.anschluss ? 'Kopie als Datei sichern' : 'Projekt speichern'}
                    </button>

                    <button 
                        class="w-full text-left px-4 py-2 text-xs text-md-on-surface hover:bg-md-surface-low flex items-center gap-2 cursor-pointer transition-colors font-medium disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent"
                        disabled={!domainState.isDataLoaded}
                        onclick={() => { isMenuOpen = false; handleExportSideBySideXLSXClick(); }}
                    >
                        <span class="material-symbols-rounded text-[16px] text-md-on-surface-variant">table_view</span>
                        Druckfertige Klassenlisten (Excel)
                    </button>
                    <button 
                        class="w-full text-left px-4 py-2 text-xs text-md-on-surface hover:bg-md-surface-low flex items-center gap-2 cursor-pointer transition-colors font-medium disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent"
                        disabled={!domainState.isDataLoaded}
                        onclick={() => { isMenuOpen = false; handleExportLusdLanis(); }}
                    >
                        <span class="material-symbols-rounded text-[16px] text-md-on-surface-variant">upload_file</span>
                        LUSD / LANIS Klassenliste (CSV)
                    </button>

                    <button 
                        class="w-full text-left px-4 py-2 text-xs text-md-on-surface hover:bg-md-surface-low flex items-center gap-2 cursor-pointer transition-colors font-medium disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent"
                        disabled={!domainState.isDataLoaded}
                        onclick={() => { isMenuOpen = false; window.print(); }}
                    >
                        <span class="material-symbols-rounded text-[16px] text-md-on-surface-variant">print</span>
                        Drucken
                    </button>
                    {#if domainState.darfEinteilen}
                    <div class="border-t border-md-outline-variant/20 my-1.5"></div>
                    <button 
                        class="w-full text-left px-4 py-2 text-xs text-md-error hover:bg-md-error-container/20 flex items-center gap-2 cursor-pointer transition-colors font-bold disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent"
                        disabled={!domainState.isDataLoaded}
                        onclick={() => { isMenuOpen = false; confirmReset = true; }}
                    >
                        <span class="material-symbols-rounded text-[16px] text-md-error">delete</span>
                        {domainState.anschluss ? 'Plan für alle löschen' : 'Daten zurücksetzen'}
                    </button>
                    {/if}
                    <div class="border-t border-md-outline-variant/20 my-1.5"></div>
                    <div class="px-4 py-1.5"><Herkunft /></div>
                </div>
            {/if}
            </div>
        </div>
    </div>
</div>

{#if showWarningModal}
    <!-- Backdrop -->
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div 
        class="fixed inset-0 bg-black/40 backdrop-blur-sm z-2000 flex items-center justify-center p-4" 
        transition:fade={{duration: 150}}
        onclick={cancelImport}
    >
        <!-- Modal Container -->
        <div 
            class="bg-md-surface-lowest border border-md-outline-variant/30 rounded-md-large shadow-lg max-w-lg w-full overflow-hidden flex flex-col" 
            transition:fly={{y: 20, duration: 200}}
            onclick={e => e.stopPropagation()}
        >
            <!-- Body -->
            <div class="p-6 flex gap-4 items-start">
                <div class="bg-md-primary-container text-md-primary w-12 h-12 rounded-full flex items-center justify-center shrink-0">
                    <span class="material-symbols-rounded text-[28px] select-none">sync_alt</span>
                </div>
                <div class="flex flex-col gap-2 flex-1">
                    <h3 class="text-xl font-bold text-md-on-surface font-google">Bestehende Planung gefunden</h3>
                    <p class="text-xs text-md-on-surface-variant leading-relaxed">
                        Es befinden sich bereits Schüler im System. Wie möchtest du mit der neuen CSV- oder Excel-Datei verfahren?
                        {mitarbeitende}
                    </p>
                    
                    <div class="flex flex-col gap-3 mt-4">
                        <!-- Option A: Smart Sync -->
                        <button 
                            onclick={handleSmartSync}
                            class="flex items-start gap-3 p-3 rounded-md-medium hover:bg-md-primary/5 border border-md-outline-variant/20 hover:border-md-primary transition-all text-left cursor-pointer group w-full"
                        >
                            <span class="material-symbols-rounded text-md-primary mt-0.5 select-none">sync</span>
                            <div class="flex-1">
                                <span class="block text-xs font-bold text-md-primary">Daten aktualisieren</span>
                                <span class="block text-[10px] text-md-on-surface-variant/80 mt-0.5 leading-relaxed">
                                    Übernimmt geänderte Angaben und neue Kinder. Klassen und Fixierungen bleiben, wie sie sind. Fehlen Kinder auf der neuen Liste, wirst du vor dem Entfernen gefragt.
                                </span>
                            </div>
                        </button>

                        <!-- Option B: Fresh Import -->
                        {#if domainState.darfEinteilen}
                        <button 
                            onclick={handleFreshImport}
                            class="flex items-start gap-3 p-3 rounded-md-medium hover:bg-md-error/5 border border-md-outline-variant/20 hover:border-md-error transition-all text-left cursor-pointer group w-full"
                        >
                            <span class="material-symbols-rounded text-md-error mt-0.5 select-none">restart_alt</span>
                            <div class="flex-1">
                                <span class="block text-xs font-bold text-md-error">Kompletter Neustart</span>
                                <span class="block text-[10px] text-md-on-surface-variant/80 mt-0.5 leading-relaxed">
                                    Verwirft das aktuelle Board vollständig, löscht alle manuellen Zuweisungen und lädt die neue CSV-Datei komplett frisch.
                                </span>
                            </div>
                        </button>
                        {/if}
                    </div>
                </div>
            </div>
            
            <!-- Footer -->
            <div class="bg-md-surface-low px-6 py-4 flex justify-end gap-2">
                <button 
                    onclick={cancelImport}
                    class="px-5 py-2 rounded-md-full text-xs font-bold text-md-on-surface-variant hover:bg-md-surface-high/30 transition-colors cursor-pointer"
                >
                    Abbrechen
                </button>
            </div>
        </div>
    </div>
{/if}
{#if showExportModal}
    <ExportModal 
        title={exportMode === 'excel' ? 'Excel Export konfigurieren' : 'CSV Export konfigurieren'}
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
    title={domainState.anschluss ? 'Plan für alle löschen?' : 'Alle Daten zurücksetzen?'}
    message={domainState.anschluss
        ? `Schülerliste, Klassen, Einstellungen und Verlauf dieses Jahrgangs werden auf dem Server gelöscht. Das lässt sich nicht zurücknehmen. ${mitarbeitende}`
        : 'Schülerliste, Klassen und Einstellungen dieser Planung werden gelöscht. (Mit Rückgängig wiederherstellbar)'}
    confirmText={domainState.anschluss ? 'Endgültig löschen' : 'Zurücksetzen'}
    onConfirm={() => { confirmReset = false; domainState.resetData(); }}
    onCancel={() => confirmReset = false}
/>

<ConfirmModal
    show={wartendeZuordnung !== null}
    title={fehlende.length === 1 ? 'Ein Kind fehlt auf der neuen Liste' : `${fehlende.length} Kinder fehlen auf der neuen Liste`}
    message={`Das Aktualisieren nimmt aus dem Plan: ${zaehleAuf(fehlende)}. Enthält die Liste nur Nachzügler, brich ab und nimm die vollständige Liste.`}
    confirmText="Entfernen"
    onConfirm={() => schliesseImportAb(wartendeZuordnung!)}
    onCancel={() => { wartendeZuordnung = null; pendingBuffer = null; analyse = null; }}
/>

<ConfirmModal
    show={wartendesProjekt !== null}
    title="Offenen Plan ersetzen?"
    message={`Die Projektdatei ersetzt Schülerliste, Klassen und Einstellungen, die gerade geöffnet sind. (Mit Rückgängig wiederherstellbar) ${mitarbeitende}`}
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
