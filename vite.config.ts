import { execFileSync } from 'node:child_process'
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
    // Die Serverfassung bettet Schriften nicht ein, dort lägen die Dateien dazu noch herum.
    generateBundle(_, dateien) {
      for (const name in dateien) if (name.endsWith('.woff')) delete dateien[name]
    },
  }
}

/**
 * Nimmt dem Excel-Paket die Zeichentabellen für Chinesisch, Japanisch und Koreanisch.
 *
 * Mit 416 KB waren sie fast ein Drittel der fertigen Datei. Gebraucht werden Tabellen nur für Excel-Dateien
 * von vor 1997, alles Neuere speichert Unicode. Die für europäische Schriften bleiben deshalb drin, sie sind
 * klein. Eine Datei mit einer fehlenden Tabelle lehnt das Paket ab, statt Zeichensalat zu liefern. Die Tests
 * laufen mit dem unveränderten Paket, das verkleinerte prüft `npm run durchlauf`.
 */
function ohneOstasiatischeTabellen(): Plugin {
  return {
    name: 'ohne-ostasiatische-tabellen',
    transform(code, id) {
      if (!id.includes('xlsx-js-style/dist/cpexcel')) return null
      // Nur diese fünf bauen sich aus vielen Zeilen zusammen, jede andere steht in einer einzigen.
      const tabellen = /^cptable\[\d+\] = \(function\(\)\{ var d = \[\][^]*?^return .*$/gm
      const anzahl = code.match(tabellen)?.length ?? 0
      if (anzahl !== 5) throw new Error(`${id}: ${anzahl} statt fünf großer Zeichentabellen gefunden. Das Paket ist anders aufgebaut als bisher.`)
      return { code: code.replace(tabellen, ''), map: null }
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
 *
 * In der Serverfassung kommen die Go-Pakete dazu, aus denen der Server besteht: Diese Seite steckt
 * im fertigen Programm und ist die einzige Stelle, die es überallhin begleitet.
 */
function lizenztexte(server: boolean): Plugin {
  const lies = (...teile: string[]) => readFileSync(join(...teile), 'utf8').trim()
  // Diese beiden tauchen unter den Modulen nicht auf: Tailwind liefert nur sein CSS, und von
  // Material Symbols steckt der Zuschnitt aus src/assets in der Datei.
  const ordner = new Set(['tailwindcss', 'material-symbols'].map(p => join('node_modules', p)))
  // Apache 2.0, Abschnitt 4b: Wer Dateien verändert weitergibt, muss es dazuschreiben.
  const veraendert: Record<string, string> = {
    'material-symbols': ' (verändert: zugeschnitten auf die benutzten Zeichen)',
    'xlsx-js-style': ' (verändert: ohne die ostasiatischen Zeichentabellen)',
  }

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
        const nimm = (o: string, name: string) => {
          const datei = readdirSync(o).find(d => /^licen[cs]e/i.test(d))
          if (!datei) throw new Error(`Kein Lizenztext in ${o}, so darf die Datei nicht weitergegeben werden.`)
          const text = lies(o, datei)
          texte.set(text, [...(texte.get(text) ?? []), name])
        }
        for (const o of [...ordner].sort()) {
          const paket = JSON.parse(lies(o, 'package.json'))
          nimm(o, `${paket.name} ${paket.version}${veraendert[paket.name] ?? ''}`)
        }
        if (server) for (const [o, name] of goPakete()) nimm(o, name)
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

/** Ordner und Name jedes Go-Pakets, das im Server steckt, dazu Go selbst. */
function goPakete(): Map<string, string> {
  const go = (...angaben: string[]) => execFileSync('go', angaben, { cwd: 'server', encoding: 'utf8' }).trim()
  const zeilen = go('list', '-deps', '-f', '{{with .Module}}{{if not .Main}}{{.Dir}}\t{{.Path}} {{.Version}}{{end}}{{end}}', '.')
  const pakete = new Map(zeilen.split('\n').filter(Boolean).map(z => z.split('\t') as [string, string]))
  return pakete.set(go('env', 'GOROOT'), `Go ${go('env', 'GOVERSION')}`)
}

export default defineConfig(({ mode }) => {
  // npm run build:server baut die Serverfassung. Sie kommt vom Server, nicht per Mail: Dort dürfen
  // Skript, Schriften und Seite eigene Dateien sein, die der Browser behält.
  const server = mode === 'server'
  return {
    plugins: [
      svelte(),
      tailwindcss(),
      ohneWoffRueckfall(),
      ohneOstasiatischeTabellen(),
      lizenztexte(server),
      // Beim Empfänger liegt die Datei in den Downloads, „index.html“ sagte dort nichts.
      ...(server ? [] : [viteSingleFile({ outputFileName: 'Klassenplaner-Pro.html' })])
    ],
    build: server
      ? {
          target: 'esnext',
          outDir: 'server/oberflaeche/bau',
          emptyOutDir: true,
          chunkSizeWarningLimit: 1500,
          rolldownOptions: { input: 'gemeinsam.html' },
        }
      : {
          target: 'esnext',
          assetsInlineLimit: 100000000,
          chunkSizeWarningLimit: 100000000,
          cssCodeSplit: false,
        },
    test: {
      // Zustandsmodule in der Browser-Fassung prüfen – Begründung in der Datei selbst.
      environment: './src/test/browserFassung.ts',
      // Die Verteilung rechnet lange, bei GitHub mehrfach so lang wie hier. Die Grenze soll nur abfangen, was gar
      // nicht mehr endet: An den üblichen 5 Sekunden scheiterte dort schon eine Fassung, an der nichts falsch war.
      testTimeout: 30_000,
    }
  }
})
