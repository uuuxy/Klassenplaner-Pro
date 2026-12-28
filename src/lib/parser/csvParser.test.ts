import { describe, it, expect, vi } from 'vitest';
import { parseCSV, decodeCSVBuffer, erkenneSpalten } from './csvParser';

describe('csvParser.ts tests', () => {

    it('parses standard J5 CSV with GYM and profile tags correctly', () => {
        const csvText = 
            "Nachname;Vorname;Geschlecht;Alte Klasse;Gym;Bläserklasse;Singklasse;sonderpäd. Förderung;Grundschule\n" +
            "Aumann;Anna;W;4a;x;;x;;Musterdorf\n" +
            "Bäcker;Bob;M;4b;;x;;x;Neu-Musterstadt\n" +
            "Cramer;Charlie;M;4c;x;x;;;Beispielhausen\n";

        const tags = ['Bläserklasse', 'Singklasse'];
        const result = parseCSV(csvText, tags);

        expect(result.error).toBeNull();
        expect(result.students.length).toBe(3);

        // Anna: GYM is 'x' -> schulform 'R' (Gymnasium), Singklasse true, Bläserklasse false, FSP false, GS Musterdorf
        const anna = result.students.find(s => s.nachname === 'Aumann')!;
        expect(anna.schulform).toBe('R');
        expect(anna.customTags?.['Singklasse']).toBe(true);
        expect(anna.customTags?.['Bläserklasse']).toBe(false);
        expect(anna.hasFSP).toBe(false);
        expect(anna.grundschule).toBe('Musterdorf');

        // Bob: GYM is empty -> schulform 'H' (Förderklasse), Bläserklasse true, Singklasse false, FSP true (sonderpäd. Förderung), GS Neu-Musterstadt
        const bob = result.students.find(s => s.nachname === 'Bäcker')!;
        expect(bob.schulform).toBe('H');
        expect(bob.customTags?.['Bläserklasse']).toBe(true);
        expect(bob.customTags?.['Singklasse']).toBe(false);
        expect(bob.hasFSP).toBe(true);
        expect(bob.grundschule).toBe('Neu-Musterstadt');

        // Charlie: GYM is 'x' -> schulform 'R' (Gymnasium), Bläserklasse true, Singklasse false, GS Beispielhausen
        const charlie = result.students.find(s => s.nachname === 'Cramer')!;
        expect(charlie.schulform).toBe('R');
        expect(charlie.customTags?.['Bläserklasse']).toBe(true);
        expect(charlie.customTags?.['Singklasse']).toBe(false);
        expect(charlie.grundschule).toBe('Beispielhausen');
    });

    it('parses J5 CSV with alias headers like Teilhabeassistent and Vorbeugende Maßnahme correctly', () => {
        const csvText = 
            "Nachname;Vorname;Geschlecht;Alte Klasse;Gym;Teilhabeassistent;Vorbeugende Maßnahme\n" +
            "Aumann;Anna;W;4a;x;x;\n" +
            "Bäcker;Bob;M;4b;;;x\n";

        const tags = ['Bläserklasse', 'Singklasse', 'VM', 'THA'];
        const result = parseCSV(csvText, tags);

        expect(result.error).toBeNull();
        expect(result.students.length).toBe(2);

        const anna = result.students.find(s => s.nachname === 'Aumann')!;
        expect(anna.customTags?.['THA']).toBe(true);
        expect(anna.customTags?.['VM']).toBe(false);

        const bob = result.students.find(s => s.nachname === 'Bäcker')!;
        expect(bob.customTags?.['THA']).toBe(false);
        expect(bob.customTags?.['VM']).toBe(true);
    });

    it('handles commas as separators', () => {
        const csvText = 
            "Nachname,Vorname,Geschlecht,Alte Klasse,Gym,Bläserklasse,Singklasse\n" +
            "Aumann,Anna,W,4a,x,,x\n";

        const result = parseCSV(csvText, ['Bläserklasse', 'Singklasse']);
        expect(result.error).toBeNull();
        expect(result.students.length).toBe(1);
        expect(result.students[0].nachname).toBe('Aumann');
    });

    it('warns about profile mismatch (J7 CSV under J5 active)', () => {
        const csvText = 
            "Nachname;Vorname;Geschlecht;Alte Klasse;Schulform;BKU;Spanisch\n" +
            "Aumann;Anna;W;6a;R;x;x\n";

        const result = parseCSV(csvText, ['Bläserklasse', 'Singklasse']);
        expect(result.warnings.length).toBe(1);
        expect(result.warnings[0]).toContain("Du befindest dich aktuell im Profil 'Jahrgang 5'");
    });

    it('warns about profile mismatch (J5 CSV under J7 active)', () => {
        const csvText = 
            "Nachname;Vorname;Geschlecht;Alte Klasse;Gym;Bläserklasse;Singklasse\n" +
            "Aumann;Anna;W;4a;x;;x\n";

        const result = parseCSV(csvText, ['BKU', 'Spanisch']); // J7 tags
        expect(result.warnings.length).toBe(1);
        expect(result.warnings[0]).toContain("Du befindest dich aktuell im Profil 'Jahrgang 7'");
    });

    it('D2 does not leak into abgebende Schule when only one No-Go column exists', () => {
        // Reproduces the "m Grundschule Mitte" bug:
        // CSV has only ONE separation column ("No Go") + Geschlecht + abgebende Schule.
        // Previously idxD2Name fell back to col 10 (Geschlecht) and idxD2Vorname to col 11 (Schule).
        const csvText =
            "GYM;Nachname;Vorname;Geschlecht;No Go;Freundewunsch;Freundewunsch;Abgebende Schule\n" +
            "x;Bauer;Felix;M;Lehmann Peter;Müller Max;Schmidt Anna;Grundschule Mitte\n" +
            "x;Meier;Eva;W;x;Schmidt Anna;;Grundschule Nord\n";

        const result = parseCSV(csvText, ['Bläserklasse', 'Singklasse']);
        expect(result.error).toBeNull();

        const felix = result.students.find(s => s.nachname === 'Bauer')!;
        expect(felix.dn1).toBe('Lehmann Peter');
        expect(felix.dn2).toBe('');            // must NOT be "M Grundschule Mitte"
        expect(felix.grundschule).toBe('Grundschule Mitte');
        expect(felix.w1).toBe('Müller Max');
        expect(felix.w2).toBe('Schmidt Anna');

        const eva = result.students.find(s => s.nachname === 'Meier')!;
        expect(eva.dn1).toBe('');              // placeholder "x" must be stripped
        expect(eva.dn2).toBe('');
        expect(eva.grundschule).toBe('Grundschule Nord');
    });

    it('cleanSep strips placeholder values from wish and separation fields', () => {
        const csvText =
            "Nachname;Vorname;Geschlecht;Alte Klasse;Trennung 1;Trennung 2;Wunsch 1;Wunsch 2\n" +
            "Aumann;Anna;W;4a;x;-;Müller Max;.\n";

        const result = parseCSV(csvText, ['BKU', 'Spanisch']);
        expect(result.error).toBeNull();

        const anna = result.students[0];
        expect(anna.dn1).toBe('');   // "x" → stripped
        expect(anna.dn2).toBe('');   // "-" → stripped
        expect(anna.w1).toBe('Müller Max');
        expect(anna.w2).toBe('');    // "." → stripped (length < 3)
    });

    describe('decodeCSVBuffer tests', () => {
        it('decodes UTF-8 correctly', () => {
            const text = 'Nachname;Vorname\nMüller;Max';
            const buffer = new TextEncoder().encode(text).buffer;
            expect(decodeCSVBuffer(buffer)).toBe(text);
        });

        // Die Bytes von ć, č, đ, ğ und ı fangen an wie ein Ä in Windows-1252. Bei einer kurzen Liste ohne Umlaute gab das
        // den Ausschlag, und aus Kovač wurde KovaÄ.
        it.each(['Kovač', 'Petrović', 'Đukić', 'Doğan', 'Yıldız', 'Kowalczyk-Łęcka', 'Şahin', 'Müller-Horváth'])('liest %s richtig, auch ohne Umlaut in der Liste', (name) => {
            const text = `Nachname;Vorname\n${name};Mia`;
            expect(decodeCSVBuffer(new TextEncoder().encode(text).buffer)).toBe(text);
            expect(decodeCSVBuffer(new TextEncoder().encode('\uFEFF' + text).buffer)).toBe(text);
        });

        it('decodes UTF-16LE with BOM correctly', () => {
            const text = 'Nachname;Vorname\nMüller;Max';
            // Construct UTF-16LE with BOM (0xFF, 0xFE)
            const bom = new Uint8Array([0xFF, 0xFE]);
            const strBytes = new Uint8Array(text.length * 2);
            for (let i = 0; i < text.length; i++) {
                strBytes[i * 2] = text.charCodeAt(i) & 0xFF;
                strBytes[i * 2 + 1] = (text.charCodeAt(i) >> 8) & 0xFF;
            }
            const fullBytes = new Uint8Array(bom.length + strBytes.length);
            fullBytes.set(bom);
            fullBytes.set(strBytes, bom.length);

            expect(decodeCSVBuffer(fullBytes.buffer)).toBe(text);
        });

        it('decodes UTF-16BE with BOM correctly', () => {
            const text = 'Nachname;Vorname\nMüller;Max';
            // Construct UTF-16BE with BOM (0xFE, 0xFF)
            const bom = new Uint8Array([0xFE, 0xFF]);
            const strBytes = new Uint8Array(text.length * 2);
            for (let i = 0; i < text.length; i++) {
                strBytes[i * 2] = (text.charCodeAt(i) >> 8) & 0xFF;
                strBytes[i * 2 + 1] = text.charCodeAt(i) & 0xFF;
            }
            const fullBytes = new Uint8Array(bom.length + strBytes.length);
            fullBytes.set(bom);
            fullBytes.set(strBytes, bom.length);

            expect(decodeCSVBuffer(fullBytes.buffer)).toBe(text);
        });

        it('decodes Windows-1252 (simulated) by choosing best score', () => {
            // "Müller" in windows-1252: M (0x4D) ü (0xFC) l (0x6C) l (0x6C) e (0x65) r (0x72)
            const bytes = new Uint8Array([0x4D, 0xFC, 0x6C, 0x6C, 0x65, 0x72, 0x3B, 0x4D, 0x61, 0x78]); // Müller;Max
            const text = decodeCSVBuffer(bytes.buffer);
            expect(text).toBe('Müller;Max');
        });

        // Übernommen aus PR #127: schlägt jede Dekodierung fehl, muss die Funktion
        // einen leeren String liefern statt die Ausnahme nach oben durchzureichen –
        // sonst bricht der komplette Import statt eine Fehlermeldung zu zeigen.
        it('verträgt einen durchgehend fehlschlagenden TextDecoder', () => {
            const decoderSpy = vi.spyOn(globalThis, 'TextDecoder').mockImplementation((() => ({
                decode: () => { throw new Error('Dekodierfehler'); },
                encoding: 'utf-8',
                fatal: false,
                ignoreBOM: false
            })) as unknown as typeof TextDecoder);

            // Mit UTF-16LE-BOM ...
            expect(decodeCSVBuffer(new Uint8Array([0xFF, 0xFE, 0x4D, 0x00]).buffer)).toBe('');
            // ... und mit UTF-16BE-BOM.
            expect(decodeCSVBuffer(new Uint8Array([0xFE, 0xFF, 0x00, 0x4D]).buffer)).toBe('');

            decoderSpy.mockRestore();
        });
    });

    describe('parseCSV edge cases tests', () => {
        it('handles duplicate names and generates warning', () => {
            const csvText =
                "Nachname;Vorname;Geschlecht\n" +
                "Müller;Max;M\n" +
                "Müller;Max;M\n" + // duplicate!
                "Schmidt;Anna;W\n";

            const result = parseCSV(csvText);
            expect(result.students.length).toBe(3);
            expect(result.warnings.length).toBeGreaterThan(0);
            expect(result.warnings[0]).toContain('Namenskollisionen gefunden');
            expect(result.warnings[0]).toContain('Müller Max');
        });

        it('ignores empty lines and trailing carriage returns', () => {
            const csvText =
                "Nachname;Vorname;Geschlecht\r\n" +
                "\n" +
                "  \n" +
                "Müller;Max;M\r\n" +
                "\r\n";

            const result = parseCSV(csvText);
            expect(result.students.length).toBe(1);
            expect(result.students[0].nachname).toBe('Müller');
        });

        it('removes trailing "Neue Klasse" headers and columns', () => {
            const csvText =
                "Nachname;Vorname;Geschlecht;Neue Klasse;Neue Klasse\n" +
                "Müller;Max;M;5a;5b\n";

            const result = parseCSV(csvText);
            // Should ignore the Neue Klasse columns (they are removed during header parsing)
            expect(result.csvHeaders).not.toContain('Neue Klasse');
            expect(result.students.length).toBe(1);
            // Even though the columns are there, they shouldn't mess up parsing of preceding columns
            expect(result.students[0].nachname).toBe('Müller');
        });

        it('resolves Schulform correctly based on dedicated column values', () => {
            const csvText =
                "Nachname;Vorname;Geschlecht;Schulform\n" +
                "A;A;M;HAUPTSCHULE\n" +
                "B;B;M;FÖRDERSCHULE\n" +
                "C;C;M;REAL\n" +
                "D;D;M;GYMNASIUM\n" +
                "E;E;M;G\n" +
                "F;F;M;H\n" +
                "G;G;M;schwebend\n";

            const result = parseCSV(csvText);
            expect(result.students.length).toBe(7);
            expect(result.students[0].schulform).toBe('H'); // HAUPTSCHULE
            expect(result.students[1].schulform).toBe('H'); // FÖRDERSCHULE
            expect(result.students[2].schulform).toBe('R'); // REAL
            expect(result.students[3].schulform).toBe('R'); // GYMNASIUM
            expect(result.students[4].schulform).toBe('R'); // G
            expect(result.students[5].schulform).toBe('H'); // H
            expect(result.students[6].schulform).toBe('schwebend'); // Fallback to provided value or R if falsy (UNBEKANNT is truthy, so it keeps it)
        });

        it('resolves Schulform correctly with GYM/FÖ header and Fö / GYM values', () => {
            const csvText =
                "GYM/FÖ;Nachname;Vorname;Geschlecht\n" +
                "Fö;Müller;Emma;W\n" +
                "GYM;Schmidt;Leon;M\n" +
                "Förderstufe;Fischer;Finn;M\n";

            const result = parseCSV(csvText);
            expect(result.error).toBeNull();
            expect(result.students.length).toBe(3);

            const emma = result.students.find(s => s.nachname === 'Müller')!;
            expect(emma.schulform).toBe('H'); // Fö -> H (Förderstufe)

            const leon = result.students.find(s => s.nachname === 'Schmidt')!;
            expect(leon.schulform).toBe('R'); // GYM -> R (Gymnasium)

            const finn = result.students.find(s => s.nachname === 'Fischer')!;
            expect(finn.schulform).toBe('H'); // Förderstufe -> H
        });

        it('returns error when no valid student rows are parsed', () => {
            const csvText = "Nachname;Vorname;Geschlecht\n";
            const result = parseCSV(csvText);
            expect(result.students.length).toBe(0);
            expect(result.error).toContain('Es konnten keine Schülerdaten eingelesen werden');
        });

        it('liest eine Datei mit nur einer Namensspalte als reine Namensliste', () => {
            // Verhalten bewusst geändert: Früher zeigte der Vorname-Rückfallwert auf
            // Spalte 1, die es hier gar nicht gibt - die Zeilenlängen-Sperre verwarf
            // dann ALLE Zeilen und die Datei galt als unlesbar. Jetzt wird für nicht
            // existierende Spalten gar nicht mehr geraten (vorname = -1), sodass eine
            // schlichte Namensliste normal eingelesen wird. Der Import-Assistent zeigt
            // die Zuordnung vorher an, es passiert also nichts unbemerkt.
            const csvText = "Klassenliste\nWert1\nWert2\n";
            const result = parseCSV(csvText);
            expect(result.error).toBeNull();
            expect(result.students.length).toBe(2);
            expect(result.students[0].nachname).toBe('Wert1');
            expect(result.students[0].vorname).toBe('');
            expect(result.students[0].fullname).toBe('Wert1');
        });

        it('meldet eine Datei ohne verwertbare Zeilen weiterhin als Fehler', () => {
            const result = parseCSV("NurEineSpalte\n");
            expect(result.students.length).toBe(0);
            expect(result.error).toContain('Es konnten keine Schülerdaten eingelesen werden');
        });

        it('supports 2-character names and splits name columns with commas correctly', () => {
            const csvText =
                "Nachname;Vorname;Geschlecht;Wunsch 1;Wunsch 2\n" +
                "Müller, Max;;M;Li An;Wu\n" + 
                "Li;An;W;;Müller Max\n";

            const result = parseCSV(csvText);
            expect(result.error).toBeNull();
            expect(result.students.length).toBe(2);

            const max = result.students.find(s => s.vorname === 'Max')!;
            expect(max.nachname).toBe('Müller');
            expect(max.vorname).toBe('Max');
            expect(max.rawW1).toBe('Li An');
            expect(max.rawW2).toBe('Wu'); 

            const an = result.students.find(s => s.nachname === 'Li')!;
            expect(an.nachname).toBe('Li'); 
            expect(an.vorname).toBe('An');
        });

        it('splits CSV lines respecting quotes (RFC 4180) to handle newlines inside fields', () => {
            const csvText =
                "Nachname;Vorname;Geschlecht;Bemerkung\n" +
                "Müller;Max;M;\"Hat ein \n" +
                "großes Interesse an Musik\"\n" +
                "Schmidt;Anna;W;Keine\n";

            const result = parseCSV(csvText);
            expect(result.error).toBeNull();
            expect(result.students.length).toBe(2);
            expect(result.students[0].nachname).toBe('Müller');
            expect(result.students[1].nachname).toBe('Schmidt');
        });

        it('detects tag columns that contain the tag name as text (e.g. "Bläserklasse" instead of "x")', () => {
            const csvText =
                `Zweig;Nachname;Vorname;Geschlecht;Bläserklasse;Singklasse;Eignung\n` +
                `GYM;Adler;Arno;m;Bläserklasse;;GYM\n` +
                `GYM;Biber;Berta;w;;Singklasse;GYM\n` +
                `GYM;Cramer;Cleo;w;x;;GYM\n` +
                `GYM;Daum;Dana;w;;;GYM\n`;
            const result = parseCSV(csvText, ['Bläserklasse', 'Singklasse', 'VM', 'THA']);
            expect(result.error).toBeNull();
            const byName = (n: string) => result.students.find(s => s.nachname === n)!;
            expect(byName('Adler').customTags?.['Bläserklasse']).toBe(true);
            expect(byName('Adler').customTags?.['Singklasse']).toBe(false);
            expect(byName('Biber').customTags?.['Singklasse']).toBe(true);
            expect(byName('Cramer').customTags?.['Bläserklasse']).toBe(true); // klassisches "x"
            expect(byName('Daum').customTags?.['Bläserklasse']).toBe(false);
            expect(byName('Daum').customTags?.['Singklasse']).toBe(false);
        });

        it('does not let semicolons or stray quotes in Bemerkung shift the columns', () => {
            const csvText =
                `Zweig;Nachname;Vorname;Bemerkung;Klassenwunsch 1 Vorname;Klassenwunsch 1 Nachname;Darf nicht mit Vorname;Darf nicht mit Nachname;Geschlecht;Eignung\n` +
                `GYM;Ok;Otto;kurz;Anna;Berg;;;m;GYM\n` +
                // Bemerkung mit Semikolons UND maskiertem Stray-Quote
                `F;Fuchs;Fritz;"erstens; zweitens; dann Abk. "" drittens";Hanno;Hirsch;Ingo;Igel;m;LER\n` +
                `GYM;Last;Lena;normal;Mia;Klein;;;w;GYM\n`;
            const result = parseCSV(csvText, ['Bläserklasse', 'Singklasse']);
            expect(result.error).toBeNull();
            expect(result.students.length).toBe(3);
            const fuchs = result.students.find(s => s.nachname === 'Fuchs')!;
            // Zweig korrekt → Förderstufe, Wunsch ist echter Name (nicht Bemerkungstext)
            expect(fuchs.schulform).toBe('H');
            expect(fuchs.w1).toBe('Hirsch Hanno');
            expect(fuchs.dn1).toBe('Igel Ingo');
            expect(fuchs.rawData['Bemerkung']).toContain('erstens; zweitens');
            // Die nachfolgende Zeile darf nicht verschoben sein
            const last = result.students.find(s => s.nachname === 'Last')!;
            expect(last.schulform).toBe('R');
            expect(last.w1).toBe('Klein Mia');
        });

        it('uses the Zweig column (GYM/F) as authoritative over Eignung, no schwebend', () => {
            const csvText =
                `Zweig;Nachname;Vorname;Geschlecht;Eignung\n` +
                `GYM;A;Anna;w;GYM\n` +     // Zweig + Eignung GYM -> Gymnasium (R)
                `F;B;Bea;w;\n` +           // Zweig F, Eignung leer -> Förderstufe (H)
                `GYM;C;Cleo;m;\n` +        // Zweig GYM, Eignung leer -> Gymnasium (R)
                `F;D;Doro;w;ESE\n` +       // Zweig F, Eignung nicht zuordenbar -> Förderstufe (H)
                `F;E;Ella;w;GYM\n` +       // Zweig F trotz Eignung GYM -> Förderstufe (H), sie saß im Gymnasium
                `Förderstufe;F;Finn;m;Gymnasium\n` +
                `;G;Gina;w;GYM\n`;         // Zweig leer -> die Eignung entscheidet
            const result = parseCSV(csvText, ['Bläserklasse', 'Singklasse']);
            expect(result.error).toBeNull();
            const byName = (n: string) => result.students.find(s => s.nachname === n)!;
            expect(byName('A').schulform).toBe('R');
            expect(byName('B').schulform).toBe('H');
            expect(byName('C').schulform).toBe('R');
            expect(byName('D').schulform).toBe('H');
            expect(byName('E').schulform).toBe('H');
            expect(byName('F').schulform).toBe('H');
            expect(byName('G').schulform).toBe('R');
            expect(result.students.some(s => s.schulform === 'schwebend')).toBe(false);
        });

        it('captures the third Klassenwunsch into w3', () => {
            const csvText =
                `Zweig;Nachname;Vorname;Klassenwunsch 1 Vorname;Klassenwunsch 1 Nachname;Klassenwunsch 2 Vorname;Klassenwunsch 2 Nachname;Klassenwunsch 3 Vorname;Klassenwunsch 3 Nachname;Geschlecht;Eignung\n` +
                `GYM;Biber;Berta;Ada;Dachs;Emma;Eule;Frida;Falke;w;GYM\n`;
            const result = parseCSV(csvText, ['Bläserklasse', 'Singklasse']);
            expect(result.error).toBeNull();
            const biber = result.students[0];
            expect(biber.w1).toBe('Dachs Ada');
            expect(biber.w2).toBe('Eule Emma');
            expect(biber.w3).toBe('Falke Frida');
        });

        it('maps the abgebende Schule header to the grundschule field', () => {
            const csvText =
                `Nachname;Vorname;Geschlecht;abgebende Schule\n` +
                `Müller;Max;M;Grundschule Musterdorf\n`;
            const result = parseCSV(csvText);
            expect(result.error).toBeNull();
            expect(result.students.length).toBe(1);
            expect(result.students[0].grundschule).toBe('Grundschule Musterdorf');
        });

        it('never imports personal address/contact columns (Datenschutz)', () => {
            const addressHeaders = ['Ort', 'Wohnort', 'Stadt', 'PLZ', 'Straße', 'Adresse', 'Telefon', 'E-Mail',
                // docs/datenschutz.md sagt es auch für diese zu, sie standen aber im Plan.
                'PLZ Ort', 'PLZ/Ort', 'Ortsteil', 'Str', 'Haus Nr.', 'Tel', 'Tel 1', 'Telnr', 'Mail', 'Mail Mutter', 'Fax', 'Notfallnummer',
                'E-\nMail', 'Tele-\nfon', 'Wohn-\nort'];
            for (const header of addressHeaders) {
                const csvText =
                    `Nachname;Vorname;Geschlecht;"${header}"\n` +
                    `Müller;Max;M;Musterdorf\n`;
                const result = parseCSV(csvText);
                expect(result.error).toBeNull();
                expect(result.students.length).toBe(1);
                expect(JSON.stringify(result.students[0]), header).not.toContain('Musterdorf');
            }
        });

        it('keeps the school location column AbgebSchulOrt (not a personal address)', () => {
            for (const header of ['AbgebSchulOrt', 'Ort der Schule', 'Geburtsort', 'Geb.-Ort', 'Notfallmedikament', 'Sorte', 'Titel']) {
                const csvText =
                    `Nachname;Vorname;Geschlecht;${header}\n` +
                    `Müller;Max;M;Musterdorf\n`;
                const result = parseCSV(csvText);
                expect(result.error).toBeNull();
                expect(result.students[0].rawData[header], header).toBe('Musterdorf');
            }
        });
    });
});

describe('Wünsche und Trennungen an der Überschrift erkennen', () => {
    // Je Zeile die Überschriften nach „Klasse“ und was bei „Birke Tom“ und „Linde Lea“ darin als w1, w2, dn1, dn2 herauskommt.
    it.each([
        ['Freund 1;Freund 2', ['Birke Tom', 'Linde Lea', '', '']],
        ['Beste Freundin;Weitere Freunde', ['Birke Tom', 'Linde Lea', '', '']],
        // Beide enden auf „d1“ und galten deshalb als Trennung, das genaue Gegenteil.
        ['Freund1;Freund2', ['Birke Tom', 'Linde Lea', '', '']],
        ['Wunschkind1;Wunschkind2', ['Birke Tom', 'Linde Lea', '', '']],
        ['D1;D2', ['', '', 'Birke Tom', 'Linde Lea']],
        ['Name D1;NameD2', ['', '', 'Birke Tom', 'Linde Lea']],
        ['Freund;Getrennt von', ['Birke Tom', '', 'Linde Lea', '']],
        ['Von Freunden trennen;Wunsch', ['Linde Lea', '', 'Birke Tom', '']],
        ['Wunsch;Freundlichkeit', ['Birke Tom', '', '', '']]
    ])('%s', (kopf, erwartet) => {
        const ueberschriften = `Nachname;Vorname;Geschlecht;Klasse;${kopf}`;
        const { students: [s] } = parseCSV(`${ueberschriften}\nAhorn;Mia;w;6a;Birke Tom;Linde Lea`, ['BKU', 'Spanisch']);
        expect([s.w1, s.w2, s.dn1, s.dn2]).toEqual(erwartet);
        expect(erkenneSpalten(ueberschriften.split(';'), ['BKU', 'Spanisch']).geraten).toEqual([]);
    });

    it('setzt einen Freund aus zwei Spalten zusammen', () => {
        const { students: [s] } = parseCSV(
            'Freund 1 Nachname;Freund 1 Vorname;Nachname;Vorname;Geschlecht;Klasse\nBirke;Tom;Ahorn;Mia;w;6a', ['BKU', 'Spanisch']);
        expect([s.fullname, s.w1, s.w2]).toEqual(['Ahorn Mia', 'Birke Tom', '']);
    });
});

describe('Geschlecht-Erkennung', () => {
    it('rät keine Spalte, die eine Anschrift oder schon etwas anderes ist', () => {
        const lies = (kopf: string, zeile: string) => {
            const { spalten, students: [s] } = parseCSV(`${kopf}\n${zeile}`, ['BKU', 'Spanisch']);
            return { spalten, s, geraten: erkenneSpalten(kopf.split(';'), ['BKU', 'Spanisch']).geraten };
        };
        // Straße und Postleitzahl standen einmal als erster Wunsch im Plan. Anschriften kommen nie herein.
        const mitAnschrift = lies('Nachname;Vorname;Geschlecht;Klasse;Straße;PLZ;Ort;Telefon', 'Ahorn;Mia;w;6a;Musterweg 5;12345;Musterstadt;0123');
        expect(JSON.stringify(mitAnschrift.s)).not.toMatch(/Muster|123/);
        expect(mitAnschrift.geraten).toEqual([]);

        const ohneKlasse = lies('Nachname;Vorname;Geschlecht;Wunsch 1', 'Ahorn;Mia;w;Birke Tom');
        expect([ohneKlasse.s.alteKlasse, ohneKlasse.s.w1, ohneKlasse.geraten]).toEqual(['', 'Birke Tom', []]);

        // Ein Wunsch in zwei Spalten ist eine Angabe: Bleibt eine übrig, ist sie auch keiner.
        expect(lies('Nachname;Vorname;Geschlecht;Klasse;Straße;Konfession', 'Ahorn;Mia;w;6a;Musterweg 5;ev').s.w1).toBe('');
        // Ohne eine solche Spalte bleibt es beim Raten, das Fenster beim Einlesen fragt danach.
        expect(lies('Nachname;Vorname;Geschlecht;Klasse;Wahl;Rufname', 'Ahorn;Mia;w;6a;Birke;Tom')).toMatchObject({ s: { w1: 'Birke Tom' }, geraten: ['w1Name', 'w1Vorname'] });
    });

    it.each([
        ['Name;Klasse;Geschlecht', '"Ahorn, Mia";6a;w'],
        ['Name;Klasse;Geschlecht', 'Ahorn Mia;6a;w'],
        ['Klasse;Nachname, Vorname;Geschlecht', '6a;"Ahorn, Mia";w'],
        ['Kind;Klasse;Geschlecht', '"Ahorn, Mia";6a;w'],
        ['Nachname, Vorname;Klasse;Geschlecht', '"Ahorn, Mia";6a;w']
    ])('liest beide Namen aus einer Spalte: %s', (kopf, zeile) => {
        const { students: [s] } = parseCSV(`${kopf}\n${zeile}`, ['BKU', 'Spanisch']);
        expect([s.nachname, s.vorname, s.fullname, s.alteKlasse, s.geschlecht]).toEqual(['Ahorn', 'Mia', 'Ahorn Mia', '6a', 'W']);
    });

    it('markiert geratenes Geschlecht, wenn keine Spalte vorhanden ist', () => {
        // Keine Geschlechts-Spalte -> Ableitung aus der Endung des Vornamens.
        const csv = 'Nachname;Vorname\nMüller;Andrea\nSchmidt;Ben\n';
        const r = parseCSV(csv);
        expect(r.students.length).toBe(2);
        for (const s of r.students) {
            expect(s.geschlechtGeraten, s.fullname).toBe(true);
        }
        // Die Ableitung selbst ist unverändert: Endung a/e/i/y -> W, sonst M.
        expect(r.students.find(s => s.vorname === 'Andrea')!.geschlecht).toBe('W');
        expect(r.students.find(s => s.vorname === 'Ben')!.geschlecht).toBe('M');
    });

    it('markiert NICHT, wenn die Spalte einen verwertbaren Wert liefert', () => {
        const csv = 'Nachname;Vorname;Geschlecht\nMüller;Andrea;m\nSchmidt;Ben;w\n';
        const r = parseCSV(csv);
        const andrea = r.students.find(s => s.vorname === 'Andrea')!;
        const ben = r.students.find(s => s.vorname === 'Ben')!;
        // Die Spalte gewinnt gegen die Namensendung - und wird nicht als geraten markiert.
        expect(andrea.geschlecht).toBe('M');
        expect(andrea.geschlechtGeraten).toBe(false);
        expect(ben.geschlecht).toBe('W');
        expect(ben.geschlechtGeraten).toBe(false);
    });
});

describe('Trennzeichen', () => {
    it('hält Kommas in den Überschriften nicht für das Trennzeichen', () => {
        const mitKomma = 'Name, Vorname;Wunsch 1 (Name, Vorname);Wunsch 2 (Name, Vorname)';
        expect(parseCSV(`${mitKomma}\nAhorn, Mia;Birke, Tom;\nBirke, Tom;;`, [], {
            ...erkenneSpalten(mitKomma.split(';')), vorname: 0
        }).students.map(s => [s.nachname, s.vorname, s.rawW1])).toEqual([['Ahorn', 'Mia', 'Tom Birke'], ['Birke', 'Tom', '']]);
        expect(parseCSV('Nachname,Vorname,"Bemerkung; frei"\nAhorn,Mia,"a;b"').students[0].rawData).toEqual({
            Nachname: 'Ahorn', Vorname: 'Mia', 'Bemerkung; frei': 'a;b'
        });
    });
});
