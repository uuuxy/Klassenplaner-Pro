import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as XLSX from 'xlsx-js-style';
import { baueMappe, downloadMultiSheetXLSX, richteDruckEin, xlsxBufferToCSV } from './excelUtils';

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

    // CVE-2023-30533, siehe liesErstesBlatt. Ohne das Aufräumen dort trägt danach jedes Objekt ein Feld „c“.
    it('lässt sich von einer präparierten Datei nichts unterschieben', () => {
        const wb = XLSX.utils.book_new();
        const ws = XLSX.utils.aoa_to_sheet([['Nachname'], ['Aumann']]);
        ws.A2.c = [{ a: 'x', t: 'y' }];
        XLSX.utils.book_append_sheet(wb, ws, 'Liste');
        const datei = XLSX.CFB.read(new Uint8Array(XLSX.write(wb, { bookType: 'xlsx', type: 'array' })), { type: 'array' });
        const kommentare = datei.FileIndex.find((f: { name: string }) => f.name.startsWith('comments'));
        const xml = new TextDecoder().decode(new Uint8Array(kommentare.content));
        expect(xml).toContain('ref="A2"');
        kommentare.content = new TextEncoder().encode(xml.replace('ref="A2"', 'ref="__proto__"'));
        kommentare.size = kommentare.content.length;

        const inhalt = new Uint8Array(XLSX.CFB.write(datei, { type: 'array', fileType: 'zip' })).buffer;
        expect(xlsxBufferToCSV(inhalt)).toBe('Nachname\nAumann');
        expect(Object.keys(Object.prototype)).toEqual([]);
    });

    describe('Klassenlisten zum Drucken', () => {
        // Zwei Spalten je Klasse und eine leere bis zur nächsten.
        const klassen = (kinder: number[], bemerkung = 'x') => [
            kinder.flatMap((_, k) => [`07R${k + 1}`, undefined, undefined]),
            kinder.flatMap(() => ['Nachname', 'Bemerkung zum Kind', '']),
            ...Array.from({ length: Math.max(...kinder) }, (_, i) => kinder.flatMap(n => (i < n ? [`Kind${i}`, bemerkung, ''] : ['', '', ''])))
        ] as string[][];
        const mappe = (rows: string[][]) => {
            const inhalt = baueMappe([{ name: 'Förderklasse', rows, spaltenJeKlasse: 3 }]);
            const blatt = XLSX.CFB.find(XLSX.CFB.read(inhalt, { type: 'array' }), '/xl/worksheets/sheet1.xml');
            const wb = XLSX.read(inhalt, { type: 'array', cellStyles: true });
            return { xml: new TextDecoder().decode(new Uint8Array(blatt.content)), ws: wb.Sheets['Förderklasse'], bereich: wb.Workbook?.Names?.[0]?.Ref };
        };

        it('gibt jeder Klasse ihren eigenen Druckbereich, einer leeren keinen', () => {
            expect(mappe(klassen([35, 0, 9])).bereich).toBe("'Förderklasse'!$A$1:$B$37,'Förderklasse'!$G$1:$H$11");
        });

        it('druckt quer und so groß, dass 35 Kinder auf ein Blatt passen', () => {
            const prozent = (n: number) => Number(/<pageMargins[^>]*\/><pageSetup paperSize="9" scale="(\d+)" orientation="landscape"\/>/.exec(mappe(klassen([n])).xml)?.[1]);
            expect(prozent(20)).toBe(100);
            // 35 Kinder, zwei Zeilen Überschrift und der Klassenname, je Zeile 20 Bildpunkte.
            expect(prozent(35)).toBeLessThan(100);
            expect((prozent(35) / 100) * 20 * (35 + 2 + 1.4)).toBeLessThan(736);
        });

        it('macht eine Zeile höher, wenn eine Bemerkung umbricht, statt sie abzuschneiden', () => {
            const { ws } = mappe(klassen([2], 'Sitzt gern vorne und braucht nach der Pause etwas länger'));
            expect(ws['!rows']?.[2]?.hpt).toBe(30);
            expect(ws['!cols']?.[1]?.width).toBeLessThan(40);
        });

        it('liest sich wieder ein wie jede andere Liste', () => {
            const csv = xlsxBufferToCSV(baueMappe([{ name: 'A', rows: klassen([2]), spaltenJeKlasse: 3 }]).buffer);
            expect(csv).toContain('Kind1;x');
        });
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
