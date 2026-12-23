import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { toastState } from './toast.svelte';

// Übernommen aus PR #102.
describe('ToastState', () => {
    beforeEach(() => {
        toastState.toasts = [];
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.runOnlyPendingTimers();
        vi.useRealTimers();
    });

    it('legt einen Toast mit den Vorgabewerten an', () => {
        toastState.add('Testnachricht');

        expect(toastState.toasts.length).toBe(1);
        expect(toastState.toasts[0].message).toBe('Testnachricht');
        expect(toastState.toasts[0].type).toBe('info');
        expect(toastState.toasts[0].duration).toBe(5000);
        expect(toastState.toasts[0].id).toBeDefined();
    });

    it('übernimmt Typ und Dauer', () => {
        toastState.add('Fehler aufgetreten', 'error', 3000);

        expect(toastState.toasts.length).toBe(1);
        expect(toastState.toasts[0].message).toBe('Fehler aufgetreten');
        expect(toastState.toasts[0].type).toBe('error');
        expect(toastState.toasts[0].duration).toBe(3000);
    });

    it('entfernt einen Toast über seine id', () => {
        toastState.add('Wird entfernt');
        const id = toastState.toasts[0].id;

        toastState.remove(id);
        expect(toastState.toasts.length).toBe(0);
    });

    it('lässt die übrigen Toasts beim Entfernen unberührt', () => {
        toastState.add('Toast 1');
        toastState.add('Toast 2');

        toastState.remove(toastState.toasts[0].id);

        expect(toastState.toasts.length).toBe(1);
        expect(toastState.toasts[0].message).toBe('Toast 2');
    });

    it('entfernt einen Toast nach Ablauf der Dauer automatisch', () => {
        toastState.add('Automatisch weg', 'success', 2000);
        expect(toastState.toasts.length).toBe(1);

        // Kurz vor Ablauf noch da ...
        vi.advanceTimersByTime(1999);
        expect(toastState.toasts.length).toBe(1);

        // ... genau bei Ablauf weg.
        vi.advanceTimersByTime(1);
        expect(toastState.toasts.length).toBe(0);
    });

    it('lässt einen Toast mit Dauer 0 dauerhaft stehen', () => {
        toastState.add('Bleibt stehen', 'warning', 0);
        expect(toastState.toasts.length).toBe(1);

        vi.advanceTimersByTime(10000);
        expect(toastState.toasts.length).toBe(1);
    });
});
