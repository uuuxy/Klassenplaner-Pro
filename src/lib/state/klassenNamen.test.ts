import { describe, it, expect } from 'vitest';
import { DomainState } from './domain.svelte';
import type { Klasse } from '../types';

/**
 * Anzeigenamen der Klassen (05G1 -> 5a). Der Schlüssel bleibt unangetastet,
 * deshalb prüfen die Tests ausdrücklich, dass Zuweisungen und Kapazitäten
 * weiter über den Schlüssel laufen.
 */
function aufbau() {
    const st = new DomainState();
    st.selectedProfile = { id: 'j5', tags: [] };
    const g1: Klasse = { name: '05G1', typ: 'R', max: 30, targetSpan: 0, mitglieder: [] };
    st.klassen = [g1];
    st.customCapacities = { '05G1': 27 };
    return { st, g1 };
}

describe('Klassen-Anzeigenamen', () => {
    it('zeigt ohne Vergabe den Schlüssel', () => {
        const { st } = aufbau();
        expect(st.anzeigeName('05G1')).toBe('05G1');
    });

    it('vergibt einen Namen und lässt den Schlüssel in Ruhe', () => {
        const { st, g1 } = aufbau();
        st.benenneKlasse('05G1', '  5a ');
        expect(st.anzeigeName('05G1')).toBe('5a');
        expect(g1.name).toBe('05G1');
        expect(st.customCapacities['05G1']).toBe(27);
    });

    it('leerer Name löscht die Beschriftung', () => {
        const { st } = aufbau();
        st.benenneKlasse('05G1', '5a');
        st.benenneKlasse('05G1', '   ');
        expect(st.anzeigeName('05G1')).toBe('05G1');
        expect('05G1' in st.klassenNamen).toBe(false);
    });

    it('unveränderter Name erzeugt keinen Undo-Schritt', () => {
        const { st } = aufbau();
        st.benenneKlasse('05G1', '5a');
        const tiefe = st.undoStack.length;
        st.benenneKlasse('05G1', '5a');
        expect(st.undoStack.length).toBe(tiefe);
    });

    it('Rückgängig stellt den alten Namen wieder her', () => {
        const { st } = aufbau();
        st.benenneKlasse('05G1', '5a');
        st.benenneKlasse('05G1', '5b');
        st.undo();
        expect(st.anzeigeName('05G1')).toBe('5a');
        st.undo();
        expect(st.anzeigeName('05G1')).toBe('05G1');
        st.redo();
        expect(st.anzeigeName('05G1')).toBe('5a');
    });

    it('resetData vergisst die Namen', () => {
        const { st } = aufbau();
        st.benenneKlasse('05G1', '5a');
        st.resetData();
        expect(st.klassenNamen).toEqual({});
    });
});
