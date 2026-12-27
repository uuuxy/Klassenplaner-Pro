import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Leitung } from './leitung';

/** Eine Verbindung, deren Ende der Test bestimmt. */
class Attrappe {
    static readonly OPEN = 1;
    static alle: Attrappe[] = [];
    readyState = Attrappe.OPEN;
    onmessage?: (e: { data: string }) => void;
    onclose?: (e: { code: number; reason: string }) => void;
    constructor() { Attrappe.alle.push(this); }
    empfange(n: object) { this.onmessage?.({ data: JSON.stringify(n) }); }
    send() {}
    /** Auf einer toten Leitung bekommt auch das Schließen keine Antwort: `onclose` bleibt aus. */
    close() { this.readyState = 2; }
}

function leitung(grund = '') {
    const hoert = { nachricht: vi.fn(), getrennt: vi.fn(), abgewiesen: vi.fn(), frageGrund: vi.fn(async () => grund) };
    const l = new Leitung('ws://server', hoert);
    l.verbinde();
    return { l, ...hoert };
}

beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('WebSocket', Attrappe);
    Attrappe.alle = [];
});
afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

describe('Leitung', () => {
    // Gezogenes Netzkabel, Stromausfall am Server, ausgelasteter Rechner: Der Browser meldet das Ende dann nicht.
    it('verbindet neu, wenn der Server verstummt, ohne dass ein Ende gemeldet wird', async () => {
        const { getrennt, nachricht } = leitung();
        Attrappe.alle[0].empfange({ typ: 'stand' });
        await vi.advanceTimersByTimeAsync(24_000);
        expect(getrennt).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(2_000);
        expect(getrennt).toHaveBeenCalledTimes(1);
        expect(Attrappe.alle).toHaveLength(2);

        // Was die alte Leitung jetzt noch meldet, gilt nicht mehr.
        Attrappe.alle[0].empfange({ typ: 'anwesend' });
        Attrappe.alle[0].onclose?.({ code: 1006, reason: '' });
        expect(nachricht).toHaveBeenCalledTimes(1);
        expect(getrennt).toHaveBeenCalledTimes(1);
        expect(Attrappe.alle).toHaveLength(2);
    });

    it('bleibt bestehen, solange der Puls kommt, auch wenn niemand etwas ändert', async () => {
        const { getrennt, nachricht } = leitung();
        for (let i = 0; i < 30; i++) {
            Attrappe.alle[0].empfange({ typ: 'puls' });
            await vi.advanceTimersByTimeAsync(10_000);
        }
        expect(getrennt).not.toHaveBeenCalled();
        expect(nachricht).not.toHaveBeenCalled();
        expect(Attrappe.alle).toHaveLength(1);
    });

    it('versucht es immer wieder, erst schnell, dann alle fünf Sekunden', async () => {
        leitung();
        for (const [wartezeit, versuche] of [[300, 2], [1000, 3], [2000, 4], [5000, 5], [5000, 6]]) {
            Attrappe.alle.at(-1)!.onclose?.({ code: 1006, reason: '' });
            await vi.advanceTimersByTimeAsync(wartezeit - 10);
            expect(Attrappe.alle).toHaveLength(versuche - 1);
            await vi.advanceTimersByTimeAsync(10);
            expect(Attrappe.alle).toHaveLength(versuche);
        }
    });

    it('hört auf, wenn der Server das Fenster nicht mehr hereinlässt', async () => {
        const { abgewiesen } = leitung('Deine Anmeldung ist abgelaufen.');
        Attrappe.alle[0].onclose?.({ code: 1006, reason: '' });
        await vi.advanceTimersByTimeAsync(60_000);
        expect(abgewiesen).toHaveBeenCalledWith('Deine Anmeldung ist abgelaufen.');
        expect(Attrappe.alle).toHaveLength(1);
    });
});
