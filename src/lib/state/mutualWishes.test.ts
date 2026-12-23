import { describe, it, expect } from 'vitest';
import { DomainState } from './domain.svelte';
import type { Student } from '../types';

function mk(id: number, name: string, opts: Partial<Student> = {}): Student {
    return {
        id, nachname: name, vorname: `V${id}`, fullname: name,
        geschlecht: 'M', alteKlasse: '6a',
        w1: '', w2: '', w3: '', dn1: '', dn2: '',
        schulform: 'R', bku: false, spanisch: false, hasFSP: false,
        zugewiesenZu: null, isLocked: false, rawData: {}, ...opts
    };
}

/** Die ursprüngliche O(n)-Implementierung als Referenz für den Äquivalenzvergleich. */
function referenz(student: Student, alle: Student[]): string[] {
    const myWishes = [student.w1, student.w2, student.w3].filter(x => x).map(x => x!.toLowerCase());
    if (myWishes.length === 0) return [];
    const mutual: string[] = [];
    alle.forEach(p => {
        if (p.id === student.id || p.schulform !== student.schulform) return;
        const theirWishes = [p.w1, p.w2, p.w3].filter(x => x).map(x => x!.toLowerCase());
        if (myWishes.includes(p.fullname.toLowerCase()) && theirWishes.includes(student.fullname.toLowerCase())) {
            mutual.push(p.fullname);
        }
    });
    return mutual;
}

describe('getMutualWishes', () => {
    it('erkennt einen gegenseitigen Wunsch', () => {
        const st = new DomainState();
        st.rawStudentsData = [
            mk(1, 'Anna', { w1: 'Bea' }),
            mk(2, 'Bea', { w1: 'Anna' })
        ];
        expect(st.getMutualWishes(st.rawStudentsData[0])).toEqual(['Bea']);
        expect(st.getMutualWishes(st.rawStudentsData[1])).toEqual(['Anna']);
    });

    it('erkennt einseitige Wünsche NICHT als gegenseitig', () => {
        const st = new DomainState();
        st.rawStudentsData = [
            mk(1, 'Anna', { w1: 'Bea' }),
            mk(2, 'Bea', { w1: 'Cem' }),
            mk(3, 'Cem')
        ];
        expect(st.getMutualWishes(st.rawStudentsData[0])).toEqual([]);
    });

    it('ignoriert gegenseitige Wünsche über Zweiggrenzen hinweg', () => {
        const st = new DomainState();
        st.rawStudentsData = [
            mk(1, 'Anna', { w1: 'Bea' }),
            mk(2, 'Bea', { w1: 'Anna', schulform: 'H' })
        ];
        expect(st.getMutualWishes(st.rawStudentsData[0])).toEqual([]);
    });

    it('findet Gegenseitigkeit auch über W2 und W3', () => {
        const st = new DomainState();
        st.rawStudentsData = [
            mk(1, 'Anna', { w3: 'Bea' }),
            mk(2, 'Bea', { w2: 'Anna' })
        ];
        expect(st.getMutualWishes(st.rawStudentsData[0])).toEqual(['Bea']);
    });

    it('liefert dieselben Ergebnisse wie die frühere Implementierung', () => {
        const namen = ['Anna', 'Bea', 'Cem', 'Dana', 'Emil', 'Fritz', 'Gina', 'Hans'];
        const alle: Student[] = namen.map((n, i) =>
            mk(i + 1, n, { schulform: i % 3 === 0 ? 'H' : 'R' })
        );
        // Wunschgeflecht mit gegenseitigen, einseitigen und Zweig-übergreifenden Fällen
        alle.forEach((s, i) => {
            s.w1 = namen[(i + 1) % namen.length];
            s.w2 = namen[(i + 3) % namen.length];
            if (i % 2 === 0) s.w3 = namen[(i + 5) % namen.length];
        });

        const st = new DomainState();
        st.rawStudentsData = alle;

        for (const s of alle) {
            expect(
                st.getMutualWishes(s).slice().sort(),
                `Abweichung bei ${s.fullname}`
            ).toEqual(referenz(s, alle).slice().sort());
        }
    });

    it('kommt mit Namensdubletten im selben Zweig zurecht', () => {
        const st = new DomainState();
        st.rawStudentsData = [
            mk(1, 'Anna', { w1: 'Bea' }),
            mk(2, 'Bea', { w1: 'Anna' }),
            mk(3, 'Bea', { w1: 'Anna' })
        ];
        // Beide gleichnamigen Beas nennen Anna – Anna hat zwei gegenseitige Partner,
        // die Liste führt den Namen aber nur einmal.
        expect(st.getMutualWishes(st.rawStudentsData[0])).toEqual(['Bea']);
    });
});
