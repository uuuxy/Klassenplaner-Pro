import { secureRandom } from '../utils/mathUtils';
import { describe, it, expect } from 'vitest';
import { resolveStudentName, findCandidates, getLevenshteinDistance, buildNameIndex } from './nameResolver';
import type { Student } from '../types';

describe('nameResolver', () => {
    const createMockStudent = (fullname: string, schulform = 'R'): Student => {
        return {
            id: secureRandom(),
            nachname: fullname.split(' ')[1] || '',
            vorname: fullname.split(' ')[0] || '',
            fullname,
            geschlecht: 'M',
            alteKlasse: '',
            w1: '',
            w2: '',
            dn1: '',
            dn2: '',
            schulform,
            bku: false,
            spanisch: false,
            hasFSP: false,
            zugewiesenZu: null,
            isLocked: false,
            rawData: {}
        };
    };

    const mockStudents: Student[] = [
        createMockStudent('Max Müller', 'R'),
        createMockStudent('John Doe', 'H'),
        createMockStudent('Alexander Mayer', 'R'),
        createMockStudent('Alexandra Mayer', 'H'),
        createMockStudent('Anna Smith', 'R')
    ];

    describe('getLevenshteinDistance', () => {
        it('returns 0 for identical strings', () => {
            expect(getLevenshteinDistance('', '')).toBe(0);
            expect(getLevenshteinDistance('a', 'a')).toBe(0);
            expect(getLevenshteinDistance('abc', 'abc')).toBe(0);
        });

        it('handles empty strings correctly', () => {
            expect(getLevenshteinDistance('', 'a')).toBe(1);
            expect(getLevenshteinDistance('a', '')).toBe(1);
            expect(getLevenshteinDistance('', 'abc')).toBe(3);
            expect(getLevenshteinDistance('abc', '')).toBe(3);
        });

        it('calculates single character operations correctly', () => {
            // Insertion
            expect(getLevenshteinDistance('ab', 'abc')).toBe(1);
            expect(getLevenshteinDistance('ac', 'abc')).toBe(1);
            // Deletion
            expect(getLevenshteinDistance('abc', 'ab')).toBe(1);
            expect(getLevenshteinDistance('abc', 'ac')).toBe(1);
            // Substitution
            expect(getLevenshteinDistance('abc', 'adc')).toBe(1);
            expect(getLevenshteinDistance('abc', 'xbc')).toBe(1);
            expect(getLevenshteinDistance('abc', 'abx')).toBe(1);
        });

        it('calculates multiple differences correctly', () => {
            expect(getLevenshteinDistance('kitten', 'sitting')).toBe(3);
            expect(getLevenshteinDistance('flaw', 'lawn')).toBe(2);
            expect(getLevenshteinDistance('abc', 'xyz')).toBe(3);
            expect(getLevenshteinDistance('Müller', 'Muller')).toBe(1);
        });

        it('is case-sensitive', () => {
            expect(getLevenshteinDistance('abc', 'ABC')).toBe(3);
            expect(getLevenshteinDistance('Abc', 'abc')).toBe(1);
        });

        it('handles strings with special characters and spaces', () => {
            expect(getLevenshteinDistance('hello world', 'helloworld')).toBe(1);
            expect(getLevenshteinDistance('a-b-c', 'abc')).toBe(2);
            expect(getLevenshteinDistance('test@#$', 'test')).toBe(3);
            expect(getLevenshteinDistance('  ', ' ')).toBe(1);
        });

        it('handles completely disjoint strings', () => {
            expect(getLevenshteinDistance('abc', 'def')).toBe(3);
            expect(getLevenshteinDistance('12345', '67890')).toBe(5);
        });

        it('handles long strings efficiently', () => {
            const str1 = 'a'.repeat(100);
            const str2 = 'a'.repeat(99) + 'b';
            expect(getLevenshteinDistance(str1, str2)).toBe(1);

            const str3 = 'abcdefghijklmnopqrstuvwxyz';
            const str4 = 'zyxwvutsrqponmlkjihgfedcba';
            // Actually it takes quite a few operations to reverse a string of length 26.
            // With Levenshtein it's just 26 substitutions (or deletions/insertions).
            expect(getLevenshteinDistance(str3, str4)).toBe(26);
        });
    });

    describe('findCandidates', () => {
        it('returns exact match', () => {
            const candidates = findCandidates('max müller', mockStudents);
            expect(candidates).toHaveLength(1);
            expect(candidates[0].fullname).toBe('Max Müller');
        });

        it('returns subset match in different order', () => {
            const candidates = findCandidates('müller max', mockStudents);
            expect(candidates).toHaveLength(1);
            expect(candidates[0].fullname).toBe('Max Müller');
        });

        it('finds match with Levenshtein distance 1 for tokens > 2 chars', () => {
            const candidates = findCandidates('max muller', mockStudents);
            expect(candidates).toHaveLength(1);
            expect(candidates[0].fullname).toBe('Max Müller');
        });

        it('rejects single character queries to avoid false positives', () => {
            const candidates = findCandidates('m', mockStudents);
            expect(candidates).toHaveLength(0);
        });

        it('finds candidates for ambiguous queries', () => {
            const candidates = findCandidates('alexandr mayer', mockStudents);
            expect(candidates).toHaveLength(2);
            const names = candidates.map(c => c.fullname);
            expect(names).toContain('Alexander Mayer');
            expect(names).toContain('Alexandra Mayer');
        });
    });

    describe('resolveStudentName', () => {
        it('returns empty string for empty input', () => {
            expect(resolveStudentName('', mockStudents)).toBe('');
            expect(resolveStudentName('   ', mockStudents)).toBe('');
        });

        it('returns exact match', () => {
            expect(resolveStudentName('John Doe', mockStudents)).toBe('John Doe');
            expect(resolveStudentName('john doe', mockStudents)).toBe('John Doe'); // case-insensitive
        });

        it('returns matched name with typo', () => {
            expect(resolveStudentName('Anna Smit', mockStudents)).toBe('Anna Smith');
        });

        it('falls back to cleaned original string if no match found', () => {
            expect(resolveStudentName('Nobody Here', mockStudents)).toBe('Nobody Here');
        });

        it('returns cleaned original string if multiple matches found (ambiguous)', () => {
            expect(resolveStudentName('Alexandr Mayer', mockStudents)).toBe('Alexandr Mayer');
        });

        it('uses filterSchulform to resolve ambiguity', () => {
            // 'Alexandr Mayer' matches both 'Alexander Mayer' (R) and 'Alexandra Mayer' (H)
            expect(resolveStudentName('Alexandr Mayer', mockStudents, 'R')).toBe('Alexander Mayer');
            expect(resolveStudentName('Alexandr Mayer', mockStudents, 'H')).toBe('Alexandra Mayer');
        });

        it('falls back to all students if filterSchulform does not yield any candidate', () => {
            // 'Max Müller' is 'R', but we filter by 'H'
            // Within 'H', no match. It falls back to all students, finds 'Max Müller'.
            expect(resolveStudentName('Max Müller', mockStudents, 'H')).toBe('Max Müller');
        });

        it('handles ambiguous matches within same school form correctly', () => {
            const extraStudents = [
                ...mockStudents,
                createMockStudent('Alexander Meyer', 'R') // Add another similar name in 'R' track
            ];
            // 'Alexandr Mayer' matches 'Alexander Mayer' (R) and 'Alexander Meyer' (R)
            expect(resolveStudentName('Alexandr Mayer', extraStudents, 'R')).toBe('Alexandr Mayer');
        });
    });

    describe('buildNameIndex (Performance-Pfad)', () => {
        // Der Index ist eine reine Beschleunigung: er MUSS für jede Eingabe exakt dasselbe
        // liefern wie der Direktpfad, sonst ändern sich Wünsche/Trennungen still und leise.
        const indexStudents: Student[] = [
            createMockStudent('Max Müller', 'R'),
            createMockStudent('Maximilian Müller', 'R'),
            createMockStudent('Anna Schmidt', 'H'),
            createMockStudent('Anna Schmidt', 'R'),
            createMockStudent('Lena Marie Van der Berg', 'H'),
            createMockStudent('Ayşe Öztürk', 'R'),
            createMockStudent('Alexander Mayer', 'R'),
            createMockStudent('Alexandra Mayer', 'H')
        ];

        const proben = [
            'Max Müller', 'max müller', 'Mueller Max', 'Müler Max', 'Anna Schmidt',
            'Schmidt, Anna', 'Van der Berg Lena', 'Öztürk', 'Ayse Öztürk', 'X',
            'Unbekannt Person', 'Schmid Ann', 'Müller', 'Berg', 'Alexandr Mayer',
            '', '   ', 'a', 'Lena Marie Van der Berg'
        ];

        it('liefert für jede Eingabe dasselbe Ergebnis wie der Direktpfad', () => {
            const index = buildNameIndex(indexStudents);
            for (const form of ['R', 'H', undefined]) {
                for (const probe of proben) {
                    expect(
                        resolveStudentName(probe, indexStudents, form, index),
                        `Abweichung bei "${probe}" (Schulform ${form})`
                    ).toBe(resolveStudentName(probe, indexStudents, form));
                }
            }
        });

        it('memoisiert wiederholte Anfragen ohne das Ergebnis zu verändern', () => {
            const index = buildNameIndex(indexStudents);
            const erst = resolveStudentName('Müler Max', indexStudents, 'R', index);
            const zweit = resolveStudentName('Müler Max', indexStudents, 'R', index);
            expect(zweit).toBe(erst);
            expect(erst).toBe('Max Müller');
            // Gleiche Anfrage, andere Schulform darf NICHT aus dem Cache kommen
            expect(resolveStudentName('Müler Max', indexStudents, 'H', index)).toBe('Max Müller');
        });
    });
});

describe('Exakte Treffer schlagen unscharfe', () => {
    // Ein Fall aus der Praxis, mit erfundenen Kindern nachgebaut: Die Datei nennt
    // Wünsche nur mit Vornamen, und die Unschärfe (Abstand 2) zog bei "Marie" acht
    // falsche Kandidaten herein (Marvin, Marcel, Marco, über den Nachnamen sogar
    // Maier). Die einzige Marie ging darin unter und der Wunsch wurde verworfen.
    const mk = (fullname: string, schulform = 'R'): Student => ({
        id: Math.floor(secureRandom() * 1e9),
        nachname: fullname.split(' ')[0], vorname: fullname.split(' ')[1] ?? '',
        fullname, geschlecht: 'M', alteKlasse: '',
        w1: '', w2: '', w3: '', dn1: '', dn2: '',
        schulform, bku: false, spanisch: false, hasFSP: false,
        zugewiesenZu: null, isLocked: false, rawData: {}
    });

    const jahrgang: Student[] = [
        'Adler Marie', 'Biber Marvin', 'Dachs Marvin', 'Biber Marcel',
        'Dachs Marco', 'Eule Marvin', 'Maier Tessa', 'Maier Bodo', 'Falke Marcel'
    ].map(n => mk(n));

    it('löst einen eindeutigen Vornamen trotz vieler unscharfer Nachbarn auf', () => {
        expect(resolveStudentName('Marie', jahrgang, 'R')).toBe('Adler Marie');
        expect(resolveStudentName('Marie', jahrgang, 'R', buildNameIndex(jahrgang))).toBe('Adler Marie');
    });

    it('bleibt bei mehreren exakten Trägern zu Recht mehrdeutig', () => {
        const zweiMarie = [...jahrgang, mk('Fuchs Marie')];
        expect(resolveStudentName('Marie', zweiMarie, 'R')).toBe('Marie');
        expect(resolveStudentName('Marie', zweiMarie, 'R', buildNameIndex(zweiMarie))).toBe('Marie');
    });

    it('fängt weiterhin Tippfehler ab, wenn es keinen exakten Treffer gibt', () => {
        // 'Marvim' liegt mit Abstand 1 an 'Marvin' und passt zu keinem anderen Namen.
        // (Gegenprobe: 'Marvn' läge mit Abstand 2 an Marvin UND Marie - dann bleibt
        // es korrekterweise mehrdeutig, siehe Test darüber.)
        const nurEiner = [mk('Biber Marvin'), mk('Fuchs Tobias')];
        expect(resolveStudentName('Marvim', nurEiner, 'R')).toBe('Biber Marvin');
        expect(resolveStudentName('Marvim', nurEiner, 'R', buildNameIndex(nurEiner))).toBe('Biber Marvin');
    });
});
