import type { Environment } from 'vitest/runtime';

/**
 * Testumgebung, die Svelte so übersetzt, wie es im Browser läuft.
 *
 * Ohne sie nimmt Vitest unter Node die Server-Fassung. Dort ist `$state` ein
 * gewöhnlicher Wert ohne reaktive Hülle – und eine ganze Fehlerklasse bleibt
 * unsichtbar: "Klasse fixieren" speicherte in der App kein einziges Schloss, während
 * 270 Tests grün waren (siehe fixierung.test.ts).
 *
 * Ein nachgebautes DOM gibt es bewusst nicht: Geprüft wird der Zustand, nicht die
 * Darstellung. Die prüft `npm run durchlauf` im echten Browser.
 */
export default {
    name: 'browser-fassung',
    viteEnvironment: 'client',
    setup: () => ({ teardown: () => {} })
} satisfies Environment;
