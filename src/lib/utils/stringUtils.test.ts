import { describe, it, expect, vi } from 'vitest';
import { cleanName, mehrzahl, tryFixUTF8Garbage, sanitizeCSVField, zaehleAuf } from './stringUtils';

describe('stringUtils', () => {
    it('mehrzahl spricht bei genau einem von einem', () => {
        expect([0, 1, 2].map(n => mehrzahl(n, 'Kind sitzt', 'Kinder sitzen'))).toEqual(['0 Kinder sitzen', '1 Kind sitzt', '2 Kinder sitzen']);
    });

    it('zaehleAuf kürzt erst, wenn wenigstens zwei ungenannt bleiben', () => {
        const kinder = 'ABCDEFG'.split('').map(fullname => ({ fullname }));
        expect([1, 5, 6, 7].map(n => zaehleAuf(kinder.slice(0, n)))).toEqual(['A', 'A, B, C, D, E', 'A, B, C, D, E, F', 'A, B, C, D, E und 2 weitere']);
    });

    describe('cleanName', () => {
        it('returns empty string for empty input', () => {
            expect(cleanName('')).toBe('');
        });

        it('normalizes spaces and trims', () => {
            expect(cleanName('   John    Doe   ')).toBe('John Doe');
            expect(cleanName('\tAlice \n Bob\r\n')).toBe('Alice Bob');
        });

        it('converts "Lastname, Firstname" to "Firstname Lastname"', () => {
            expect(cleanName('Doe, John')).toBe('John Doe');
            expect(cleanName('  Smith  ,  Alice  ')).toBe('Alice Smith');
        });

        it('correctly handles name reconstruction with multiple commas', () => {
            expect(cleanName('Doe, John, Smith')).toBe('John Smith Doe');
            expect(cleanName('A, B, C, D')).toBe('B C D A');
        });

        it('normalizes unicode to NFC', () => {
            // "e" + combining acute accent
            const combining = 'Ame\u0301lie';
            // Precomposed "é"
            const precomposed = 'Am\u00e9lie';

            // Cleaned version should be NFC (precomposed)
            expect(cleanName(combining)).toBe(precomposed);
        });
    });

    describe('tryFixUTF8Garbage', () => {
        it('should return empty string or null/undefined as is', () => {
            expect(tryFixUTF8Garbage('')).toBe('');
            // @ts-expect-error testing invalid input
            expect(tryFixUTF8Garbage(null)).toBe(null);
            // @ts-expect-error testing invalid input
            expect(tryFixUTF8Garbage(undefined)).toBe(undefined);
        });

        it('should return standard ASCII strings unchanged', () => {
            expect(tryFixUTF8Garbage('Hello World')).toBe('Hello World');
            expect(tryFixUTF8Garbage('1234567890')).toBe('1234567890');
        });

        it('should fix correctly encoded Windows-1252 garbage (German Umlauts)', () => {
            expect(tryFixUTF8Garbage('SchÃ¶ler')).toBe('Schöler');
            expect(tryFixUTF8Garbage('Ã¤pfel')).toBe('äpfel');
            expect(tryFixUTF8Garbage('GrÃ¼ÃŸe')).toBe('Grüße');
            expect(tryFixUTF8Garbage('Ã–sterreich')).toBe('Österreich');
            expect(tryFixUTF8Garbage('Ãœbung')).toBe('Übung');
        });

        it('should return original string if it contains unsupported non-Windows-1252 characters', () => {
            // "Ã" matches the start of the regex, but \u2603 (snowman) is outside Windows-1252 map and > 0xFF
            // So code > 0xFF branch triggers "return str;"
            expect(tryFixUTF8Garbage('Ã\u2603')).toBe('Ã\u2603');
        });

        it('should return original string if decoded string contains invalid UTF-8 replacement character (\\uFFFD)', () => {
            // 'Ã\u00A0\u00C0' matches the regex with 'Ã\u00A0', and decodes to bytes [0xC3, 0xA0, 0xC0].
            // 0xC0 is an invalid UTF-8 byte, causing TextDecoder to yield \uFFFD.
            const invalidUTF8Str = 'Ã\u00A0\u00C0';
            expect(tryFixUTF8Garbage(invalidUTF8Str)).toBe(invalidUTF8Str);
        });

        it('should catch errors and return original string', () => {
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            const badInput = { toString: () => { throw new Error('mock error'); } } as any;

            expect(tryFixUTF8Garbage(badInput)).toBe(badInput);

            expect(errorSpy).toHaveBeenCalledWith('Error recovering UTF-8 garbage:', expect.any(Error));
            errorSpy.mockRestore();
        });
    });

    describe('sanitizeCSVField', () => {
        it('returns empty string for null or undefined', () => {
            expect(sanitizeCSVField(null)).toBe('');
            expect(sanitizeCSVField(undefined)).toBe('');
        });

        it('returns normal string untouched', () => {
            expect(sanitizeCSVField('John Doe')).toBe('John Doe');
            expect(sanitizeCSVField('123')).toBe('123');
        });

        it('prepends tab and wraps in quotes for formula fields to prevent CSV injection', () => {
            expect(sanitizeCSVField('=cmd|/C')).toBe('"\t=cmd|/C"');
            expect(sanitizeCSVField('+A1-B1')).toBe('"\t+A1-B1"');
            expect(sanitizeCSVField('-1')).toBe('"\t-1"');
            expect(sanitizeCSVField('@SUM(1+1)')).toBe('"\t@SUM(1+1)"');

            // Full width variants
            expect(sanitizeCSVField('\uFF1Dcmd')).toBe('"\t\uFF1Dcmd"');
            expect(sanitizeCSVField('\uFF0B1')).toBe('"\t\uFF0B1"');

            // Other edge case characters
            expect(sanitizeCSVField('\tmalicious')).toBe('"\t\tmalicious"');
            expect(sanitizeCSVField('\rmalicious')).toBe('"\t\rmalicious"');
            expect(sanitizeCSVField('\nmalicious')).toBe('"\t\nmalicious"');
        });

        it('wraps fields with separators in double quotes', () => {
            expect(sanitizeCSVField('John;Doe', ';')).toBe('"John;Doe"');
            expect(sanitizeCSVField('Smith, Adam')).toBe('"Smith, Adam"');
            expect(sanitizeCSVField('Line1\nLine2')).toBe('"Line1\nLine2"'); // \n in the middle doesn't trigger prefix, just quotes
        });

        it('escapes existing double quotes and wraps in double quotes', () => {
            expect(sanitizeCSVField('He said "Hello"')).toBe('"He said ""Hello"""');
        });

        it('handles formula injection and quoting simultaneously', () => {
            expect(sanitizeCSVField('="cmd|/C"')).toBe('"\t=""cmd|/C"""');
            expect(sanitizeCSVField('+1;2', ';')).toBe('"\t+1;2"');
        });
    });
});
