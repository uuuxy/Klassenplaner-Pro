import { describe, it, expect } from 'vitest';
import { shuffleAndDistribute } from './distributor';
import { findCyclesInSubset, sortByWishDependenciesInSubset } from './wunschgraph';
import { scoreKlasseForStudent, calculateGlobalScore } from './bewertung';
import { getEffectiveSize } from './klassen';
import type { Student, Klasse } from '../types';

describe('distributor.ts algorithm tests', () => {
    
    it('getEffectiveSize calculates size correctly', () => {
        const klasse: Klasse = {
            name: '07R1',
            typ: 'R',
            max: 30,
            targetSpan: 0,
            mitglieder: [
                { id: 1, hasFSP: false } as unknown as Student,
                { id: 2, hasFSP: true } as unknown as Student, // FSP counts double
                { id: 3, hasFSP: false } as unknown as Student,
            ]
        };
        expect(getEffectiveSize(klasse)).toBe(4);
    });

    it('findCyclesInSubset correctly identifies mutual wishes', () => {
        const s1 = { id: 1, fullname: 'Alice', w1: 'Bob', schulform: 'R' } as unknown as Student;
        const s2 = { id: 2, fullname: 'Bob', w1: 'Alice', schulform: 'R' } as unknown as Student;
        const s3 = { id: 3, fullname: 'Charlie', w1: 'Dave', schulform: 'R' } as unknown as Student;
        const s4 = { id: 4, fullname: 'Dave', w1: 'Eve', schulform: 'R' } as unknown as Student;
        
        const students = [s1, s2, s3, s4];
        const studentMap = new Map<string, Student[]>([
            ['alice', [s1]],
            ['bob', [s2]],
            ['charlie', [s3]],
            ['dave', [s4]]
        ]);

        const cycles = findCyclesInSubset(students, studentMap);
        
        // Alice and Bob form a cycle
        expect(cycles.length).toBe(1);
        expect(cycles[0].map(s => s.fullname).sort()).toEqual(['Alice', 'Bob'].sort());
    });

    it('sortByWishDependenciesInSubset prioritizes topologically', () => {
        const s1 = { id: 1, fullname: 'Alice', w1: 'Bob' } as unknown as Student;
        const s2 = { id: 2, fullname: 'Bob', w1: 'Charlie' } as unknown as Student;
        const s3 = { id: 3, fullname: 'Charlie', w1: '' } as unknown as Student;

        const students = [s1, s2, s3];
        const studentMap = new Map<string, Student[]>([
            ['alice', [s1]],
            ['bob', [s2]],
            ['charlie', [s3]]
        ]);

        const sorted = sortByWishDependenciesInSubset(students, studentMap);
        
        // Charlie should be assigned first, then Bob, then Alice
        expect(sorted[0].fullname).toBe('Charlie');
        expect(sorted[1].fullname).toBe('Bob');
        expect(sorted[2].fullname).toBe('Alice');
    });

    it('promotes W2 to W1 bonus when W1 is in a different school branch or does not exist', () => {
        const studentMap = new Map<string, Student[]>([
            ['alice', [{ id: 1, fullname: 'Alice', schulform: 'R', w1: 'Bob', w2: 'Charlie' } as unknown as Student]],
            ['bob', [{ id: 2, fullname: 'Bob', schulform: 'H', w1: '', w2: '' } as unknown as Student]], // Bob is in H (different branch)
            ['charlie', [{ id: 3, fullname: 'Charlie', schulform: 'R', w1: '', w2: '' } as unknown as Student]] // Charlie is in R
        ]);

        const alice = studentMap.get('alice')![0];
        const charlie = studentMap.get('charlie')![0];

        const k: Klasse = {
            name: '07R1',
            typ: 'R',
            max: 20,
            targetSpan: 0,
            mitglieder: [charlie] // Charlie is already in class k
        };

        const settings = {
            prioritaetWuensche: 'ausgewogen' as const,
            strengesBkuLimit: false,
            geschlechtAusgleichen: false,
            spanischAusgleichen: false
        };

        // If Bob (W1) is in a different branch (H), Alice's W2 (Charlie) should receive the W1 bonus of 400 instead of W2 bonus of 150.
        // Base score = (effective size of k before addition: 1) * 10 = 10
        // Expected score: 10 - 400 = -390
        const scorePromoted = scoreKlasseForStudent(alice, k, '', settings, false, false, studentMap);
        expect(scorePromoted).toBe(-390);

        // If Bob were in R, W2 would not be promoted, so it would get the W2 bonus of 150.
        // Expected score: 10 - 150 = -140
        const studentMapBobInR = new Map<string, Student[]>([
            ['alice', [{ id: 1, fullname: 'Alice', schulform: 'R', w1: 'Bob', w2: 'Charlie' } as unknown as Student]],
            ['bob', [{ id: 2, fullname: 'Bob', schulform: 'R', w1: '', w2: '' } as unknown as Student]], // Bob is in R now
            ['charlie', [{ id: 3, fullname: 'Charlie', schulform: 'R', w1: '', w2: '' } as unknown as Student]]
        ]);
        const scoreNormal = scoreKlasseForStudent(alice, k, '', settings, false, false, studentMapBobInR);
        expect(scoreNormal).toBe(-140);
    });

    it('respects J5 specific constraints (Singklasse, Bläserklasse)', () => {
        // Singklasse student
        const sSing = {
            id: 10,
            fullname: 'Sing Student',
            schulform: 'R',
            customTags: { Singklasse: true }
        } as unknown as Student;

        // Bläserklasse student
        const sBlaeser = {
            id: 11,
            fullname: 'Blaeser Student',
            schulform: 'R',
            customTags: { Bläserklasse: true }
        } as unknown as Student;

        const k1: Klasse = { name: '05G1', typ: 'R', max: 20, targetSpan: 0, mitglieder: [] };
        const k2: Klasse = { name: '05G2', typ: 'R', max: 20, targetSpan: 0, mitglieder: [] };
        const k3: Klasse = { name: '05G3', typ: 'R', max: 20, targetSpan: 0, mitglieder: [] };

        const settings = {
            prioritaetWuensche: 'ausgewogen' as const,
            strengesBkuLimit: false,
            geschlechtAusgleichen: false,
            spanischAusgleichen: false
        };

        const nameMap = new Map<string, Student[]>();

        // Singklasse gehört in 05G2 (k2). Weicher Überlauf: Strafen unter der
        // Kapazitätsstrafe (10 Milliarden); gemischte Klasse (k3) günstiger als die
        // fremde Profilklasse 05G1 (k1).
        const scoreSingK1 = scoreKlasseForStudent(sSing, k1, '', settings, false, false, nameMap, 'j5');
        const scoreSingK2 = scoreKlasseForStudent(sSing, k2, '', settings, false, false, nameMap, 'j5');
        const scoreSingK3 = scoreKlasseForStudent(sSing, k3, '', settings, false, false, nameMap, 'j5');

        expect(scoreSingK2).toBeLessThan(10000);              // eigene Klasse quasi gratis
        expect(scoreSingK2).toBeLessThan(scoreSingK3);        // eigene Klasse < gemischt
        expect(scoreSingK3).toBeLessThan(scoreSingK1);        // gemischt < fremde Profilklasse
        expect(scoreSingK3).toBeGreaterThan(100_000_000);     // aber mehr als eine Trennung
        expect(scoreSingK1).toBeLessThan(10_000_000_000);     // weich: unter Kapazitätsstrafe

        // Bläserklasse gehört in 05G1 (k1). Analog weicher Überlauf.
        const scoreBlaeserK1 = scoreKlasseForStudent(sBlaeser, k1, '', settings, false, false, nameMap, 'j5');
        const scoreBlaeserK2 = scoreKlasseForStudent(sBlaeser, k2, '', settings, false, false, nameMap, 'j5');
        const scoreBlaeserK3 = scoreKlasseForStudent(sBlaeser, k3, '', settings, false, false, nameMap, 'j5');

        expect(scoreBlaeserK1).toBeLessThan(10000);           // eigene Klasse quasi gratis
        expect(scoreBlaeserK1).toBeLessThan(scoreBlaeserK3);  // eigene Klasse < gemischt
        expect(scoreBlaeserK3).toBeLessThan(scoreBlaeserK2);  // gemischt < fremde Profilklasse (05G2)
        expect(scoreBlaeserK3).toBeGreaterThan(100_000_000);  // aber mehr als eine Trennung
        expect(scoreBlaeserK2).toBeLessThan(10_000_000_000);  // weich: unter Kapazitätsstrafe
    });

    it('keeps an IB/FSP Bläserklasse student in 05G1 even when IB students cluster elsewhere (J5)', () => {
        const settings = { prioritaetWuensche: 'ausgewogen' as const, strengesBkuLimit: false, geschlechtAusgleichen: false, spanischAusgleichen: false };
        const sBlaeserFsp = { id: 50, fullname: 'Blaeser IB', schulform: 'R', hasFSP: true, customTags: { Bläserklasse: true } } as unknown as Student;
        const otherFsp = { id: 51, fullname: 'Other IB', schulform: 'R', hasFSP: true, customTags: {} } as unknown as Student;

        // 05G1 (Profilklasse, ohne IB) vs 05G3 (gemischt, enthält bereits ein IB-Kind)
        const k1: Klasse = { name: '05G1', typ: 'R', max: 30, targetSpan: 0, mitglieder: [] };
        const k3: Klasse = { name: '05G3', typ: 'R', max: 30, targetSpan: 0, mitglieder: [otherFsp] };

        const scoreG1 = scoreKlasseForStudent(sBlaeserFsp, k1, '', settings, false, false, new Map(), 'j5');
        const scoreG3 = scoreKlasseForStudent(sBlaeserFsp, k3, '', settings, false, false, new Map(), 'j5');
        // Trotz IB-Sammlung in 05G3 muss die Profilklasse 05G1 bevorzugt werden
        expect(scoreG1).toBeLessThan(scoreG3);
    });

    it('clusters small Grundschule groups in J5', () => {
        const s1 = { id: 20, fullname: 'Student A', schulform: 'R', grundschule: 'GS Main' } as unknown as Student;
        const s2 = { id: 21, fullname: 'Student B', schulform: 'R', grundschule: 'GS Main' } as unknown as Student;

        const k1: Klasse = { name: '05G1', typ: 'R', max: 20, targetSpan: 0, mitglieder: [s1] }; // s1 is in k1
        const k2: Klasse = { name: '05G2', typ: 'R', max: 20, targetSpan: 0, mitglieder: [] };

        const settings = {
            prioritaetWuensche: 'ausgewogen' as const,
            strengesBkuLimit: false,
            geschlechtAusgleichen: false,
            spanischAusgleichen: false
        };

        const nameMap = new Map<string, Student[]>([
            ['student a', [s1]],
            ['student b', [s2]]
        ]);
        const grundschuleGroups = new Map<string, number>([
            ['R_GS Main', 2] // total 2 students (<= 4)
        ]);

        // score for placing s2 into k1 (where s1 is already present) should be lower (better) than placing into k2
        const scoreK1 = scoreKlasseForStudent(s2, k1, '', settings, false, false, nameMap, 'j5', grundschuleGroups);
        const scoreK2 = scoreKlasseForStudent(s2, k2, '', settings, false, false, nameMap, 'j5', grundschuleGroups);

        expect(scoreK1).toBe(499_999_010); // 500 Millionen (soft penalty) - 1000 (bonus) + 10 (variance diff)
        expect(scoreK2).toBe(500_000_000); // soft penalty for entering G2 without profile
    });

    it('shuffleAndDistribute correctly respects J5 profile rules', () => {
        const students: Student[] = [
            { id: 1, fullname: 'Alice', vorname: 'Alice', nachname: 'A', geschlecht: 'W', schulform: 'R', customTags: { Singklasse: true } } as unknown as Student,
            { id: 2, fullname: 'Bob', vorname: 'Bob', nachname: 'B', geschlecht: 'M', schulform: 'R', customTags: { Bläserklasse: true } } as unknown as Student,
            { id: 3, fullname: 'Charlie', vorname: 'Charlie', nachname: 'C', geschlecht: 'M', schulform: 'R', customTags: { Bläserklasse: true } } as unknown as Student,
            { id: 4, fullname: 'Diana', vorname: 'Diana', nachname: 'D', geschlecht: 'W', schulform: 'R' } as unknown as Student,
            { id: 5, fullname: 'Evan', vorname: 'Evan', nachname: 'E', geschlecht: 'M', schulform: 'R', grundschule: 'GS Small' } as unknown as Student,
            { id: 6, fullname: 'Fiona', vorname: 'Fiona', nachname: 'F', geschlecht: 'W', schulform: 'R', grundschule: 'GS Small' } as unknown as Student,
        ];

        const initialKlassen: Klasse[] = [
            { name: '05G1', typ: 'R', max: 10, targetSpan: 0, mitglieder: [] },
            { name: '05G2', typ: 'R', max: 10, targetSpan: 0, mitglieder: [] },
            { name: '05G3', typ: 'R', max: 10, targetSpan: 0, mitglieder: [] },
        ];

        const options = {
            numR: 3,
            numH: 0,
            settingsR: {
                prioritaetWuensche: 'ausgewogen' as const,
                strengesBkuLimit: false,
                geschlechtAusgleichen: true,
                spanischAusgleichen: false
            },
            settingsH: {
                prioritaetWuensche: 'ausgewogen' as const,
                strengesBkuLimit: false,
                geschlechtAusgleichen: true,
                spanischAusgleichen: false
            },
            fspSplitModeR: false, fspSplitModeH: false,
            customCapacities: {},
            scope: 'ALL' as const,
            regenerateRandom: true,
            profile: 'j5'
        };

        const result = shuffleAndDistribute(students, initialKlassen, options);
        
        // Find assigned classes for students
        const getStudentClass = (name: string) => {
            const kl = result.klassen.find(k => k.mitglieder.some(m => m.fullname === name));
            return kl ? kl.name : '';
        };

        const classAlice = getStudentClass('Alice');
        const classBob = getStudentClass('Bob');
        const classCharlie = getStudentClass('Charlie');
        const classEvan = getStudentClass('Evan');
        const classFiona = getStudentClass('Fiona');

        // Alice (Singklasse) must be in 05G2
        expect(classAlice).toBe('05G2');

        // Bob and Charlie (Bläserklasse) must be in 05G1 or 05G2 (not 05G3)
        expect(['05G1', '05G2']).toContain(classBob);
        expect(['05G1', '05G2']).toContain(classCharlie);

        // Evan and Fiona (same small GS) should be in the same class
        expect(classEvan).toBe(classFiona);
    });

    it('correctly scores BKU, Spanish, and Gender with quadratic delta and off-by-one fixes', () => {
        const sBKU = { id: 30, fullname: 'BKU Student', schulform: 'R', bku: true, geschlecht: 'M' } as unknown as Student;
        const sSpanisch = { id: 31, fullname: 'Spanisch Student', schulform: 'R', spanisch: true, geschlecht: 'W' } as unknown as Student;

        const k: Klasse = {
            name: '07R1',
            typ: 'R',
            max: 20,
            targetSpan: 2,
            mitglieder: Array(15).fill(null).map((_, i) => ({
                id: 100 + i,
                fullname: `Student ${i}`,
                schulform: 'R',
                bku: true,
                spanisch: false,
                geschlecht: 'M'
            } as unknown as Student))
        };

        const settings = {
            prioritaetWuensche: 'ausgewogen' as const,
            strengesBkuLimit: true,
            geschlechtAusgleichen: true,
            spanischAusgleichen: true
        };

        const nameMap = new Map<string, Student[]>();

        // 1. BKU Limit: k already has 15 BKU students. Adding sBKU (who is BKU) makes it 16 (> 15).
        // Since it would exceed 15, scoreKlasseForStudent must apply the strict penalty.
        const scoreBKU = scoreKlasseForStudent(sBKU, k, '', settings, false, false, nameMap);
        expect(scoreBKU).toBeGreaterThanOrEqual(10_000_000);

        // 2. Spanish: k has 0 Spanish students, targetSpan is 2.
        // Adding sSpanisch makes Spanish count 1.
        // Delta quadratic penalty: (1 - 2)^2 - (0 - 2)^2 = 1 - 4 = -3.
        // Expected Spanish score contribution: -3 * 50 = -150 points.
        // Gender: sSpanisch is 'W'. k has 15 'M', 0 'W'.
        // Adding sSpanisch makes it 15 'M', 1 'W'.
        // Delta quadratic penalty: (1 - 15)^2 - (0 - 15)^2 = 196 - 225 = -29.
        // Expected Gender score contribution: -29 * 30 = -870 points.
        // Total expected score = (effective size of k: 15) * 10 - 150 - 870 = -870 points.
        const scoreSpanisch = scoreKlasseForStudent(sSpanisch, k, '', settings, false, false, nameMap);
        expect(scoreSpanisch).toBe(-870);
    });

    it('bundles FSP students in J5 profile when fspSplitMode is false', () => {
        const students: Student[] = [
            { id: 1, fullname: 'Student FSP 1', schulform: 'H', hasFSP: true } as unknown as Student,
            { id: 2, fullname: 'Student FSP 2', schulform: 'H', hasFSP: true } as unknown as Student,
            { id: 3, fullname: 'Student Regular 1', schulform: 'H', hasFSP: false } as unknown as Student,
        ];

        const initialKlassen: Klasse[] = [
            { name: '05F1', typ: 'H', max: 10, targetSpan: 0, mitglieder: [] },
            { name: '05F2', typ: 'H', max: 10, targetSpan: 0, mitglieder: [] },
        ];

        const options = {
            numR: 0,
            numH: 2,
            settingsR: { prioritaetWuensche: 'ausgewogen' as const, strengesBkuLimit: false, geschlechtAusgleichen: false, spanischAusgleichen: false },
            settingsH: { prioritaetWuensche: 'ausgewogen' as const, strengesBkuLimit: false, geschlechtAusgleichen: false, spanischAusgleichen: false },
            fspSplitModeR: false, fspSplitModeH: false,
            customCapacities: {},
            scope: 'ALL' as const,
            regenerateRandom: true,
            profile: 'j5'
        };

        const result = shuffleAndDistribute(students, initialKlassen, options);
        const k1 = result.klassen.find(k => k.name === '05F1');
        const k2 = result.klassen.find(k => k.name === '05F2');
        expect(k1!.mitglieder.some(m => m.fullname === 'Student FSP 1')).toBe(true);
        expect(k1!.mitglieder.some(m => m.fullname === 'Student FSP 2')).toBe(true);
    });

    it('splits FSP students across classes in J5 profile when fspSplitMode is true', () => {
        const students: Student[] = [
            { id: 1, fullname: 'Student FSP 1', schulform: 'H', hasFSP: true } as unknown as Student,
            { id: 2, fullname: 'Student FSP 2', schulform: 'H', hasFSP: true } as unknown as Student,
            { id: 3, fullname: 'Student Regular 1', schulform: 'H', hasFSP: false } as unknown as Student,
        ];

        const initialKlassen: Klasse[] = [
            { name: '05F1', typ: 'H', max: 10, targetSpan: 0, mitglieder: [] },
            { name: '05F2', typ: 'H', max: 10, targetSpan: 0, mitglieder: [] },
        ];

        const options = {
            numR: 0,
            numH: 2,
            settingsR: { prioritaetWuensche: 'ausgewogen' as const, strengesBkuLimit: false, geschlechtAusgleichen: false, spanischAusgleichen: false },
            settingsH: { prioritaetWuensche: 'ausgewogen' as const, strengesBkuLimit: false, geschlechtAusgleichen: false, spanischAusgleichen: false },
            fspSplitModeR: true, fspSplitModeH: true,
            customCapacities: {},
            scope: 'ALL' as const,
            regenerateRandom: true,
            profile: 'j5'
        };

        const result = shuffleAndDistribute(students, initialKlassen, options);
        const k1 = result.klassen.find(k => k.name === '05F1');
        const k2 = result.klassen.find(k => k.name === '05F2');

        const k1FspCount = k1!.mitglieder.filter(m => m.hasFSP).length;
        const k2FspCount = k2!.mitglieder.filter(m => m.hasFSP).length;

        // Since fspSplitMode is true, the 2 FSP students should be split: 1 in k1, 1 in k2
        expect(k1FspCount).toBe(1);
        expect(k2FspCount).toBe(1);
    });

    describe('calculateGlobalScore', () => {
        const defaultSettingsR = { prioritaetWuensche: 'ausgewogen' as const, strengesBkuLimit: false, geschlechtAusgleichen: false, spanischAusgleichen: false };
        const defaultSettingsH = { prioritaetWuensche: 'ausgewogen' as const, strengesBkuLimit: false, geschlechtAusgleichen: false, spanischAusgleichen: false };

        it('returns 0 for empty or null klassen array', () => {
            expect(calculateGlobalScore(
                [],
                defaultSettingsR,
                defaultSettingsH,
                false,
                false,
                'j7'
            )).toBe(0);

            expect(calculateGlobalScore(null as unknown as Klasse[], defaultSettingsR, defaultSettingsH, false, false)).toBe(0);
        });

        it('calculates size variance penalty correctly', () => {
            const klassen: Klasse[] = [
                { name: '05R1', typ: 'R', max: 30, targetSpan: 0, mitglieder: Array.from({length: 20}, (_, i) => ({ id: i, fullname: `s${i}`, geschlecht: 'M', hasFSP: false } as unknown as Student)) },
                { name: '05R2', typ: 'R', max: 30, targetSpan: 0, mitglieder: Array.from({length: 30}, (_, i) => ({ id: i+20, fullname: `s${i+20}`, geschlecht: 'M', hasFSP: false } as unknown as Student)) }
            ];

            const score = calculateGlobalScore(klassen, defaultSettingsR, defaultSettingsH, false, false, 'j7');
            expect(score).toBe(5000);
        });

        it('applies size limit penalty correctly', () => {
            const klassen: Klasse[] = [
                { name: '05R1', typ: 'R', max: 10, targetSpan: 0, mitglieder: Array.from({length: 12}, (_, i) => ({ id: i, fullname: `s${i}`, geschlecht: 'M', hasFSP: false } as unknown as Student)) }
            ];
            const score = calculateGlobalScore(klassen, defaultSettingsR, defaultSettingsH, false, false, 'j7');
            expect(score).toBe(20_400_000_000); // zwei Plätze zu viel, jeder zählt voll
        });

        it('applies strict and non-strict BKU limit penalty correctly', () => {
            const members = Array.from({length: 16}, (_, i) => ({ id: i, fullname: `s${i}`, geschlecht: 'M', hasFSP: false, bku: true } as unknown as Student));
            const klassen: Klasse[] = [
                { name: '05R1', typ: 'R', max: 30, targetSpan: 0, mitglieder: members }
            ];

            const scoreNormal = calculateGlobalScore(klassen, defaultSettingsR, defaultSettingsH, false, false, 'j7');
            expect(scoreNormal).toBe(1000);

            const strictSettingsR = { ...defaultSettingsR, strengesBkuLimit: true };
            const scoreStrict = calculateGlobalScore(klassen, strictSettingsR, defaultSettingsH, false, false, 'j7');
            expect(scoreStrict).toBe(10_000_000);
        });

        it('applies spanish balance penalty correctly', () => {
            const members = Array.from({length: 5}, (_, i) => ({ id: i, fullname: `s${i}`, geschlecht: 'M', hasFSP: false, spanisch: true } as unknown as Student));
            const klassen: Klasse[] = [
                { name: '05R1', typ: 'R', max: 30, targetSpan: 3, mitglieder: members }
            ];
            const spanischSettings = { ...defaultSettingsR, spanischAusgleichen: true };

            const score = calculateGlobalScore(klassen, spanischSettings, defaultSettingsH, false, false, 'j7');
            expect(score).toBe(200);
        });

        it('applies gender balance penalty correctly', () => {
            const members = [
                ...Array.from({length: 4}, (_, i) => ({ id: i, fullname: `s${i}`, geschlecht: 'M', hasFSP: false } as unknown as Student)),
                ...Array.from({length: 1}, (_, i) => ({ id: i+4, fullname: `s${i+4}`, geschlecht: 'W', hasFSP: false } as unknown as Student))
            ];
            const klassen: Klasse[] = [
                { name: '05R1', typ: 'R', max: 30, targetSpan: 0, mitglieder: members }
            ];
            const genderSettings = { ...defaultSettingsR, geschlechtAusgleichen: true };
            const score = calculateGlobalScore(klassen, genderSettings, defaultSettingsH, false, false, 'j7');
            expect(score).toBe(270);
        });

        it('applies FSP split mode penalties correctly', () => {
            const members = Array.from({length: 3}, (_, i) => ({ id: i, fullname: `s${i}`, geschlecht: 'M', hasFSP: true } as unknown as Student));
            const klassen: Klasse[] = [
                { name: '05R1', typ: 'R', max: 30, targetSpan: 0, mitglieder: members }
            ];
            const score = calculateGlobalScore(klassen, defaultSettingsR, defaultSettingsH, true, true, 'j7');
            expect(score).toBe(3000); // 0 + 1.000 + 2.000, jedes weitere Kind kostet mehr
        });

        it('applies global FSP checks for non-split mode', () => {
            const klassen: Klasse[] = [
                { name: '05H1', typ: 'H', max: 30, targetSpan: 0, mitglieder: [{ id: 1, fullname: 's1', geschlecht: 'M', hasFSP: true } as unknown as Student] },
                { name: '05H2', typ: 'H', max: 30, targetSpan: 0, mitglieder: [{ id: 2, fullname: 's2', geschlecht: 'M', hasFSP: true } as unknown as Student] }
            ];
            const score = calculateGlobalScore(klassen, defaultSettingsR, defaultSettingsH, false, false, 'j7');
            expect(score).toBe(10_001_000); // eine Klasse zu viel (10 Millionen), ein Kind ausserhalb (1.000)
        });

        it('applies separation penalty (dn1/dn2)', () => {
            const s1 = { id: 1, fullname: 'Alice', dn1: 'Bob', geschlecht: 'W', hasFSP: false } as unknown as Student;
            const s2 = { id: 2, fullname: 'Bob', geschlecht: 'M', hasFSP: false } as unknown as Student;
            const klassen: Klasse[] = [
                { name: '05R1', typ: 'R', max: 30, targetSpan: 0, mitglieder: [s1, s2] }
            ];
            const score = calculateGlobalScore(klassen, defaultSettingsR, defaultSettingsH, false, false, 'j7');
            expect(score).toBe(100_000_000);
        });

        it('applies wish bonuses', () => {
            const s1 = { id: 1, fullname: 'Alice', w1: 'Bob', schulform: 'R', geschlecht: 'W', hasFSP: false } as unknown as Student;
            const s2 = { id: 2, fullname: 'Bob', schulform: 'R', geschlecht: 'M', hasFSP: false } as unknown as Student;
            const klassen: Klasse[] = [
                { name: '05R1', typ: 'R', max: 30, targetSpan: 0, mitglieder: [s1, s2] }
            ];

            const scoreNormal = calculateGlobalScore(klassen, defaultSettingsR, defaultSettingsH, false, false, 'j7');
            expect(scoreNormal).toBe(-400);

            const settingsHoch = { ...defaultSettingsR, prioritaetWuensche: 'hoch' as const };
            const scoreHoch = calculateGlobalScore(klassen, settingsHoch, defaultSettingsH, false, false, 'j7');
            expect(scoreHoch).toBe(-3000);
        });

        it('applies profile constraints (Singklasse, Bläserklasse)', () => {
            const s1 = { id: 1, fullname: 'Alice', schulform: 'R', geschlecht: 'W', hasFSP: false, customTags: { 'Singklasse': true } } as unknown as Student;
            // Singklasse-Schülerin in 05G1 (Bläser-Klasse) → fremde Profilklasse (WRONG = 900 Millionen),
            // weicher Überlauf unter der Kapazitätsstrafe (1.000.000).
            const klassenWrong: Klasse[] = [
                { name: '05G1', typ: 'R', max: 30, targetSpan: 0, mitglieder: [s1] }
            ];
            expect(calculateGlobalScore(klassenWrong, defaultSettingsR, defaultSettingsH, false, false, 'j5')).toBe(900_000_000);

            // In einer gemischten Restklasse (05G3) günstiger (MIXED = 600 Millionen)
            const klassenMixed: Klasse[] = [
                { name: '05G3', typ: 'R', max: 30, targetSpan: 0, mitglieder: [s1] }
            ];
            expect(calculateGlobalScore(klassenMixed, defaultSettingsR, defaultSettingsH, false, false, 'j5')).toBe(600_000_000);

            // In der eigenen Klasse (05G2) keine Profil-Strafe
            const klassenOwn: Klasse[] = [
                { name: '05G2', typ: 'R', max: 30, targetSpan: 0, mitglieder: [s1] }
            ];
            expect(calculateGlobalScore(klassenOwn, defaultSettingsR, defaultSettingsH, false, false, 'j5')).toBe(0);
        });
    });

    describe('Default-Kapazität der automatisch erzeugten Klassen', () => {
        const settings = {
            prioritaetWuensche: 'ausgewogen' as const,
            strengesBkuLimit: true,
            geschlechtAusgleichen: true,
            spanischAusgleichen: true
        };
        const baseOptions = {
            settingsR: settings,
            settingsH: settings,
            fspSplitModeR: true,
            fspSplitModeH: true,
            customCapacities: {},
            scope: 'ALL' as const,
            regenerateRandom: true,
            profile: 'j7'
        };
        const mkStudent = (id: number, schulform: string, hasFSP = false): Student => ({
            id,
            nachname: `Nach${id}`,
            vorname: `Vor${id}`,
            fullname: `Nach${id} Vor${id}`,
            geschlecht: id % 2 === 0 ? 'M' : 'W',
            alteKlasse: '6a',
            w1: '', w2: '', w3: '', dn1: '', dn2: '',
            schulform,
            bku: false,
            spanisch: false,
            hasFSP,
            zugewiesenZu: null,
            isLocked: false,
            rawData: {}
        });

        it('zählt "schwebend"-Schüler weder zu R noch zu H', () => {
            // 40 R, 10 H, 50 mit ungeklärtem Zweig. nH war früher length - nR = 60.
            const students: Student[] = [];
            let id = 1;
            for (let i = 0; i < 40; i++) students.push(mkStudent(id++, 'R'));
            for (let i = 0; i < 10; i++) students.push(mkStudent(id++, 'H'));
            for (let i = 0; i < 50; i++) students.push(mkStudent(id++, 'schwebend'));

            const res = shuffleAndDistribute(students, [], { ...baseOptions, numR: 2, numH: 2 });
            const hClasses = res.klassen.filter(k => k.typ === 'H');
            // 10 H-Schüler / 2 Klassen = 5, plus 1 Puffer = 6.
            // Vor dem Fix: ceil(60/2) = 30, weil die 50 'schwebend'-Schüler mitgezählt wurden.
            expect(hClasses.map(k => k.max)).toEqual([6, 6]);
        });

        it('leitet die Kapazität aus der effektiven Last ab (FSP zählt doppelt)', () => {
            // 60 R-Schüler, davon 10 mit FSP → effektive Last 70, nicht 60.
            const students: Student[] = [];
            for (let i = 0; i < 60; i++) students.push(mkStudent(i + 1, 'R', i < 10));

            const res = shuffleAndDistribute(students, [], { ...baseOptions, numR: 2, numH: 1 });
            const rClasses = res.klassen.filter(k => k.typ === 'R');

            const totalCapacity = rClasses.reduce((sum, k) => sum + k.max, 0);
            const totalEffective = rClasses.reduce((sum, k) => sum + getEffectiveSize(k), 0);

            expect(totalEffective).toBe(70);
            // Die Summe der Kapazitäten muss die effektive Last tragen können, sonst läuft
            // JEDE Klasse in die 1.000.000er-Überlaufstrafe und überdeckt alle Wunsch-Boni.
            expect(totalCapacity).toBeGreaterThanOrEqual(totalEffective);
            expect(rClasses.filter(k => getEffectiveSize(k) > k.max).length).toBe(0);
        });
    });

});
