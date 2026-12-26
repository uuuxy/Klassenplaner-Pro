import { describe, test } from 'vitest';
import { calculateGlobalScore } from '../src/lib/algorithm/bewertung';
import type { Klasse, Student } from '../src/lib/types';

describe('calculateGlobalScore benchmark', () => {
  // Generate a bunch of classes and students to make the benchmark meaningful
  const settings = {
    prioritaetWuensche: 'ausgewogen' as const,
    strengesBkuLimit: false,
    geschlechtAusgleichen: false,
    spanischAusgleichen: false
  };

  const generateStudents = (num: number, className: string): Student[] => {
    return Array.from({ length: num }, (_, i) => ({
      fullname: `Student ${className} ${i}`,
      schulform: 'R',
      dn1: i % 2 === 0 ? `Student ${className} ${(i + 1) % num}` : null, // 50% have dn1
      dn2: i % 3 === 0 ? `Student ${className} ${(i + 2) % num}` : null, // 33% have dn2
      w1: i % 2 === 0 ? `Student ${className} ${(i + 3) % num}` : null, // 50% have w1
      w2: i % 3 === 0 ? `Student ${className} ${(i + 4) % num}` : null, // 33% have w2
      bku: i % 10 === 0,
      hasFSP: i % 15 === 0,
      geschlecht: i % 2 === 0 ? 'm' : 'w',
    })) as unknown as Student[];
  };

  // Bump the number of classes and students up!
  const klassen: Klasse[] = Array.from({ length: 30 }, (_, i) => ({
    name: `Klasse ${i}`,
    typ: 'R',
    max: 30,
    targetSpan: 1,
    mitglieder: generateStudents(30, `Klasse ${i}`)
  }));

  test('30 classes, 30 students each', async ({ bench }) => {
    await bench('calculateGlobalScore', () => {
      calculateGlobalScore(klassen, settings, settings, false);
    }).run();
  });
});
