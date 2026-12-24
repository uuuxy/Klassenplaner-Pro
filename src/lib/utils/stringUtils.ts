export function sanitizeCSVField(field: string | null | undefined, separator: string = ';'): string {
    if (field === null || field === undefined) return '';
    let sanitized = String(field);

    // Prevent CSV Injection (Formula Injection)
    // Characters: =, +, -, @, \t, \r, \n, and their full-width variants
    const formulaRegex = /^[=+\-@\t\r\n\uFF1D\uFF0B\uFF0D\uFF20]/;
    let forceQuotes = false;

    if (formulaRegex.test(sanitized)) {
        // OWASP recommended Excel-resistant mitigation: prefix with tab character
        // and ensure it's wrapped in quotes
        sanitized = "\t" + sanitized;
        forceQuotes = true;
    }

    // Escape quotes and wrap in quotes if necessary or forced
    if (forceQuotes || sanitized.includes('"') || sanitized.includes(separator) || sanitized.includes(',') || sanitized.includes('\n')) {
        sanitized = '"' + sanitized.replace(/"/g, '""') + '"';
    }

    return sanitized;
}

export function cleanName(name: string, allowCommaSwap = true): string {
    if (!name) return "";
    // Clean up excessive commas and normalize spaces
    // Note: The '\t' added by the Excel-resistant CSV Injection mitigation is automatically removed by trim()
    let cleaned = name.trim().normalize('NFC').replace(/\s+/g, ' ');

    // Remove leading single quote added by old CSV export sanitization (for backwards compatibility)
    if (cleaned.length > 1 && cleaned.startsWith("'") && /^[=+\-@]/.test(cleaned.charAt(1))) {
        cleaned = cleaned.substring(1);
    }

    // If it's "Lastname, Firstname", convert it to "Firstname Lastname" to avoid match errors
    if (allowCommaSwap && cleaned.includes(',')) {
        const parts = cleaned.split(',');
        if (parts.length >= 2) {
            // H4-Fix: Bei >2 Komma-Teilen (z.B. "Van der Berg, Anna, Maria") wird das erste Komma
            // als Nachname/Vorname-Trenner behandelt, die restlichen Teile als zusammengesetzter Vorname.
            const nachname = parts[0].trim();
            const vorname = parts.slice(1).map(p => p.trim()).join(' ');
            cleaned = vorname + " " + nachname;
        }
    }
    return cleaned;
}

export function tryFixUTF8Garbage(str: string): string {
    if (!str) return str;
    try {
        const win1252Chars = '[\u20AC\u201A\u0192\u201E\u2026\u2020\u2021\u02C6\u2030\u0160\u2039\u0152\u017D\u2018\u2019\u201C\u201D\u2022\u2013\u2014\u02DC\u2122\u0161\u203A\u0153\u017E\u0178\u00A0-\u00BF]';
        const regex = new RegExp('[ÃÄ]' + win1252Chars);
        
        if (regex.test(str)) {
            const win1252Map: Record<number, number> = {
                0x20AC: 0x80, 0x201A: 0x82, 0x0192: 0x83, 0x201E: 0x84, 0x2026: 0x85,
                0x2020: 0x86, 0x2021: 0x87, 0x02C6: 0x88, 0x2030: 0x89, 0x0160: 0x8A,
                0x2039: 0x8B, 0x0152: 0x8C, 0x017D: 0x8E, 0x2018: 0x91, 0x2019: 0x92,
                0x201C: 0x93, 0x201D: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97,
                0x02DC: 0x98, 0x2122: 0x99, 0x0161: 0x9A, 0x203A: 0x9B, 0x0153: 0x9C,
                0x017E: 0x9E, 0x0178: 0x9F
            };
            const bytes = new Uint8Array(str.length);
            for (let i = 0; i < str.length; i++) {
                const code = str.charCodeAt(i);
                if (code in win1252Map) {
                    bytes[i] = win1252Map[code];
                } else if (code <= 0xFF) {
                    bytes[i] = code;
                } else {
                    return str; // Abort: String contains non-Windows-1252 characters
                }
            }
            const decoded = new TextDecoder('utf-8').decode(bytes);
            if (!decoded.includes('\uFFFD')) {
                return decoded;
            }
        }
    } catch (e) {
        console.error('Error recovering UTF-8 garbage:', e);
    }
    return str;
}

export function generateStudentKey(nachname: string, vorname: string): string {
    const clean = (s: string) => (s || '').trim().toLowerCase().replace(/\s+/g, '');
    // W3-Fix: Trennzeichen '|' verhindert Kollisionen wie "müller"+"max" == "müll"+"ermax".
    return clean(nachname) + '|' + clean(vorname);
}

/** „1 Kind“, aber „3 Kinder“. Steht die Mehrzahl fest im Satz, wird er bei genau einem Kind falsch. */
export function mehrzahl(anzahl: number, eins: string, viele: string): string {
    return `${anzahl} ${anzahl === 1 ? eins : viele}`;
}

/** Zählt Kinder für eine Meldung auf und kürzt lange Listen: „A, B, C, D, E und 7 weitere“. */
export function zaehleAuf(kinder: { fullname: string }[], hoechstens = 5): string {
    // Ein einzelnes übriges wird genannt, „und 1 weitere“ wäre genauso lang.
    if (kinder.length <= hoechstens + 1) return kinder.map(k => k.fullname).join(', ');
    return `${kinder.slice(0, hoechstens).map(k => k.fullname).join(', ')} und ${kinder.length - hoechstens} weitere`;
}
