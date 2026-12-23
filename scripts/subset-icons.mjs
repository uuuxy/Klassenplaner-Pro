/**
 * Schneidet die Material-Symbols-Schrift auf die tatsaechlich benutzten Icons zu.
 *
 * Das Paket `material-symbols` liefert nur die vollstaendige variable Schrift mit
 * rund 3.900 Icons — 5,1 MB, die in der fertigen Einzeldatei als Base64 landen.
 * Dieses Programm nutzt davon etwa fuenfzig. Das Skript erzeugt daraus eine
 * Schrift von wenigen Kilobyte und laeuft als `prebuild`/`predev` automatisch mit.
 *
 * Zwei Dinge sind dabei nicht offensichtlich:
 *
 * 1. Material Symbols rendert Icons ueber Ligaturen — aus dem Text `close` wird
 *    ein Glyph. Ein Zuschnitt nach Text allein behaelt darum ueber die
 *    Ligatur-Huelle alles, was aus den benutzten Buchstaben erreichbar ist, also
 *    praktisch die ganze Schrift. Deshalb wird die Huelle abgeschaltet und jedes
 *    Icon zusaetzlich ueber seinen eigenen Zeichen-Code angefordert. Die
 *    Zuordnung Name -> Zeichen-Code stammt aus der Schrift selbst (post + cmap).
 *
 * 2. Die Achsen werden auf ihre Vorgabewerte festgesetzt. Das Programm verstellt
 *    Fuellung, Strichstaerke oder optische Groesse nirgends, und die
 *    Variationsdaten machen den groessten Teil der Restgroesse aus.
 *
 * Der Namens-Scan ist bewusst grosszuegig: jedes Wort im Quelltext, das ein
 * gueltiger Icon-Name ist, kommt mit. Ein Icon zuviel kostet etwa 50 Byte, ein
 * fehlendes Icon zeigt dem Benutzer seinen Namen als Klartext auf dem Knopf.
 *
 * Welche Namen gueltig sind, sagt die Schrift selbst ueber ihre post-Tabelle —
 * nicht die Namensliste in `material-symbols/index.d.ts`. Die ist unvollstaendig:
 * `expand_more` und `expand_less` fehlen dort, obwohl die Schrift sie zeichnet
 * und das Programm sie benutzt. Wer die Liste als Wortschatz nimmt, laesst genau
 * diese Icons aus dem Zuschnitt fallen, und auf dem Knopf steht dann
 * "expand_more" statt eines Pfeils.
 *
 * Zwei Kontrollen sichern das Ergebnis ab, beide brechen den Build ab:
 *  - Jede Stelle, die zweifelsfrei ein Icon anzeigt (Text in einem Element mit
 *    der Klasse `material-symbols-rounded`), muss einen Namen nennen, den die
 *    Schrift kennt. Das faengt Tippfehler und fehlende Icons.
 *  - Ein Schriftsatz-Durchlauf muss jeden aufgenommenen Namen zu genau einem
 *    Glyph verschmelzen. Das faengt einen kaputten Zuschnitt.
 */
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import fontverter from 'fontverter';
import subsetFont from 'subset-font';
import { quelldateien, sichereIconVerwendungen } from './icon-namen.mjs';

const require = createRequire(import.meta.url);
const WURZEL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const QUELLSCHRIFT = path.join(WURZEL, 'node_modules/material-symbols/material-symbols-rounded.woff2');
const ZIELORDNER = path.join(WURZEL, 'src/assets');
const ZIELSCHRIFT = path.join(ZIELORDNER, 'material-symbols-subset.woff2');
const ZIELCSS = path.join(ZIELORDNER, 'material-symbols-subset.css');

// --- Schrifttabellen lesen -------------------------------------------------

/** Zerlegt eine sfnt-Schrift in ihr Tabellenverzeichnis. */
function tabellenVerzeichnis(ttf, dv) {
  const tabellen = {};
  for (let i = 0, n = dv.getUint16(4); i < n; i++) {
    const o = 12 + i * 16;
    const tag = String.fromCharCode(...ttf.subarray(o, o + 4));
    tabellen[tag] = { off: dv.getUint32(o + 8), len: dv.getUint32(o + 12) };
  }
  return tabellen;
}

/** post-Tabelle Version 2.0: Glyphenname -> Glyphennummer. */
function glyphenNamen(ttf, dv, post) {
  if (!post) throw new Error('Der Schrift fehlt die post-Tabelle mit den Glyphennamen.');
  const version = dv.getUint32(post.off);
  if (version !== 0x20000) throw new Error(`post-Version 0x${version.toString(16)} statt 2.0 — Glyphennamen nicht lesbar.`);

  let p = post.off + 32;
  const anzahl = dv.getUint16(p);
  p += 2;
  const index = [];
  for (let i = 0; i < anzahl; i++) {
    index.push(dv.getUint16(p));
    p += 2;
  }
  // Namen ab Index 258 stehen als Pascal-Zeichenketten hinter der Indextabelle.
  const eigene = [];
  const ende = post.off + post.len;
  while (p < ende) {
    const laenge = dv.getUint8(p);
    eigene.push(String.fromCharCode(...ttf.subarray(p + 1, p + 1 + laenge)));
    p += 1 + laenge;
  }
  const namen = new Map();
  index.forEach((ix, gid) => {
    if (ix >= 258 && eigene[ix - 258]) namen.set(eigene[ix - 258], gid);
  });
  return namen;
}

/** cmap-Tabelle: Glyphennummer -> Zeichen-Code (erster Treffer gewinnt). */
function zeichenCodes(ttf, dv, cmap) {
  if (!cmap) throw new Error('Der Schrift fehlt die cmap-Tabelle.');
  const basis = cmap.off;

  // Unicode-volle Tabellen (3/10, Format 12) vor dem BMP-Fall (3/1, Format 4).
  let besterOffset = null;
  let besterRang = -1;
  for (let i = 0, n = dv.getUint16(basis + 2); i < n; i++) {
    const o = basis + 4 + i * 8;
    const pid = dv.getUint16(o);
    const eid = dv.getUint16(o + 2);
    const off = basis + dv.getUint32(o + 4);
    const format = dv.getUint16(off);
    const rang = pid === 3 && eid === 10 && format === 12 ? 3 : pid === 3 && eid === 1 && format === 4 ? 2 : 1;
    if (rang > besterRang) {
      besterRang = rang;
      besterOffset = off;
    }
  }
  if (besterOffset === null) throw new Error('Keine brauchbare cmap-Untertabelle gefunden.');

  const codes = new Map();
  const setze = (cp, gid) => {
    if (gid && !codes.has(gid)) codes.set(gid, cp);
  };
  const format = dv.getUint16(besterOffset);

  if (format === 4) {
    const segX2 = dv.getUint16(besterOffset + 6);
    const endeO = besterOffset + 14;
    const startO = endeO + segX2 + 2;
    const deltaO = startO + segX2;
    const bereichO = deltaO + segX2;
    for (let s = 0; s < segX2 / 2; s++) {
      const start = dv.getUint16(startO + s * 2);
      const ende = dv.getUint16(endeO + s * 2);
      const delta = dv.getInt16(deltaO + s * 2);
      const bereich = dv.getUint16(bereichO + s * 2);
      if (start === 0xffff) continue;
      for (let cp = start; cp <= ende; cp++) {
        if (bereich === 0) {
          setze(cp, (cp + delta) & 0xffff);
        } else {
          const o = bereichO + s * 2 + bereich + (cp - start) * 2;
          if (o + 1 >= ttf.length) continue;
          const roh = dv.getUint16(o);
          if (roh) setze(cp, (roh + delta) & 0xffff);
        }
      }
    }
  } else if (format === 12) {
    for (let g = 0, n = dv.getUint32(besterOffset + 12); g < n; g++) {
      const o = besterOffset + 16 + g * 12;
      const start = dv.getUint32(o);
      const ende = dv.getUint32(o + 4);
      const startGid = dv.getUint32(o + 8);
      for (let cp = start; cp <= ende; cp++) setze(cp, startGid + (cp - start));
    }
  } else {
    throw new Error(`cmap-Format ${format} wird nicht unterstuetzt.`);
  }
  return codes;
}

/** fvar-Tabelle: Achsenkuerzel -> Vorgabewert. */
function achsenVorgaben(ttf, dv, fvar) {
  if (!fvar) return {};
  const achsenOffset = fvar.off + dv.getUint16(fvar.off + 4);
  const anzahl = dv.getUint16(fvar.off + 8);
  const groesse = dv.getUint16(fvar.off + 10);
  const vorgaben = {};
  for (let i = 0; i < anzahl; i++) {
    const o = achsenOffset + i * groesse;
    vorgaben[String.fromCharCode(...ttf.subarray(o, o + 4))] = dv.getInt32(o + 8) / 65536;
  }
  return vorgaben;
}

// --- Quelltext nach Icon-Namen absuchen ------------------------------------

function benutzteIcons(wortschatz) {
  const gefunden = new Set();
  for (const datei of quelldateien(WURZEL)) {
    const inhalt = fs.readFileSync(datei, 'utf8');
    for (const treffer of inhalt.matchAll(/[a-z][a-z0-9_]*/g)) {
      if (wortschatz.has(treffer[0])) gefunden.add(treffer[0]);
    }
  }
  return [...gefunden].sort();
}


// --- Ergebnis nachpruefen --------------------------------------------------

/** Setzt jeden Icon-Namen mit der zugeschnittenen Schrift und zaehlt die Glyphen. */
async function pruefeLigaturen(sfnt, namen) {
  const hb = await require('harfbuzzjs');
  const blob = hb.createBlob(sfnt);
  const face = hb.createFace(blob, 0);
  const font = hb.createFont(face);
  const kaputt = [];
  for (const name of namen) {
    const puffer = hb.createBuffer();
    puffer.addText(name);
    puffer.guessSegmentProperties();
    hb.shape(font, puffer);
    const glyphen = puffer.json(font);
    puffer.destroy();
    // Eine gelungene Ligatur macht aus dem ganzen Namen genau ein Glyph.
    if (glyphen.length !== 1) kaputt.push(`${name} (${glyphen.length} Glyphen statt 1)`);
  }
  font.destroy();
  face.destroy();
  blob.destroy();
  return kaputt;
}

// --- Ablauf ----------------------------------------------------------------

const woff2 = fs.readFileSync(QUELLSCHRIFT);
const ttf = Buffer.from(await fontverter.convert(woff2, 'truetype'));
const dv = new DataView(ttf.buffer, ttf.byteOffset, ttf.byteLength);
const tabellen = tabellenVerzeichnis(ttf, dv);

const gidVonName = glyphenNamen(ttf, dv, tabellen.post);
const codeVonGid = zeichenCodes(ttf, dv, tabellen.cmap);
const achsen = achsenVorgaben(ttf, dv, tabellen.fvar);

// Wortschatz aus der Schrift selbst: alles, was sie als schlichten Icon-Namen
// zeichnen kann. Varianten wie `delete.fill` bleiben draussen, die spricht das
// Programm nicht an.
const wortschatz = new Set([...gidVonName.keys()].filter((n) => /^[a-z][a-z0-9_]*$/.test(n)));

// Erst die sicheren Verwendungen pruefen — ein Icon, das die Schrift nicht kennt,
// wuerde dem Benutzer als Klartext auf dem Knopf erscheinen.
const unbekannt = [...sichereIconVerwendungen(WURZEL)].filter(([name]) => !wortschatz.has(name));
if (unbekannt.length > 0) {
  console.error('Diese Icon-Namen kennt die Schrift nicht:');
  for (const [name, datei] of unbekannt) console.error(`  - ${name} (${datei})`);
  process.exit(1);
}

const namen = benutzteIcons(wortschatz);
if (namen.length === 0) throw new Error('Kein einziger Icon-Name im Quelltext gefunden — der Scan stimmt nicht.');

const ohneGlyph = [];
const zeichen = [];
for (const name of namen) {
  const gid = gidVonName.get(name);
  const code = gid === undefined ? undefined : codeVonGid.get(gid);
  if (code === undefined) ohneGlyph.push(name);
  else zeichen.push(String.fromCodePoint(code));
}
if (ohneGlyph.length > 0) {
  console.warn(`  Hinweis: ohne Glyph in dieser Schrift, wird uebergangen: ${ohneGlyph.join(', ')}`);
}

const anforderung = namen.join(' ') + zeichen.join('');
const optionen = { noLayoutClosure: true, variationAxes: achsen };
const neuesWoff2 = await subsetFont(woff2, anforderung, { ...optionen, targetFormat: 'woff2' });
const neuesSfnt = await subsetFont(woff2, anforderung, { ...optionen, targetFormat: 'sfnt' });

const kaputt = await pruefeLigaturen(neuesSfnt, namen.filter((n) => !ohneGlyph.includes(n)));
if (kaputt.length > 0) {
  console.error('Die zugeschnittene Schrift stellt diese Icons nicht mehr dar:');
  for (const zeile of kaputt) console.error('  - ' + zeile);
  process.exit(1);
}

fs.mkdirSync(ZIELORDNER, { recursive: true });
fs.writeFileSync(ZIELSCHRIFT, neuesWoff2);
fs.writeFileSync(
  ZIELCSS,
  `/* Erzeugt von scripts/subset-icons.mjs — nicht von Hand aendern.
   Hier steht bewusst nur die Schriftbindung. Wie die Icons aussehen, regelt
   .material-symbols-rounded in src/app.css — an genau einer Stelle. */
@font-face {
  font-family: 'Material Symbols Rounded';
  font-style: normal;
  font-weight: normal;
  font-display: block;
  src: url('./material-symbols-subset.woff2') format('woff2');
}
`
);

const vorher = (woff2.length / 1048576).toFixed(2);
const nachher = (neuesWoff2.length / 1024).toFixed(1);
console.log(`  Icons: ${namen.length} von ${wortschatz.size} — Schrift ${vorher} MB -> ${nachher} KB`);
