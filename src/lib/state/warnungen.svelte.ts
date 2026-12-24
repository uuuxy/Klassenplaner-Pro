import { MAX_BKU_PER_CLASS, type Student } from '../types';
import { domainState } from './domain.svelte';
import { findCandidates } from '../algorithm/nameResolver';
import { getEffectiveSize, musikprofil } from '../algorithm/klassen';
import { sindGetrennt } from '../algorithm/wunschstand';
import { findEmptyClasses, findeProfilkinderAmFalschenPlatz, pruefeKapazitaet } from './stats.svelte';

/**
 * Warum sitzen die beiden trotz Trennung zusammen? Null, wenn kein Grund erkennbar ist.
 *
 * Die Verteilung trennt, wo sie kann. Bleibt ein Konflikt stehen, liegt es fast immer an
 * einem dieser beiden Umstände – und beide kann nur die Lehrkraft auflösen.
 */
export function konfliktGrund(a: Student, b: Student): string | null {
    const jahrgang = domainState.selectedProfile?.id;
    const profil = musikprofil(a, jahrgang);
    if (profil && profil === musikprofil(b, jahrgang)) {
        return `Beide gehören in die ${profil}, und davon gibt es nur eine. Zum Trennen muss eines der Kinder in eine gemischte Klasse.`;
    }
    return a.isLocked && b.isLocked ? 'Beide sind in dieser Klasse fixiert.' : null;
}

/**
 * Erhebt sämtliche Hinweise zu einem Einteilungsstand in einem einzigen Durchlauf
 * über die Schülerliste.
 *
 * Bewusst eine Funktion statt vieler kleiner: Fast jede Prüfung braucht denselben
 * Namensindex und dieselben Trennungslisten. Getrennt erhoben liefe die Liste bei
 * 300 Schülern ein halbes Dutzend Mal durch.
 *
 * Liegt hier statt in der Komponente, damit die Regeln prüfbar sind.
 */
export function sammleWarnungen() {
        // Die Zweige heissen im J5-Profil anders als im J7-Profil.
        const istJ5 = domainState.selectedProfile?.id === 'j5';
        const trackNames = {
            R: istJ5 ? 'Gymnasium' : 'Realschule',
            H: istJ5 ? 'Förderklasse' : 'Hauptschule'
        };

        const separationConflicts = domainState.trennungsKonflikte.map(paar => ({ ...paar, grund: konfliktGrund(paar.s1, paar.s2) }));
        const typoWarnings: { s: Student; field: string; name: string }[] = [];
        const ambiguityWarnings: { s: Student; field: string; name: string; candidates: string[] }[] = [];
        const trackWarnings: { s: Student; field: string; name: string; targetTrack: string }[] = [];
        const contradictionWarnings: { s1: Student; s2: Student; type: 'self' | 'mutual' }[] = [];
        // Ein Wunsch auf den eigenen Namen. Die Kennzahlen ignorieren ihn seit dem
        // Orakel-Fund stillschweigend; die Tippfehler-Prüfung greift nicht, weil der
        // Name ja existiert. Ohne eigene Rubrik sähe die Lehrkraft ihn nie.
        const selbstwunschWarnings: { s: Student; field: string }[] = [];
        const overloadWarnings: { name: string; size: number; max: number; effSize: number }[] = [];
        // So gewollt, aber die Schule muss wissen, dass die Klasse größer wird als eingestellt.
        const grosseSammelklasse: typeof overloadWarnings = [];
        const ibAusserhalb: { schueler: Student; sitztIn: string; gehoertIn: string; getrenntVon: string }[] = [];
        const emptyClassWarnings: { name: string; typ: string }[] = [];
        const seenContradictions = new Set<string>();

        // 1. Namensindex – einmal im Zustand gebaut, hier nur gelesen
        const nameToStudent = domainState.schuelerNachName;

        // 2. Klassen-Über- und Unterbelegung prüfen (unabhängig von Schülern)
        domainState.klassen.forEach(k => {
            const belegung = { name: k.name, size: k.mitglieder.length, max: k.max, effSize: getEffectiveSize(k) };
            if (domainState.istUeberfuellt(k)) overloadWarnings.push(belegung);
            else if (belegung.effSize > k.max) grosseSammelklasse.push(belegung);

            if (!domainState.istSammelklasse(k)) return;
            for (const andere of domainState.klassen) {
                if (andere.typ !== k.typ || andere === k) continue;
                for (const s of andere.mitglieder) {
                    if (!s.hasFSP) continue;
                    const getrenntVon = k.mitglieder.find(m => sindGetrennt(m, s))?.fullname ?? '';
                    ibAusserhalb.push({ schueler: s, sitztIn: andere.name, gehoertIn: k.name, getrenntVon });
                }
            }
        });
        emptyClassWarnings.push(...findEmptyClasses(domainState.klassen));
        const kurse = istJ5 ? [] : domainState.klassen.filter(k => k.typ === 'R').map(k => ({
            name: k.name,
            bku: k.mitglieder.filter(m => m.bku).length,
            spanisch: k.mitglieder.filter(m => m.spanisch).length
        }));

        // 3. Alle Warnungen pro Schüler evaluieren
        domainState.rawStudentsData.forEach(s => {
            // Tippfehler (existiert nicht in allNamesInList)
            if (s.w1 && !domainState.allNamesInList.has(s.w1.toLowerCase())) typoWarnings.push({ s, field: 'Erstwunsch (W1)', name: s.w1 });
            if (s.w2 && !domainState.allNamesInList.has(s.w2.toLowerCase())) typoWarnings.push({ s, field: 'Zweitwunsch (W2)', name: s.w2 });
            if (s.w3 && !domainState.allNamesInList.has(s.w3.toLowerCase())) typoWarnings.push({ s, field: 'Drittwunsch (W3)', name: s.w3 });
            if (s.dn1 && !domainState.allNamesInList.has(s.dn1.toLowerCase())) typoWarnings.push({ s, field: 'Trennung (T1)', name: s.dn1 });
            if (s.dn2 && !domainState.allNamesInList.has(s.dn2.toLowerCase())) typoWarnings.push({ s, field: 'Trennung (T2)', name: s.dn2 });

            // Mehrdeutigkeiten & Falscher Schulzweig
            const checkAmbiguityAndTrack = (wishName: string, field: string) => {
                if (!wishName) return;
                const lower = wishName.toLowerCase();
                if (!domainState.allNamesInList.has(lower)) {
                    const cands = findCandidates(lower, domainState.rawStudentsData);
                    if (cands.length > 1) {
                        ambiguityWarnings.push({ s, field, name: wishName, candidates: cands.map(c => c.fullname) });
                    }
                } else {
                    const targets = nameToStudent.get(lower) || [];
                    const hasSameTrack = targets.some(t => t.schulform === s.schulform);
                    if (!hasSameTrack && targets.length > 0) {
                        const target = targets[0];
                        if (s.schulform === 'schwebend' || target.schulform === 'schwebend') {
                            // Bypass: Kein Schulzweig-Konflikt, wenn ein Schüler 'schwebend' ist
                        } else {
                            trackWarnings.push({ s, field, name: wishName, targetTrack: target.schulform === 'R' ? trackNames.R : trackNames.H });
                        }
                    }
                }
            };
            checkAmbiguityAndTrack(s.w1, 'Erstwunsch (W1)');
            checkAmbiguityAndTrack(s.w2, 'Zweitwunsch (W2)');
            checkAmbiguityAndTrack(s.w3 || '', 'Drittwunsch (W3)');

            const checkAmbiguityOnly = (wishName: string, field: string) => {
                if (!wishName) return;
                const lower = wishName.toLowerCase();
                if (!domainState.allNamesInList.has(lower)) {
                    const cands = findCandidates(lower, domainState.rawStudentsData);
                    if (cands.length > 1) {
                        ambiguityWarnings.push({ s, field, name: wishName, candidates: cands.map(c => c.fullname) });
                    }
                }
            };
            checkAmbiguityOnly(s.dn1, 'Trennung (T1)');
            checkAmbiguityOnly(s.dn2, 'Trennung (T2)');

            // Widersprüche
            const separations = domainState.getSeparations(s).map(t => t.toLowerCase());

            // Partner im eigenen Zweig bevorzugen, sonst den ersten Namensträger.
            // Nutzt den bereits vorhandenen derived Index statt eines lokalen Aufbaus.
            const findePartner = (lower: string) =>
                domainState.studentByFormAndLowerName.get(s.schulform + '|' + lower)
                ?? (nameToStudent.get(lower) ?? [])[0];

            const checkContradiction = (wishName: string) => {
                if (!wishName) return;
                const lower = wishName.toLowerCase();
                const partner = findePartner(lower);

                if (separations.includes(lower) && partner) {
                    const key = [s.id, partner.id].sort((a,b) => a-b).join('-');
                    if (!seenContradictions.has(key)) {
                        seenContradictions.add(key);
                        contradictionWarnings.push({ s1: s, s2: partner, type: 'self' });
                    }
                }

                if (partner && domainState.getSeparations(partner).some(t => t.toLowerCase() === s.fullname.toLowerCase())) {
                    const key = [s.id, partner.id].sort((a,b) => a-b).join('-');
                    if (!seenContradictions.has(key)) {
                        seenContradictions.add(key);
                        contradictionWarnings.push({ s1: s, s2: partner, type: 'mutual' });
                    }
                }
            };
            checkContradiction(s.w1);
            checkContradiction(s.w2);
            if (s.w3) checkContradiction(s.w3);

            // Selbstwunsch – vermutlich in die falsche Spalte gerutscht oder ein
            // Namensvetter gemeint. Gleichnamige im selben Zweig sind selten, also
            // reicht der Namensvergleich; die Lehrkraft entscheidet.
            const eigenerName = s.fullname.toLowerCase();
            ([[s.w1, 'Erstwunsch (W1)'], [s.w2, 'Zweitwunsch (W2)'], [s.w3, 'Drittwunsch (W3)']] as const)
                .forEach(([wunsch, field]) => {
                    if (wunsch && wunsch.toLowerCase() === eigenerName) selbstwunschWarnings.push({ s, field });
                });
        });

        return {
            separationConflicts,
            typoWarnings,
            ambiguityWarnings,
            trackWarnings,
            contradictionWarnings,
            selbstwunschWarnings,
            overloadWarnings,
            grosseSammelklasse,
            ibAusserhalb,
            emptyClassWarnings,
            // Bekenntnisunterricht und Spanisch gibt es nur am oberen Zweig von Jahrgang 7.
            bkuUeberlast: kurse.filter(k => k.bku > MAX_BKU_PER_CLASS).map(k => ({ name: k.name, anzahl: k.bku })),
            spanischSpanne: kurse.length > 0 ? Math.max(...kurse.map(k => k.spanisch)) - Math.min(...kurse.map(k => k.spanisch)) : 0,
            profilWarnungen: findeProfilkinderAmFalschenPlatz(domainState.klassen, domainState.selectedProfile?.id),
            kapazitaetsbedarf: pruefeKapazitaet(domainState.klassen, domainState.rawStudentsData, trackNames, domainState.istSammelklasse),
            // Schüler ohne geklärten Zweig und solche, deren Geschlecht mangels
            // Spalte aus dem Vornamen geraten wurde. Beides fliesst in die
            // Verteilung ein und gehört deshalb sichtbar gemacht.
            // Nicht nach `statusUngeklaert` fragen: Das merkt sich nur, wie es in der Liste stand, und
            // der Hinweis bliebe stehen, nachdem jemand den Zweig eingetragen hat.
            schwebendStudents: domainState.rawStudentsData.filter(s => s.schulform === 'schwebend'),
            geratenesGeschlecht: domainState.rawStudentsData.filter(s => s.geschlechtGeraten)
        };
}
