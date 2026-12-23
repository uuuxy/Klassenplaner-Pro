import * as XLSX from 'xlsx-js-style';

/**
 * Liest eine .xlsx/.xls-Datei (als ArrayBuffer) und gibt den Inhalt
 * des ersten Tabellenblatts als Semikolon-getrennten CSV-String zurück.
 * Wird vom CSVParser weiterverarbeitet (encoding-safe, da reiner UTF-16-String).
 */
export function xlsxBufferToCSV(buffer: ArrayBuffer): string {
    const wb = XLSX.read(buffer, { type: 'array', raw: false });
    const ws = wb.Sheets[wb.SheetNames[0]];
    const rows: unknown[][] = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '' });

    return rows
        .filter(row => (row as string[]).some(cell => String(cell).trim() !== ''))
        .map(row =>
            (row as string[]).map(cell => {
                const s = String(cell ?? '').trim();
                // Zeilenumbrüche im Zellinhalt zu Leerzeichen normalisieren.
                const sanitized = s.replace(/[\r\n]+/g, ' ');
                // Zellen mit Trennzeichen ODER Anführungszeichen müssen gequotet und
                // die enthaltenen Quotes verdoppelt werden ("") – sonst verschiebt ein
                // einzelnes Quote/Semikolon (z.B. in Bemerkungen) alle Folgespalten.
                return (sanitized.includes(';') || sanitized.includes('"'))
                    ? `"${sanitized.replace(/"/g, '""')}"`
                    : sanitized;
            }).join(';')
        )
        .join('\n');
}

/**
 * Erstellt eine .xlsx-Datei aus einer 2D-Tabelle (erste Zeile = Überschriften)
 * und startet den Browser-Download.
 */
export function downloadAsXLSX(
    rows: (string | number | boolean)[][],
    filename: string,
    sheetName = 'Klassenliste'
): void {
    const ws = XLSX.utils.aoa_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, sheetName);

    // Schreibe als ArrayBuffer und erstelle manuell einen Blob-Download
    const wbOut: ArrayBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    const blob = new Blob([wbOut], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    // M8-Fix: Safari/iOS braucht ein angehängtes Element, damit click() funktioniert
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}

/**
 * Erstellt eine .xlsx-Datei mit mehreren Tabellenblättern (Sheets)
 * und startet den Browser-Download.
 */
export function downloadMultiSheetXLSX(
    sheets: { name: string; rows: (string | number | boolean)[][], styles?: { cell: string, style: any }[] }[],
    filename: string
): void {
    const wb = XLSX.utils.book_new();
    sheets.forEach(s => {
        const ws = XLSX.utils.aoa_to_sheet(s.rows);
        if (s.styles) {
            s.styles.forEach(({ cell, style }) => {
                if (ws[cell]) {
                    ws[cell].s = style;
                }
            });
        }
        XLSX.utils.book_append_sheet(wb, ws, s.name);
    });

    const wbOut: ArrayBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    const blob = new Blob([wbOut], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}
