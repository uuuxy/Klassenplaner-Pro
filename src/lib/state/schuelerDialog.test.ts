import { describe, it, expect } from 'vitest';
import { DomainState } from './domain.svelte';
import { toastState } from '../toast.svelte';
import type { Student, Klasse } from '../types';

/**
 * Was das Fenster eines Kindes über updateStudent ändert. Es schickt jede Angabe einzeln, sobald sie
 * eingetragen ist.
 */
function mk(id: number, name: string, opts: Partial<Student> = {}): Student {
    return {
        id, nachname: name, vorname: `V${id}`, fullname: `${name} V${id}`,
        geschlecht: 'M', alteKlasse: '6a',
        w1: '', w2: '', w3: '', dn1: '', dn2: '',
        schulform: 'R', bku: false, spanisch: false, hasFSP: false,
        zugewiesenZu: null, isLocked: false, rawData: {}, ...opts
    };
}

function aufbau() {
    const st = new DomainState();
    st.selectedProfile = { id: 'j7', tags: [] };
    const klasse = (name: string, typ: string, max: number): Klasse => ({ name, typ, max, targetSpan: 0, mitglieder: [] });
    st.klassen = [klasse('07R1', 'R', 28), klasse('07R2', 'R', 28), klasse('07H1', 'H', 24)];
    st.rawStudentsData = [mk(1, 'Abel', { zugewiesenZu: '07R1' })];
    // Aus dem Zustand zurücklesen: Dort steckt jedes Objekt in einer reaktiven Hülle,
    // Änderungen erscheinen an ihr und nicht am Ausgangsobjekt.
    const [r1, r2, h1] = st.klassen;
    const [anna] = st.rawStudentsData;
    r1.mitglieder.push(anna);
    st.allNamesInList = new Set([anna.fullname.toLowerCase()]);
    return { st, anna, r1, r2, h1 };
}

describe('Klasse im Fenster eines Kindes', () => {
    it('setzt die Klasse und fixiert den Schüler wie beim Ziehen', () => {
        const { st, anna, r1, r2 } = aufbau();
        st.updateStudent(1, { zugewiesenZu: '07R2' });
        expect(anna.zugewiesenZu).toBe('07R2');
        expect(anna.isLocked).toBe(true);
        expect(r1.mitglieder).toHaveLength(0);
        expect(r2.mitglieder.map(m => m.id)).toEqual([1]);
    });

    it('lässt eine unveränderte Zuweisung unfixiert', () => {
        const { st, anna } = aufbau();
        st.updateStudent(1, { alteKlasse: '6b' });
        expect(anna.zugewiesenZu).toBe('07R1');
        expect(anna.isLocked).toBe(false);
    });

    it('"automatisch" löst die Fixierung und verteilt sofort neu', () => {
        const { st, anna } = aufbau();
        anna.isLocked = true;
        st.updateStudent(1, { zugewiesenZu: null });
        expect(anna.isLocked).toBe(false);
        expect(anna.zugewiesenZu).toMatch(/^07R/);
    });

    it('beim Schulformwechsel bleibt der Schüler nicht in der alten Klasse hängen', () => {
        const { st, anna, r1, h1 } = aufbau();
        toastState.toasts = [];
        st.updateStudent(1, { schulform: 'H' });
        // ... und das darf nicht als Schulform-Konflikt gemeldet werden.
        expect(toastState.toasts.filter(t => t.type === 'error')).toHaveLength(0);
        expect(anna.schulform).toBe('H');
        expect(anna.zugewiesenZu).toBe('07H1');
        expect(r1.mitglieder).toHaveLength(0);
        expect(h1.mitglieder.map(m => m.id)).toEqual([1]);
    });

    it('weist eine Klasse des falschen Zweigs nicht zu', () => {
        const { st, anna, r1, h1 } = aufbau();
        toastState.toasts = [];
        st.updateStudent(1, { zugewiesenZu: '07H1' });
        expect(toastState.toasts.filter(t => t.type === 'error')).toHaveLength(1);
        expect(anna.zugewiesenZu).toBe('07R1');
        expect(anna.isLocked).toBe(false);
        expect(r1.mitglieder).toHaveLength(1);
        expect(h1.mitglieder).toHaveLength(0);
    });

    it('nimmt beim Anlegen eine Wunschklasse an und fixiert sie', () => {
        const { st, r2 } = aufbau();
        st.addStudent({ nachname: 'Berg', vorname: 'Bea', schulform: 'R', zugewiesenZu: '07R2' });
        const bea = st.rawStudentsData.find(s => s.nachname === 'Berg')!;
        expect(bea.zugewiesenZu).toBe('07R2');
        expect(bea.isLocked).toBe(true);
        expect(r2.mitglieder.map(m => m.id)).toEqual([bea.id]);
    });
});

describe('Angaben im Fenster eines Kindes', () => {
    it('nimmt jede einzeln und lässt sie einzeln zurücknehmen', () => {
        const { st } = aufbau();
        const kind = () => st.rawStudentsData[0];
        st.updateStudent(1, { alteKlasse: '6b' });
        st.updateStudent(1, { schulzweigempfehlung: ' Realschule ' });
        expect([kind().alteKlasse, kind().schulzweigempfehlung]).toEqual(['6b', 'Realschule']);
        st.undo();
        expect([kind().alteKlasse, kind().schulzweigempfehlung]).toEqual(['6b', undefined]);
        st.undo();
        expect(kind().alteKlasse).toBe('6a');
    });

    it('gilt ein geschätztes Geschlecht als bestätigt, sobald es jemand einträgt', () => {
        const { st, anna } = aufbau();
        anna.geschlechtGeraten = true;
        st.updateStudent(1, { alteKlasse: '6b' });
        expect(anna.geschlechtGeraten).toBe(true);
        st.updateStudent(1, { geschlecht: anna.geschlecht });
        // false und nicht undefined: Leeren lässt der Server das Feld nicht.
        expect(anna.geschlechtGeraten).toBe(false);
    });
});
