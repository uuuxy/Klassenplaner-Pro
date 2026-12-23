import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'
import { svelte } from '@sveltejs/vite-plugin-svelte'
import tailwindcss from '@tailwindcss/vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

/**
 * Wirft die woff-Rückfallebene aus den Schrift-CSS von Fontsource.
 *
 * Fontsource gibt jede Schrift doppelt an: zuerst woff2, dahinter woff für
 * Browser von vor etwa 2016. Weil alles in eine einzige HTML-Datei eingebettet
 * wird, landen beide Fassungen darin — die Hälfte davon liest nie jemand.
 * `build.target` steht auf `esnext`; ein Browser ohne woff2 könnte dieses
 * Programm gar nicht ausführen.
 */
function ohneWoffRueckfall(): Plugin {
  return {
    name: 'ohne-woff-rueckfall',
    transform(code, id) {
      if (!id.includes('@fontsource') || !id.includes('.css')) return null
      // Nur eine woff-Quelle mit Komma davor fliegt raus: das Komma belegt, dass
      // sie bloss Rueckfallebene hinter einer anderen Quelle ist. Steht woff
      // allein da, bleibt es. Der Inhalt von url() wird nicht zerlegt — Vite hat
      // die Schriften hier oft schon als data:-URI eingesetzt, und die enthalten
      // selbst Semikolons.
      const neu = code.replace(/\s*,\s*url\([^)]*\)\s*format\((['"]?)woff\1\)/g, '')
      return neu === code ? null : { code: neu, map: null }
    },
  }
}

export default defineConfig({
  plugins: [
    svelte(),
    tailwindcss(),
    ohneWoffRueckfall(),
    viteSingleFile()
  ],
  build: {
    target: 'esnext',
    assetsInlineLimit: 100000000,
    chunkSizeWarningLimit: 100000000,
    cssCodeSplit: false,
  },
  test: {
    // Zustandsmodule in der Browser-Fassung prüfen – Begründung in der Datei selbst.
    environment: './src/test/browserFassung.ts',
  }
})
