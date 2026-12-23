/**
 * Returns a cryptographically secure random number between 0 (inclusive) and 1 (exclusive).
 * Drop-in replacement for Math.random().
 */
export function secureRandom(): number {
    const array = new Uint32Array(1);
    crypto.getRandomValues(array);
    return array[0] / (0xffffffff + 1);
}
