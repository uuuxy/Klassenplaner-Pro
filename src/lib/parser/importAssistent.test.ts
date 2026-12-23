import { describe, it, expect } from 'vitest';
import * as XLSX from 'xlsx-js-style';
import { parseCSV, analysiereDatei, erkenneSpalten, parseCSVRows } from './csvParser';
import { xlsxBufferToCSV } from '../utils/excelUtils';

/**
 * Import-Assistent: Spaltenerkennung sichtbar machen und überschreibbar halten.
 *
 * Kopfzeilen und Aufbau folgen echten Schuldateien, Kinder und Schulen sind
 * erfunden. Wichtig ist vor allem die Grundschul-Variante mit Zeilenumbrüchen
 * INNERHALB der Kopfzeilen und zwei gleichnamigen Wunsch-Spalten, die vorher
 * nur schwer zu testen war.
 */

// Kopfzeile mit Umbrüchen in gequoteten Feldern und doppeltem "Freundewunsch".
const GRUNDSCHUL_CSV =
    'GYM;Nachname;Vorname;"sonderpäd. \nFörderung";THA;No Go;Freundewunsch;Freundewunsch;"Bläser-\nklasse";"Sing-\nklasse";Geschlecht;abgebende Schule\n' +
    'x;Adler;Alma;;;Bodo;Cora;;x;;w;Grundschule Musterdorf\n' +
    'x;Biber;Berta;;x;;Dora;;;;w;Musterschule\n' +
    ';Dachs;Dana;;;;Emma;;;;w;Grundschule Beispielhausen\n';

const J7_CSV =
    'Nachname;Vorname;Geschlecht;Alte Klasse;Wunsch 1 (Nachname);Wunsch 1 (Vorname);' +
    'Wunsch 2 (Nachname);Wunsch 2 (Vorname);Darf nicht mit 1 (Nachname);Darf nicht mit 1 (Vorname);' +
    'Schulform (R/H);BKU (x);Spanisch (x)\n' +
    'Müller;Max;m;06F1;Schmidt;Anna;Weber;Ben;Koch;Tim;R;x;\n' +
    'Schmidt;Anna;w;06F2;Müller;Max;;;;;R;;x\n';

describe('Spaltenerkennung', () => {
    it('erkennt die Grundschul-Form vollständig, trotz Umbrüchen in den Kopfzeilen', () => {
        const a = analysiereDatei(GRUNDSCHUL_CSV, ['Bläserklasse', 'Singklasse', 'VM', 'THA']);

        expect(a.headers.length).toBe(12);
        expect(a.zeilen).toBe(3);
        expect(a.zuordnung.nachname).toBe(1);   // Spalte 0 ist GYM
        expect(a.zuordnung.vorname).toBe(2);
        expect(a.zuordnung.fsp).toBe(3);        // "sonderpäd.\nFörderung"
        expect(a.zuordnung.dn1Name).toBe(5);    // "No Go"
        expect(a.zuordnung.w1Name).toBe(6);     // erste "Freundewunsch"-Spalte
        expect(a.zuordnung.w2Name).toBe(7);     // zweite "Freundewunsch"-Spalte
        expect(a.zuordnung.grundschule).toBe(11);
        expect(a.zuordnung.tags).toEqual({ 'Bläserklasse': 8, 'Singklasse': 9, 'THA': 4 });

        // Nichts geraten: im J5-Profil gibt es kein BKU/Spanisch, und alle
        // übrigen Felder haben einen echten Kopfzeilen-Treffer.
        expect(a.zuordnung.geraten).toEqual([]);
    });

    it('erkennt die J7-Form vollständig', () => {
        const a = analysiereDatei(J7_CSV, ['BKU', 'Spanisch']);
        expect(a.zuordnung.geraten).toEqual([]);
        expect(a.zuordnung.w1Name).toBe(4);
        expect(a.zuordnung.w1Vorname).toBe(5);
        expect(a.zuordnung.dn1Name).toBe(8);
        expect(a.zuordnung.schulform).toBe(10);
        expect(a.zuordnung.bku).toBe(11);
    });

    it('meldet geratene Felder bei unbekanntem Aufbau', () => {
        const fremd = 'Familienname;Rufname;m/w;Herkunft\nMüller;Max;m;GS Nord\n';
        const a = analysiereDatei(fremd, []);
        // "Familienname" enthält 'name' -> als Nachname erkannt. "Rufname" ebenfalls,
        // aber der erste Treffer gewinnt -> der Vorname wird nur geraten und gemeldet.
        expect(a.zuordnung.geraten).toContain('vorname');
    });

    it('rät keine Spalte, die es in der Datei gar nicht gibt', () => {
        // Vier Spalten: eine Rückfallposition wie 13 (BKU) wäre sinnlos.
        const schmal = 'Familienname;Rufname;m/w;Herkunft\nMüller;Max;m;GS Nord\n';
        const a = analysiereDatei(schmal, []);
        for (const feld of ['bku', 'spanisch', 'fsp', 'schulform']) {
            expect((a.zuordnung as any)[feld], feld).toBe(-1);
            expect(a.zuordnung.geraten, feld).not.toContain(feld);
        }
    });
});

describe('Korrigierte Zuordnung', () => {
    it('wird beim Import respektiert', () => {
        const fremd = 'Familienname;Rufname;m/w;Herkunft\nMüller;Max;m;GS Nord\nSchmidt;Anna;w;GS Süd\n';
        const a = analysiereDatei(fremd, []);
        // So korrigiert es der Nutzer im Assistenten:
        const korrigiert = { ...a.zuordnung, nachname: 0, vorname: 1, geschlecht: 2, grundschule: 3, geraten: [] };

        const r = parseCSV(fremd, [], korrigiert);
        expect(r.students.length).toBe(2);
        expect(r.students[0]).toMatchObject({ nachname: 'Müller', vorname: 'Max', geschlecht: 'M', grundschule: 'GS Nord' });
        expect(r.students[1]).toMatchObject({ nachname: 'Schmidt', vorname: 'Anna', geschlecht: 'W', grundschule: 'GS Süd' });
    });

    it('ohne Vorgabe bleibt die automatische Erkennung unverändert', () => {
        const ohne = parseCSV(J7_CSV, ['BKU', 'Spanisch']);
        const mit = parseCSV(J7_CSV, ['BKU', 'Spanisch'], erkenneSpalten(analysiereDatei(J7_CSV, ['BKU', 'Spanisch']).headers, ['BKU', 'Spanisch']));
        expect(mit.students.map(s => s.fullname)).toEqual(ohne.students.map(s => s.fullname));
        expect(mit.students.map(s => s.w1)).toEqual(ohne.students.map(s => s.w1));
        expect(mit.students.map(s => s.dn1)).toEqual(ohne.students.map(s => s.dn1));
    });

    it('lässt einen Wunsch weg, wenn der Nutzer die Spalte auf "nicht vorhanden" setzt', () => {
        const a = analysiereDatei(J7_CSV, ['BKU', 'Spanisch']);
        const ohneW2 = { ...a.zuordnung, w2Name: -1, w2Vorname: -1 };
        const r = parseCSV(J7_CSV, ['BKU', 'Spanisch'], ohneW2);
        expect(r.students[0].w1).toBe('Schmidt Anna');
        expect(r.students[0].w2).toBe('');
    });
});

describe('Excel-Import', () => {
    it('liefert aus .xlsx dieselben Schüler wie aus der CSV', () => {
        // Dieselben Daten einmal als Excel-Mappe aufbauen.
        const zeilen = parseCSVRows(J7_CSV, ';');
        const ws = XLSX.utils.aoa_to_sheet(zeilen);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Schüler');
        const puffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;

        const ausCsv = parseCSV(J7_CSV, ['BKU', 'Spanisch']);
        const ausExcel = parseCSV(xlsxBufferToCSV(puffer), ['BKU', 'Spanisch']);

        expect(ausExcel.students.map(s => s.fullname)).toEqual(ausCsv.students.map(s => s.fullname));
        expect(ausExcel.students.map(s => s.w1)).toEqual(ausCsv.students.map(s => s.w1));
        expect(ausExcel.students.map(s => s.schulform)).toEqual(ausCsv.students.map(s => s.schulform));
        expect(ausExcel.students.filter(s => s.bku).length).toBe(ausCsv.students.filter(s => s.bku).length);
    });

    it('erkennt die Spalten in einer Excel-Mappe genauso', () => {
        // Wichtig: RFC-4180 zerlegen - die Kopfzeile enthält Umbrüche in Anführungszeichen.
        const zeilen = parseCSVRows(GRUNDSCHUL_CSV, ';');
        const ws = XLSX.utils.aoa_to_sheet(zeilen);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Schüler');
        const puffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;

        const a = analysiereDatei(xlsxBufferToCSV(puffer), ['Bläserklasse', 'Singklasse', 'VM', 'THA']);
        expect(a.zuordnung.nachname).toBe(1);
        expect(a.zuordnung.w1Name).toBe(6);
        expect(a.zuordnung.grundschule).toBe(11);
    });
});

describe('Vertauschte Spalten', () => {
    // Frage aus der Praxis: Was passiert, wenn jemand die Spaltenreihenfolge ändert?
    it('folgt den Überschriften, wenn Spalten samt Kopfzeile vertauscht werden', () => {
        // Dieselben Daten, aber Reihenfolge komplett umgestellt.
        const vertauscht =
            'Spanisch (x);Vorname;Schulform (R/H);Nachname;BKU (x);Geschlecht;Alte Klasse;' +
            'Wunsch 1 (Nachname);Wunsch 1 (Vorname)\n' +
            ';Max;R;Müller;x;m;06F1;Schmidt;Anna\n' +
            'x;Anna;R;Schmidt;;w;06F2;Müller;Max\n';

        const a = analysiereDatei(vertauscht, ['BKU', 'Spanisch']);
        // Die Erkennung folgt den Überschriften, nicht der Position.
        expect(a.zuordnung.nachname).toBe(3);
        expect(a.zuordnung.vorname).toBe(1);
        expect(a.zuordnung.spanisch).toBe(0);
        expect(a.zuordnung.bku).toBe(4);
        expect(a.zuordnung.geraten).toEqual([]);

        const r = parseCSV(vertauscht, ['BKU', 'Spanisch']);
        expect(r.students[0]).toMatchObject({ nachname: 'Müller', vorname: 'Max', bku: true, spanisch: false });
        expect(r.students[1]).toMatchObject({ nachname: 'Schmidt', vorname: 'Anna', bku: false, spanisch: true });
        expect(r.students[0].w1).toBe('Schmidt Anna');
    });

    it('liefert bei fehlenden Überschriften geratene Felder statt stiller Fehldeutung', () => {
        // Gleiche Daten, aber nichtssagende Überschriften: hier KANN die Erkennung
        // nicht greifen. Entscheidend ist, dass sie das meldet.
        const ohneKopf = 'A;B;C;D\nMüller;Max;m;06F1\nSchmidt;Anna;w;06F2\n';
        const a = analysiereDatei(ohneKopf, ['BKU', 'Spanisch']);
        expect(a.zuordnung.geraten.length).toBeGreaterThan(0);
        expect(a.zuordnung.geraten).toContain('nachname');
        expect(a.zuordnung.geraten).toContain('vorname');

        // Und mit der Korrektur aus dem Assistenten stimmt es wieder.
        const korrigiert = { ...a.zuordnung, nachname: 0, vorname: 1, geschlecht: 2, alteKlasse: 3, geraten: [] };
        const r = parseCSV(ohneKopf, ['BKU', 'Spanisch'], korrigiert);
        expect(r.students[0]).toMatchObject({ nachname: 'Müller', vorname: 'Max', geschlecht: 'M', alteKlasse: '06F1' });
    });
});
