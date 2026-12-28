import { secureRandom } from '../utils/mathUtils';
import { nachSchluessel } from '../utils/reihenfolge';
import type { Student, Klasse, SchoolFormSettings } from '../types';
import { MAX_BKU_PER_CLASS } from '../types';
import { addToMap, getFromMap } from './namensIndex';
import { getEffectiveSize, hatSammelklasse, istSammelklasse, musikprofil, platzbedarf, profilKlassenRolle } from './klassen';
import { scoreKlasseForStudent, calculateGlobalScore, erstelleRahmen } from './bewertung';
import { nachoptimiere } from './nachoptimierung';
import { findCyclesInSubset, sortByWishDependenciesInSubset } from './wunschgraph';
import { baueKlassenGeruest } from './klassenGeruest';

/**
 * Ablaufsteuerung der Einteilung: ein einzelner Verteilungsdurchlauf und der
 * Monte-Carlo-Rahmen darüber.
 *
 * Wie eine Klasse für einen Schüler bewertet wird, steht in bewertung.ts, die
 * Auswertung des Wunschgeflechts in wunschgraph.ts und das Verbessern des besten
 * Ergebnisses in nachoptimierung.ts.
 */

/** Anzahl unabhängiger Zufallsstarts vor der Nachoptimierung. */
const MONTE_CARLO_PASSES = 80;

/**
 * Jahrgang 5: Musikkinder und die IB-Kinder der Förderstufe zuerst. Für sie kommt im Grunde
 * nur eine Klasse in Frage; kämen sie später dran, wäre sie schon voll.
 */
function ortsgebundeneZuerst(a: Student, b: Student): number {
    const gebunden = (s: Student) => Number(musikprofil(s, 'j5') !== null || (s.schulform === 'H' && s.hasFSP));
    return gebunden(b) - gebunden(a);
}

function runSinglePass(
    scope: 'ALL' | 'R' | 'H',
    targetKlassenArray: Klasse[],
    rawStudentsData: Student[],
    settingsR: SchoolFormSettings,
    settingsH: SchoolFormSettings,
    fspSplitModeR: boolean,
    fspSplitModeH: boolean,
    forceNewRandom: boolean,
    profile: string = 'j7',
    grundschuleGroups: Map<string, number> = new Map()
): { klassen: Klasse[], students: Student[] } {
    let inScope = (s: Student) => scope === 'ALL' || (scope === 'R' ? s.schulform === 'R' : s.schulform === 'H');

    // Clone all students to perform silent, in-memory assignment
    const studentsClone: Student[] = rawStudentsData.map(s => ({
        ...s
    }));

    // Map to quickly find cloned students
    const studentMap = new Map<number, Student>();
    const nameMap = new Map<string, Student[]>();
    studentsClone.forEach(s => {
        studentMap.set(s.id, s);
        addToMap(nameMap, s);
    });

    // Clone target classes
    const klassenClone: Klasse[] = targetKlassenArray.map(k => ({
        ...k,
        mitglieder: []
    }));

    const klassenMap = new Map<string, Klasse>();
    klassenClone.forEach(k => klassenMap.set(k.name, k));

    // Separate locked and unlocked students, and place out-of-scope students
    let lockedStudents: Student[] = [];
    let unlockedStudents: Student[] = [];

    studentsClone.forEach(s => {
        if (inScope(s)) {
            if (s.isLocked && s.zugewiesenZu) {
                lockedStudents.push(s);
            } else {
                s.zugewiesenZu = null;
                unlockedStudents.push(s);
            }
        } else {
            // Out of scope students remain exactly as they were
            if (s.zugewiesenZu) {
                const k = klassenMap.get(s.zugewiesenZu);
                if (k) {
                    k.mitglieder.push(s);
                }
            }
        }
    });

    // Filter locked students whose class doesn't exist anymore
    lockedStudents = lockedStudents.filter(s => {
        const k = klassenMap.get(s.zugewiesenZu!);
        if (!k) {
            s.isLocked = false;
            s.zugewiesenZu = null;
            unlockedStudents.push(s);
            return false;
        }
        return true;
    });

    // Place locked students in their classes
    lockedStudents.forEach(s => {
        const k = klassenMap.get(s.zugewiesenZu!);
        if (k) {
            k.mitglieder.push(s);
        }
    });

    const getMutualCount = (s: Student) => {
        let count = 0;
        const sNameLower = s.fullname.toLowerCase();

        [s.w1, s.w2, s.w3].forEach(wish => {
            if (!wish) return;
            const target = getFromMap(nameMap, wish, s.schulform);
            if (target && target.id !== s.id) {
                const targetWishes = [target.w1, target.w2, target.w3].filter(x => x).map(x => x!.toLowerCase());
                if (targetWishes.includes(sNameLower)) count++;
            }
        });

        return count;
    };

    let unlockedWrappers = unlockedStudents.map(s => ({
        s,
        mutual: getMutualCount(s) > 0 ? 1 : 0,
        rnd: secureRandom()
    }));

    unlockedWrappers.sort((a, b) => {
        if (a.mutual !== b.mutual) return b.mutual - a.mutual;
        return a.rnd - b.rnd;
    });
    
    unlockedStudents = unlockedWrappers.map(w => w.s);

    // FSP class logic for Hauptschule and Realschule
    let designatedHFspClass = '';
    let designatedRFspClass = '';
    if (profile === 'j5') {
        designatedHFspClass = klassenClone.find(k => istSammelklasse(k, profile, fspSplitModeH))?.name ?? '';
    } else {
        if (!fspSplitModeR) {
            const designatedR = klassenClone.find(k => k.typ === 'R' && k.mitglieder.some(m => m.hasFSP))?.name;
            if (designatedR) designatedRFspClass = designatedR;
        }
        if (!fspSplitModeH) {
            const designatedH = klassenClone.find(k => k.typ === 'H' && k.mitglieder.some(m => m.hasFSP))?.name;
            if (designatedH) designatedHFspClass = designatedH;
        }
        for (let k of klassenClone) {
            if (k.typ === 'H' && k.mitglieder.some(m => m.hasFSP) && !designatedHFspClass) {
                designatedHFspClass = k.name;
            }
            if (k.typ === 'R' && k.mitglieder.some(m => m.hasFSP) && !designatedRFspClass) {
                designatedRFspClass = k.name;
            }
        }
    }

    // --- Phase 1: Cycle wish detection and group assignment ---
    const cycles = findCyclesInSubset(unlockedStudents, nameMap);
    cycles.sort((a, b) => b.length - a.length);

    cycles.forEach(cycle => {
        if (cycle.some(s => s.zugewiesenZu)) return;

        // J5: Eine Wunschkette wird nur dann als unteilbarer Block gesetzt, wenn alle
        // Beteiligten in dieselbe Profilklasse gehören.
        //
        // Sonst gewinnt der Freundschaftswunsch gegen die Profilzuordnung: Wünscht sich
        // ein Bläserkind seinen Grundschulfreund, der kein Instrument spielt, wanderte
        // bisher die ganze Kette in eine gemischte Klasse - das Bläserkind also aus
        // seiner Bläserklasse heraus. Eine Bläserklasse ist aber ein ganzer
        // Klassenverband mit Instrumentalunterricht, kein Merkmal einzelner Kinder;
        // die Zuordnung wiegt schwerer als der Wunsch.
        //
        // Aufgelöst heisst nicht verworfen: Die Kinder werden in Phase 2 einzeln
        // bewertet, wo die Wunsch-Boni weiterhin gelten. Wer zusammen kann, kommt
        // zusammen - nur eben nicht auf Kosten der Profilklasse.
        const eigenes = musikprofil(cycle[0], profile);
        if (cycle.some(s => musikprofil(s, profile) !== eigenes)) return;

        const firstForm = cycle[0].schulform;
        let targetKlassen = klassenClone.filter(k => k.typ === firstForm);
        targetKlassen = targetKlassen.sort((a, b) => getEffectiveSize(a) - getEffectiveSize(b));

        const hasAnyFsp = cycle.some(s => s.hasFSP);

        // Ketten ohne Musikprofil weichen erst in die Musikklassen aus, wenn sonst nichts frei ist,
        // und Ketten ohne IB-Kind erst dann in die Sammelklasse.
        if (!eigenes) {
            const vorbehalten = (k: Klasse) => Number(
                profilKlassenRolle(k, profile) !== null || (!hasAnyFsp && istSammelklasse(k, profile, fspSplitModeH))
            );
            targetKlassen.sort((a, b) => vorbehalten(a) - vorbehalten(b));
        }

        // In der Förderstufe kommt für ein IB-Kind nur die Sammelklasse in Frage. Passen seine Freunde
        // dort nicht mehr hinein, löst sich die Kette auf, statt es mitzuziehen.
        const nurSammelklasse = hasAnyFsp && hatSammelklasse(firstForm, profile, fspSplitModeH);
        if (nurSammelklasse) targetKlassen = targetKlassen.filter(k => istSammelklasse(k, profile, fspSplitModeH));

        const designatedForForm = firstForm === 'H' ? designatedHFspClass : designatedRFspClass;
        const isSplitActive = firstForm === 'H' ? fspSplitModeH : fspSplitModeR;
        if (!isSplitActive && hasAnyFsp && designatedForForm) {
            targetKlassen.sort((a, b) => {
                if (a.name === designatedForForm) return -1;
                if (b.name === designatedForForm) return 1;
                return 0;
            });
        }

        for (let k of targetKlassen) {
            const bypassCapacity = nurSammelklasse && cycle.every(s => s.hasFSP);

            let addedSize = cycle.reduce((sum, s) => sum + platzbedarf(s), 0);
            // Die Zyklus-Phase durfte die Kapazität früher um bis zu 2 überschreiten, um
            // Wunschgruppen zusammenzuhalten. Das erzeugte reproduzierbar überfüllte Klassen –
            // eine harte Randbedingung, die für die Schule nicht verhandelbar ist. Passt die
            // Gruppe nirgends komplett hin, landet sie in Phase 2 und wird dort einzeln
            // platziert; die Wunsch-Boni halten sie dabei weiterhin bevorzugt zusammen.
            // Ausnahme bleiben die IB-Kinder in der Sammelklasse (bypassCapacity).
            if (bypassCapacity || getEffectiveSize(k) + addedSize <= k.max) {
                if (eigenes && eigenes !== profilKlassenRolle(k, profile)) continue;

                let hasTrennung = false;

                const cycleLower = cycle.map(s => ({
                    fullname: s.fullname.toLowerCase(),
                    dn1: s.dn1 ? s.dn1.toLowerCase() : '',
                    dn2: s.dn2 ? s.dn2.toLowerCase() : ''
                }));

                for (const s of cycleLower) {
                    for (let i = 0; i < k.mitglieder.length; i++) {
                        const m = k.mitglieder[i];
                        const mFullnameLower = m.fullname.toLowerCase();
                        if ((s.dn1 && s.dn1 === mFullnameLower) || (s.dn2 && s.dn2 === mFullnameLower)) {
                            hasTrennung = true;
                            break;
                        }
                        const mDn1 = m.dn1 ? m.dn1.toLowerCase() : '';
                        if (mDn1 && mDn1 === s.fullname) {
                            hasTrennung = true;
                            break;
                        }
                        const mDn2 = m.dn2 ? m.dn2.toLowerCase() : '';
                        if (mDn2 && mDn2 === s.fullname) {
                            hasTrennung = true;
                            break;
                        }
                    }
                    if (hasTrennung) break;
                }

                if (!hasTrennung) {
                    for (let i = 0; i < cycleLower.length; i++) {
                        const s1 = cycleLower[i];
                        for (let j = i + 1; j < cycleLower.length; j++) {
                            const s2 = cycleLower[j];
                            if ((s1.dn1 && s1.dn1 === s2.fullname) || (s1.dn2 && s1.dn2 === s2.fullname)) {
                                hasTrennung = true;
                                break;
                            }
                            if ((s2.dn1 && s2.dn1 === s1.fullname) || (s2.dn2 && s2.dn2 === s1.fullname)) {
                                hasTrennung = true;
                                break;
                            }
                        }
                        if (hasTrennung) break;
                    }
                }

                if (hasTrennung) continue;

                let bkuCountKlasse = k.mitglieder.filter(m => m.bku).length;
                let addedBku = cycle.filter(s => s.bku).length;
                const settings = firstForm === 'R' ? settingsR : settingsH;
                let maxBku = settings.strengesBkuLimit ? MAX_BKU_PER_CLASS : 99;

                if (k.typ !== 'R' || bkuCountKlasse + addedBku <= maxBku) {
                    cycle.forEach(s => {
                        k.mitglieder.push(s);
                        s.zugewiesenZu = k.name;
                    });
                    const isSplitActive = firstForm === 'H' ? fspSplitModeH : fspSplitModeR;
                    const hasAnyFspForReal = cycle.some(s => s.hasFSP);
                    if (!isSplitActive && hasAnyFspForReal) {
                        if (firstForm === 'H' && !designatedHFspClass) designatedHFspClass = k.name;
                        if (firstForm === 'R' && !designatedRFspClass) designatedRFspClass = k.name;
                    }
                    break;
                }
            }
        }
    });

    // --- Phase 2: Individual assignment ---
    let remainingStudents = unlockedStudents.filter(s => !s.zugewiesenZu);
    remainingStudents = sortByWishDependenciesInSubset(remainingStudents, nameMap);
    
    if (profile === 'j5') {
        remainingStudents.sort(ortsgebundeneZuerst);
    }

    remainingStudents.forEach(s => {
        if (!s.zugewiesenZu) {
            let targetKlassen = klassenClone.filter(k => k.typ === s.schulform);
            let bestKlasse: Klasse | null = null;
            let minScore = Infinity;

            for (let k of targetKlassen) {
                const settings = s.schulform === 'R' ? settingsR : settingsH;
                const designated = s.schulform === 'H' ? designatedHFspClass : designatedRFspClass;
                let sc = scoreKlasseForStudent(s, k, designated, settings, fspSplitModeR, fspSplitModeH, nameMap, profile, grundschuleGroups);
                if (sc < minScore) {
                    minScore = sc;
                    bestKlasse = k;
                }
            }

            if (!bestKlasse && targetKlassen.length > 0) {
                bestKlasse = targetKlassen.sort((a, b) => getEffectiveSize(a) - getEffectiveSize(b))[0];
            }

            if (bestKlasse) {
                bestKlasse.mitglieder.push(s);
                s.zugewiesenZu = bestKlasse.name;
                if (s.hasFSP) {
                    if (s.schulform === 'H' && !designatedHFspClass) designatedHFspClass = bestKlasse.name;
                    if (s.schulform === 'R' && !designatedRFspClass) designatedRFspClass = bestKlasse.name;
                }
            }
        }
    });

    return { klassen: klassenClone, students: studentsClone };
}

export function shuffleAndDistribute(
    rawStudentsData: Student[],
    currentKlassen: Klasse[],
    options: {
        numR: number;
        numH: number;
        settingsR: SchoolFormSettings;
        settingsH: SchoolFormSettings;
        fspSplitModeR: boolean;
        fspSplitModeH: boolean;
        customCapacities: Record<string, number>;
        scope: 'ALL' | 'R' | 'H';
        regenerateRandom: boolean;
        profile?: string;
        defaultMaxGym?: number;
        defaultMaxFoe?: number;
    }
): { klassen: Klasse[], students: Student[] } {
    const { numR, numH, settingsR, settingsH, fspSplitModeR, fspSplitModeH, customCapacities, scope, regenerateRandom, profile = 'j7', defaultMaxGym, defaultMaxFoe } = options;

    // K2-Fix: Sichere Divisoren gegen korrupte localStorage-Daten (numR/numH = 0 → Infinity).
    const safeNumR = Math.max(1, numR);
    const safeNumH = Math.max(1, numH);

    // Kapazitäts-Fix: Die Default-Kapazität muss aus der EFFEKTIVEN Last abgeleitet werden
    // (FSP zählt doppelt, siehe getEffectiveSize), sonst ist die Summe aller k.max
    // systematisch kleiner als die effektive Belegung und jede Klasse läuft garantiert in
    // die 1.000.000er-Überlaufstrafe – die Wunsch-Boni (max. 20.000) werden dadurch
    // vollständig überdeckt und die Verteilung optimiert nur noch den Overflow.
    // Ausserdem: 'schwebend' (Zweig ungeklärt) ist WEDER R NOCH H und darf nH nicht aufblähen.
    // Das Gerüst selbst baut klassenGeruest.ts – dieselbe Quelle nutzt der
    // DomainState beim Neuaufbau nach einer Änderung der Klassenzahl.
    const geruestEingaben = {
        profileId: profile,
        numR: safeNumR,
        numH: safeNumH,
        schueler: rawStudentsData,
        customCapacities,
        defaultMaxGym,
        defaultMaxFoe
    };

    let targetKlassenArray = [...currentKlassen];

    if (scope === 'ALL' || scope === 'R') {
        targetKlassenArray = targetKlassenArray.filter(k => k.typ !== 'R');
        targetKlassenArray.push(...baueKlassenGeruest(geruestEingaben, 'R'));
    }

    if (scope === 'ALL' || scope === 'H') {
        targetKlassenArray = targetKlassenArray.filter(k => k.typ !== 'H');
        targetKlassenArray.push(...baueKlassenGeruest(geruestEingaben, 'H'));
    }


    targetKlassenArray.sort(nachSchluessel);

    const rahmen = erstelleRahmen(rawStudentsData, { settingsR, settingsH, fspSplitModeR, fspSplitModeH, profile });
    const { grundschuleGroups, nameMap } = rahmen;

    // Monte-Carlo-Suche: unabhängige Zufallsstarts, der beste gewinnt.
    let bestScore = Infinity;
    let bestResult: { klassen: Klasse[], students: Student[] } | null = null;

    for (let i = 0; i < MONTE_CARLO_PASSES; i++) {
        const forceNewRandom = regenerateRandom || (i > 0);
        const result = runSinglePass(scope, targetKlassenArray, rawStudentsData, settingsR, settingsH, fspSplitModeR, fspSplitModeH, forceNewRandom, profile, grundschuleGroups);
        const score = calculateGlobalScore(result.klassen, settingsR, settingsH, fspSplitModeR, fspSplitModeH, profile, grundschuleGroups, nameMap);

        if (score < bestScore) {
            bestScore = score;
            bestResult = result;
        }
    }

    if (bestResult) {
        // Nur die Klassen, die neu gewürfelt werden: Der andere Zweig ist oft schon von Hand
        // nachgebessert, und "Neu würfeln" verspricht, ihn in Ruhe zu lassen.
        const imZweig = bestResult.klassen.filter(k => scope === 'ALL' || k.typ === scope);
        nachoptimiere(imZweig, rahmen);
    }

    return bestResult || { klassen: currentKlassen, students: rawStudentsData };
}

export function assignUnassignedWithScoring(
    unassigned: Student[],
    klassen: Klasse[],
    settingsR: SchoolFormSettings,
    settingsH: SchoolFormSettings,
    fspSplitModeR: boolean,
    fspSplitModeH: boolean,
    profile: string = 'j7'
): void {
    let designatedHFspClass = '';
    let designatedRFspClass = '';
    if (profile === 'j5') {
        designatedHFspClass = klassen.find(k => istSammelklasse(k, profile, fspSplitModeH))?.name ?? '';
    } else {
        if (!fspSplitModeH) {
            const hClass = klassen.find(k => k.typ === 'H' && k.mitglieder.some(m => m.hasFSP));
            if (hClass) designatedHFspClass = hClass.name;
        }
        if (!fspSplitModeR) {
            const rClass = klassen.find(k => k.typ === 'R' && k.mitglieder.some(m => m.hasFSP));
            if (rClass) designatedRFspClass = rClass.name;
        }
    }

    const nameMap = new Map<string, Student[]>();
    klassen.forEach(k => {
        k.mitglieder.forEach(m => {
            addToMap(nameMap, m);
        });
    });
    unassigned.forEach(s => {
        addToMap(nameMap, s);
    });

    const grundschuleGroups = new Map<string, number>();
    // For assignUnassignedWithScoring we need to compute from all students (in classes + unassigned)
    klassen.forEach(k => k.mitglieder.forEach(s => {
        if (s.grundschule) {
            const key = s.schulform + '_' + s.grundschule;
            grundschuleGroups.set(key, (grundschuleGroups.get(key) || 0) + 1);
        }
    }));
    unassigned.forEach(s => {
        if (s.grundschule) {
            const key = s.schulform + '_' + s.grundschule;
            grundschuleGroups.set(key, (grundschuleGroups.get(key) || 0) + 1);
        }
    });

    const sortedUnassigned = [...unassigned];
    if (profile === 'j5') {
        sortedUnassigned.sort(ortsgebundeneZuerst);
    }

    sortedUnassigned.forEach(s => {
        if (!s.zugewiesenZu) {
            let targetKlassen = klassen.filter(k => k.typ === s.schulform);
            let bestKlasse: Klasse | null = null;
            let minScore = Infinity;

            for (let k of targetKlassen) {
                const settings = s.schulform === 'R' ? settingsR : settingsH;
                let designated = s.schulform === 'H' ? designatedHFspClass : designatedRFspClass;
                let sc = scoreKlasseForStudent(s, k, designated, settings, fspSplitModeR, fspSplitModeH, nameMap, profile, grundschuleGroups);
                if (sc < minScore) {
                    minScore = sc;
                    bestKlasse = k;
                }
            }

            if (!bestKlasse && targetKlassen.length > 0) {
                bestKlasse = targetKlassen.sort((a, b) => getEffectiveSize(a) - getEffectiveSize(b))[0];
            }

            if (bestKlasse) {
                bestKlasse.mitglieder.push(s);
                s.zugewiesenZu = bestKlasse.name;
                const isSplitActive = s.schulform === 'R' ? fspSplitModeR : fspSplitModeH;
                if (!isSplitActive && s.hasFSP) {
                    if (s.schulform === 'H' && !designatedHFspClass) designatedHFspClass = bestKlasse.name;
                    if (s.schulform === 'R' && !designatedRFspClass) designatedRFspClass = bestKlasse.name;
                }
            }
        }
    });
}
