import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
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

/**
 * Hängt Urhebervermerk und Lizenztexte als Kommentar an die fertige Datei.
 *
 * Die EUPL, MIT, Apache und OFL verlangen, dass beides jede Kopie begleitet. Das Programm geht als
 * einzelne Datei per Mail herum; eine Textdatei daneben ginge dabei verloren.
 *
 * Ans Ende, nicht an den Anfang: Die Angabe der Zeichenkodierung muss in den ersten 1024 Bytes
 * stehen, sonst rät der Browser und zeigt Umlaute falsch an.
 */
function lizenztexte(): Plugin {
  const lies = (...teile: string[]) => readFileSync(join(...teile), 'utf8').trim()
  // Diese beiden tauchen unter den Modulen nicht auf: Tailwind liefert nur sein CSS, und von
  // Material Symbols steckt der Zuschnitt aus src/assets in der Datei.
  const ordner = new Set(['tailwindcss', 'material-symbols'].map(p => join('node_modules', p)))

  return {
    name: 'lizenztexte',
    apply: 'build',
    buildEnd() {
      for (const id of this.getModuleIds()) {
        const paket = id.replaceAll('\\', '/').match(/.*\/(node_modules\/(?:@[^/]+\/)?[^/]+)\//)?.[1]
        if (paket) ordner.add(paket)
      }
    },
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const { version, author, homepage } = JSON.parse(lies('package.json'))
        // Gleiche Texte erscheinen nur einmal, mit allen Paketen darüber.
        const texte = new Map<string, string[]>()
        for (const o of [...ordner].sort()) {
          const datei = readdirSync(o).find(d => /^licen[cs]e/i.test(d))
          if (!datei) throw new Error(`Kein Lizenztext in ${o}, so darf die Datei nicht weitergegeben werden.`)
          const paket = JSON.parse(lies(o, 'package.json'))
          const text = lies(o, datei)
          texte.set(text, [...(texte.get(text) ?? []), `${paket.name} ${paket.version}`])
        }
        const strich = '='.repeat(80)
        const kommentar = [
          `Klassenplaner Pro ${version}\nCopyright © 2026 ${author}\nLicensed under the EUPL\n\n` +
            `Quelltext: ${homepage}\n` +
            'Wer das Programm weitergibt, lässt diesen Vermerk und die Lizenztexte stehen (EUPL-1.2, Artikel 5).',
          `${strich}\nKlassenplaner Pro\n${strich}\n\n${lies('LICENSE')}`,
          ...[...texte].map(([text, pakete]) => `${strich}\nEingebaut: ${pakete.join(', ')}\n${strich}\n\n${text}`),
        ].join('\n\n')
        if (/--!?>/.test(kommentar)) throw new Error('Ein Lizenztext beendet den Kommentar vorzeitig.')
        return `${html.trimEnd()}\n<!--\n${kommentar}\n-->\n`
      },
    },
  }
}

export default defineConfig({
  plugins: [
    svelte(),
    tailwindcss(),
    ohneWoffRueckfall(),
    lizenztexte(),
    // Beim Empfänger liegt die Datei in den Downloads, „index.html“ sagte dort nichts.
    viteSingleFile({ outputFileName: 'Klassenplaner-Pro.html' })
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
