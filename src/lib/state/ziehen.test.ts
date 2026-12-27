import { describe, expect, it, vi } from 'vitest';
import { ablageziel } from './ziehen';

/** Was gerade über einer Klasse hängt, für den Test ohne Maus. */
function ueber(typ: string) {
    const preventDefault = vi.fn();
    return { preventDefault, dataTransfer: { types: [typ], dropEffect: 'none' } } as unknown as DragEvent & { preventDefault: typeof preventDefault };
}

describe('Ablegen in einer Klasse', () => {
    // Beide gehören dazu: Zwischen zwei Zeilen kommt erst nur das Betreten, und wer dann loslässt, meint es genauso.
    for (const wann of ['ondragenter', 'ondragover'] as const) {
        it(`nimmt ein Kind an (${wann})`, () => {
            const e = ueber('application/x-klassenplaner-student');
            ablageziel(() => '07R1', () => {})[wann](e);
            expect(e.preventDefault).toHaveBeenCalled();
            expect(e.dataTransfer!.dropEffect).toBe('move');
        });

        it(`lehnt eine Datei ab (${wann})`, () => {
            const markiere = vi.fn(), e = ueber('Files');
            ablageziel(() => '07R1', markiere)[wann](e);
            expect(e.preventDefault).not.toHaveBeenCalled();
            expect(markiere).not.toHaveBeenCalled();
        });
    }
});
