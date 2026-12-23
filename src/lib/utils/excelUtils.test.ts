import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as XLSX from 'xlsx-js-style';
import { xlsxBufferToCSV, downloadAsXLSX, downloadMultiSheetXLSX } from './excelUtils';

describe('excelUtils.ts tests', () => {
    it('converts basic excel structure to CSV string correctly', () => {
        // Create a simple workbook
        const wsData = [
            ['Nachname', 'Vorname', 'Geschlecht'],
            ['Aumann', 'Anna', 'W'],
            ['Bäcker', 'Bob', 'M']
        ];
        const ws = XLSX.utils.aoa_to_sheet(wsData);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'TestSheet');

        const buffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
        
        const csv = xlsxBufferToCSV(buffer);
        expect(csv).toContain('Nachname;Vorname;Geschlecht');
        expect(csv).toContain('Aumann;Anna;W');
        expect(csv).toContain('Bäcker;Bob;M');
    });

    it('sanitizes semicolons inside cells in xlsxBufferToCSV', () => {
        const wsData = [
            ['Nachname', 'Vorname', 'Bemerkung; mit Semikolon'],
            ['Müller', 'Max', 'Eigenschaft1; Eigenschaft2']
        ];
        const ws = XLSX.utils.aoa_to_sheet(wsData);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'TestSheet');

        const buffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
        
        const csv = xlsxBufferToCSV(buffer);
        // Semicolons inside cells should be quoted: "Eigenschaft1; Eigenschaft2"
        expect(csv).toContain('"Eigenschaft1; Eigenschaft2"');
    });

    // Übernommen aus PR #108: der Download-Pfad war bisher ungetestet. Er ist reine
    // DOM-Arbeit (Blob anlegen, <a> erzeugen, klicken, aufräumen) und lässt sich nur
    // über Mocks prüfen – die Reihenfolge ist aber wichtig: ohne appendChild vor click()
    // löst Safari den Download nicht aus, ohne revokeObjectURL leckt die Blob-URL.
    describe('Download-Funktionen', () => {
        const MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

        let createObjectURLMock: ReturnType<typeof vi.fn>;
        let revokeObjectURLMock: ReturnType<typeof vi.fn>;
        let clickMock: ReturnType<typeof vi.fn>;
        let appendChildSpy: ReturnType<typeof vi.spyOn>;
        let removeChildSpy: ReturnType<typeof vi.spyOn>;
        let ankerElement: { href: string; download: string; click: ReturnType<typeof vi.fn> };
        let originalBlob: typeof Blob;
        let originalCreateObjectURL: typeof URL.createObjectURL;
        let originalRevokeObjectURL: typeof URL.revokeObjectURL;

        beforeEach(() => {
            originalBlob = globalThis.Blob;
            globalThis.Blob = vi.fn().mockImplementation(function (
                this: Record<string, unknown>, content: unknown, options: unknown
            ) {
                this.content = content;
                this.options = options;
            }) as unknown as typeof Blob;

            originalCreateObjectURL = globalThis.URL.createObjectURL;
            originalRevokeObjectURL = globalThis.URL.revokeObjectURL;
            createObjectURLMock = vi.fn().mockReturnValue('blob:test-url');
            revokeObjectURLMock = vi.fn();
            globalThis.URL.createObjectURL = createObjectURLMock as unknown as typeof URL.createObjectURL;
            globalThis.URL.revokeObjectURL = revokeObjectURLMock as unknown as typeof URL.revokeObjectURL;

            clickMock = vi.fn();
            ankerElement = { href: '', download: '', click: clickMock };

            // In der Node-Testumgebung gibt es kein document – minimal nachbilden.
            if (typeof globalThis.document === 'undefined') {
                (globalThis as { document?: unknown }).document = {
                    createElement: vi.fn(),
                    body: { appendChild: vi.fn(), removeChild: vi.fn() }
                };
            }

            vi.spyOn(globalThis.document, 'createElement')
                .mockReturnValue(ankerElement as unknown as HTMLElement);
            appendChildSpy = vi.spyOn(globalThis.document.body, 'appendChild')
                .mockImplementation((() => null) as never);
            removeChildSpy = vi.spyOn(globalThis.document.body, 'removeChild')
                .mockImplementation((() => null) as never);
        });

        afterEach(() => {
            globalThis.Blob = originalBlob;
            globalThis.URL.createObjectURL = originalCreateObjectURL;
            globalThis.URL.revokeObjectURL = originalRevokeObjectURL;
            vi.restoreAllMocks();
        });

        it('downloadAsXLSX legt den Download korrekt an und räumt auf', () => {
            downloadAsXLSX([['Kopf1', 'Kopf2'], ['Wert1', 'Wert2']], 'test-download.xlsx');

            expect(globalThis.Blob).toHaveBeenCalled();
            expect((globalThis.Blob as unknown as { mock: { calls: unknown[][] } }).mock.calls[0][1])
                .toEqual({ type: MIME });
            expect(createObjectURLMock).toHaveBeenCalled();

            expect(document.createElement).toHaveBeenCalledWith('a');
            expect(ankerElement.href).toBe('blob:test-url');
            expect(ankerElement.download).toBe('test-download.xlsx');
            expect(appendChildSpy).toHaveBeenCalled();
            expect(clickMock).toHaveBeenCalled();
            expect(removeChildSpy).toHaveBeenCalled();
            expect(revokeObjectURLMock).toHaveBeenCalledWith('blob:test-url');
        });

        it('downloadMultiSheetXLSX verarbeitet mehrere Blätter samt Formatierung', () => {
            downloadMultiSheetXLSX([
                { name: 'Blatt1', rows: [['K1'], ['W1']] },
                { name: 'Blatt2', rows: [['K2'], ['W2']], styles: [{ cell: 'A1', style: {} }] }
            ], 'test-multi.xlsx');

            expect(globalThis.Blob).toHaveBeenCalled();
            expect((globalThis.Blob as unknown as { mock: { calls: unknown[][] } }).mock.calls[0][1])
                .toEqual({ type: MIME });

            expect(document.createElement).toHaveBeenCalledWith('a');
            expect(ankerElement.download).toBe('test-multi.xlsx');
            expect(appendChildSpy).toHaveBeenCalled();
            expect(clickMock).toHaveBeenCalled();
            expect(removeChildSpy).toHaveBeenCalled();
            expect(revokeObjectURLMock).toHaveBeenCalledWith('blob:test-url');
        });
    });
});
