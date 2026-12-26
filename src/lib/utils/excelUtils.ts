import * as XLSX from 'xlsx-js-style';

/**
 * Das Paket hat eine bekannte Lücke (CVE-2023-30533): Ein Kommentar an der „Zelle“ `__proto__` hängt sich an
 * den Prototyp, und danach trägt ihn jedes Objekt im Programm. Repariert gibt es das Paket nur ohne die
 * Formatierung, die unsere Klassenlisten brauchen. Deshalb kommt hier weg, was dabei hängen blieb.
 */
function liesErstesBlatt(buffer: ArrayBuffer): XLSX.WorkSheet {
    try {
        const wb = XLSX.read(buffer, { type: 'array', raw: false });
        return wb.Sheets[wb.SheetNames[0]];
    } finally {
        for (const feld of Object.keys(Object.prototype)) delete (Object.prototype as Record<string, unknown>)[feld];
    }
}

/**
 * Liest eine .xlsx/.xls-Datei (als ArrayBuffer) und gibt den Inhalt
 * des ersten Tabellenblatts als Semikolon-getrennten CSV-String zurück.
 * Wird vom CSVParser weiterverarbeitet (encoding-safe, da reiner UTF-16-String).
 */
export function xlsxBufferToCSV(buffer: ArrayBuffer): string {
    const ws = liesErstesBlatt(buffer);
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

type Zeilen = (string | number | boolean)[][];

export interface Tabellenblatt {
    name: string;
    rows: Zeilen;
    styles?: { cell: string; style: any }[];
    /** Stehen Klassen nebeneinander: So viele Spalten hat eine, samt der leeren Spalte bis zur nächsten. */
    spaltenJeKlasse?: number;
}

/**
 * Platz auf A4 quer, gerechnet wie Excel am Bildschirm: Eine Spalte misst sieben Bildpunkte je Zeichen
 * und fünf für den Rand, eine Zeile zwanzig. Gedruckt werden Spalten gut sechs Prozent breiter, und jeder
 * Drucker rechnet etwas anders. Von 1064 mal 736 bleibt deshalb Reserve: Ragte auch nur eine Spalte
 * hinaus, ergäbe sie ein ganzes Blatt mehr.
 */
const DRUCK = { breite: 960, hoehe: 695, rand: 0.3, breitesteSpalte: 34 };

/** Zeilen, die ein Text in einer Spalte dieser Breite braucht. */
function zeilenzahl(text: string, breite: number): number {
    let zeilen = 1;
    let stand = 0;
    for (const wort of text.split(' ')) {
        if (stand > 0 && stand + 1 + wort.length > breite) {
            zeilen++;
            stand = 0;
        }
        stand += (stand > 0 ? 1 : 0) + wort.length;
        for (; stand > breite; stand -= breite) zeilen++;
    }
    return zeilen;
}

/**
 * Richtet ein Blatt mit Klassen nebeneinander zum Drucken ein: Jede Klasse ist ein eigener Druckbereich und
 * kommt damit auf ein eigenes Blatt, so groß, wie die breiteste und die längste es zulassen. Die erste
 * Zeile trägt die Klassennamen, die zweite die Überschriften. Gibt Bereiche und Skalierung zurück.
 */
export function richteDruckEin(ws: XLSX.WorkSheet, { name, rows, spaltenJeKlasse: je = 1 }: Tabellenblatt) {
    const text = (r: number, c: number) => String(rows[r]?.[c] ?? '');
    const breiten = rows[1].map((_, c) => {
        if (c % je === je - 1) return 2;
        const kopf = Math.max(...text(1, c).split(' ').map(w => w.length)) + 1;
        const inhalt = Math.max(...rows.slice(2).map((_, r) => text(r + 2, c).length), 0);
        return Math.min(DRUCK.breitesteSpalte, Math.max(3, kopf, inhalt)) + 1;
    });
    const hoehen = rows.map((_, r) => (r === 0 ? 1.4 : Math.max(...breiten.map((b, c) => zeilenzahl(text(r, c), b)))));
    ws['!cols'] = breiten.map(wch => ({ wch }));
    ws['!rows'] = hoehen.map(h => ({ hpt: 15 * h }));
    ws['!margins'] = { left: DRUCK.rand, right: DRUCK.rand, top: DRUCK.rand, bottom: DRUCK.rand, header: 0.1, footer: 0.1 };

    const linie = { bottom: { style: 'thin', color: { rgb: 'FFD0D0D0' } } };
    const bereiche: string[] = [];
    let breite = 0;
    for (let von = 0; von < breiten.length; von += je) {
        const bis = von + je - 2;
        const letzte = rows.findLastIndex((_, r) => rows[r].slice(von, bis + 1).some(z => z !== undefined && z !== ''));
        // Eine Klasse ohne Kinder braucht kein Blatt.
        if (letzte < 2) continue;
        breite = Math.max(breite, breiten.slice(von, bis + 1).reduce((s, b) => s + 7 * b + 5, 0));
        bereiche.push(`'${name}'!${XLSX.utils.encode_range({ s: { r: 0, c: von }, e: { r: letzte, c: bis } }).replace(/([A-Z]+)(\d+)/g, '$$$1$$$2')}`);
        for (let r = 1; r <= letzte; r++) {
            for (let c = von; c <= bis; c++) {
                const zelle = ws[XLSX.utils.encode_cell({ r, c })];
                if (zelle) zelle.s = { ...zelle.s, alignment: { wrapText: true, vertical: 'top' }, border: linie };
            }
        }
    }
    const hoehe = hoehen.reduce((s, h) => s + 20 * h, 0);
    return { bereiche, prozent: Math.max(10, Math.floor(100 * Math.min(1, DRUCK.breite / breite, DRUCK.hoehe / hoehe))) };
}

/** Baut die Datei. Querformat und Skalierung kennt die Bibliothek nicht, sie werden danach eingesetzt. */
export function baueMappe(sheets: Tabellenblatt[]): Uint8Array<ArrayBuffer> {
    const wb = XLSX.utils.book_new();
    const namen: XLSX.DefinedName[] = [];
    const prozente = new Map<number, number>();
    sheets.forEach((s, i) => {
        const ws = XLSX.utils.aoa_to_sheet(s.rows);
        s.styles?.forEach(({ cell, style }) => {
            if (ws[cell]) ws[cell].s = style;
        });
        if (s.spaltenJeKlasse) {
            const { bereiche, prozent } = richteDruckEin(ws, s);
            if (bereiche.length > 0) namen.push({ Name: '_xlnm.Print_Area', Sheet: i, Ref: bereiche.join(',') });
            prozente.set(i, prozent);
        }
        XLSX.utils.book_append_sheet(wb, ws, s.name);
    });
    wb.Workbook = { Names: namen };

    const datei = XLSX.CFB.read(new Uint8Array(XLSX.write(wb, { bookType: 'xlsx', type: 'array' })), { type: 'array' });
    prozente.forEach((prozent, i) => {
        const blatt = XLSX.CFB.find(datei, `/xl/worksheets/sheet${i + 1}.xml`);
        const xml = new TextDecoder().decode(new Uint8Array(blatt.content));
        // Die Reihenfolge schreibt das Format vor. Steht die Angabe woanders, meldet Excel eine beschädigte Datei.
        blatt.content = new TextEncoder().encode(xml.replace(/<pageMargins[^>]*\/>/, `$&<pageSetup paperSize="9" scale="${prozent}" orientation="landscape"/>`));
        blatt.size = blatt.content.length;
    });
    return new Uint8Array(XLSX.CFB.write(datei, { type: 'array', fileType: 'zip', compression: true }));
}

function ladeHerunter(inhalt: Uint8Array<ArrayBuffer>, filename: string): void {
    const blob = new Blob([inhalt], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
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

/** Erstellt eine .xlsx-Datei mit mehreren Tabellenblättern und startet den Download. */
export function downloadMultiSheetXLSX(sheets: Tabellenblatt[], filename: string): void {
    ladeHerunter(baueMappe(sheets), filename);
}
