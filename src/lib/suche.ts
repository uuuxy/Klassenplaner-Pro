/** Buchstaben, die ohne ihr Zeichen noch keiner auf der deutschen Tastatur sind. */
const ERSATZ: Record<string, string> = { ł: 'l', đ: 'd', ı: 'i', ø: 'o', ß: 'ss' };

const schlicht = (text: string) => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[łđıøß]/g, z => ERSATZ[z]);

/** Die getippten Worte. Kommas trennen wie Leerzeichen, und ein Leerzeichen am Ende, wie es das iPad anhängt, stört nicht. */
export const inWorte = (eingabe: string) => schlicht(eingabe).split(/[\s,]+/).filter(Boolean);

/**
 * Jedes Wort muss vorkommen, die Reihenfolge ist gleich: In der Liste steht „Müller, Anna“, gesprochen wird von
 * „Anna Müller“. Zeichen, die auf der Tastatur fehlen, darf man weglassen: „Simic“ findet auch Šimić.
 */
export function enthaelt(text: string, worte: string[]): boolean {
    const wo = schlicht(text);
    return worte.every(w => wo.includes(w));
}
