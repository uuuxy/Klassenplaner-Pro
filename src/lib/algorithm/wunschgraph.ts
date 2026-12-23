import type { Student } from '../types';
import { getFromMap } from './namensIndex';

/**
 * Auswertung des Wunschgeflechts: geschlossene Ketten finden und die Schüler so
 * ordnen, dass Wunschempfänger vor ihren Wünschenden zugewiesen werden.
 */

export function findCyclesInSubset(students: Student[], studentMap: Map<string, Student[]>): Student[][] {
    const visited = new Set<number>();
    const cycles: Student[][] = [];

    students.forEach(startStudent => {
        if (visited.has(startStudent.id)) return;

        const path: Student[] = [];
        const pathSet = new Set<number>();
        let current: Student | undefined = startStudent;

        while (current && !visited.has(current.id)) {
            if (pathSet.has(current.id)) {
                const cycleStartIndex = path.findIndex(x => x.id === current!.id);
                const cycle = path.slice(cycleStartIndex);
                if (cycle.length >= 2) {
                    cycles.push(cycle);
                }
                break;
            }

            path.push(current);
            pathSet.add(current.id);
            
            const nextName: string | undefined = current.w1;
            if (nextName) {
                current = getFromMap(studentMap, nextName, startStudent.schulform) || undefined;
            } else {
                current = undefined;
            }
        }

        path.forEach(s => visited.add(s.id));
    });

    return cycles;
}

export function sortByWishDependenciesInSubset(students: Student[], studentMap: Map<string, Student[]>): Student[] {
    // K3-Fix: Iterative post-order DFS statt rekursiver Variante, um Stack Overflows
    // bei langen Wunschketten (300+ Schüler) zu vermeiden.
    const visited = new Set<number>();
    const result: Student[] = [];

    const getWishTargets = (s: Student): Student[] => {
        const targets: Student[] = [];
        if (s.w1) { const t = getFromMap(studentMap, s.w1, s.schulform); if (t) targets.push(t); }
        if (s.w2) { const t = getFromMap(studentMap, s.w2, s.schulform); if (t) targets.push(t); }
        if (s.w3) { const t = getFromMap(studentMap, s.w3, s.schulform); if (t) targets.push(t); }
        return targets;
    };

    for (const start of students) {
        if (visited.has(start.id)) continue;

        // Stack enthält Frames: { s, targets, nextIdx }.
        // nextIdx zeigt auf den nächsten zu besuchenden Target-Index.
        // Wenn alle Targets verarbeitet sind, wird s zum Ergebnis hinzugefügt (Post-Order).
        const stack: Array<{ s: Student; targets: Student[]; nextIdx: number }> = [];
        const inStack = new Set<number>(); // verhindert Zyklen (wie "temp" vorher)

        stack.push({ s: start, targets: getWishTargets(start), nextIdx: 0 });
        inStack.add(start.id);

        while (stack.length > 0) {
            const frame = stack[stack.length - 1];

            if (visited.has(frame.s.id)) {
                stack.pop();
                continue;
            }

            // Nächsten noch nicht besuchten Target suchen
            let pushedChild = false;
            while (frame.nextIdx < frame.targets.length) {
                const t = frame.targets[frame.nextIdx++];
                if (visited.has(t.id) || inStack.has(t.id)) continue;
                inStack.add(t.id);
                stack.push({ s: t, targets: getWishTargets(t), nextIdx: 0 });
                pushedChild = true;
                break;
            }

            if (!pushedChild) {
                // Alle Targets abgearbeitet → Post-Order: Node zum Ergebnis hinzufügen
                stack.pop();
                inStack.delete(frame.s.id);
                visited.add(frame.s.id);
                result.push(frame.s);
            }
        }
    }

    return result;
}
