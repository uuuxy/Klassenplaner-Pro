import { mount } from 'svelte'
import './app.css'
import App from './App.svelte'
import { uiState } from './lib/state/ui.svelte'

// Offline Fonts & Icons
//
// Bewusst nur die Subsets `latin` und `latin-ext` statt der Sammel-CSS: die
// laedt zusaetzlich Kyrillisch, Griechisch und Vietnamesisch, was die fertige
// Einzeldatei um ein Vielfaches aufblaeht. `latin-ext` bleibt drin, weil
// Schuelernamen regelmaessig Zeichen wie c, s, z oder l tragen (U+0100-024F).
// Gewicht 300 fehlt absichtlich: keine Stelle im Programm nutzt es.
import '@fontsource/outfit/latin-400.css';
import '@fontsource/outfit/latin-ext-400.css';
import '@fontsource/outfit/latin-500.css';
import '@fontsource/outfit/latin-ext-500.css';
import '@fontsource/outfit/latin-600.css';
import '@fontsource/outfit/latin-ext-600.css';
import '@fontsource/outfit/latin-700.css';
import '@fontsource/outfit/latin-ext-700.css';
import '@fontsource/outfit/latin-800.css';
import '@fontsource/outfit/latin-ext-800.css';
import '@fontsource/roboto/latin-400.css';
import '@fontsource/roboto/latin-ext-400.css';
import '@fontsource/roboto/latin-500.css';
import '@fontsource/roboto/latin-ext-500.css';
import '@fontsource/roboto/latin-700.css';
import '@fontsource/roboto/latin-ext-700.css';
// Zugeschnitten von scripts/subset-icons.mjs, laeuft als prebuild/predev mit.
// Die vollstaendige Schrift aus `material-symbols` waere 5,1 MB gross.
import './assets/material-symbols-subset.css';

// iPad/Mobile Drag & Drop Polyfill
import { polyfill } from "mobile-drag-drop";
import { scrollBehaviourDragImageTranslateOverride } from "mobile-drag-drop/scroll-behaviour";
import "mobile-drag-drop/default.css";

// Initialize polyfill with scroll behaviour workaround
polyfill({
    dragImageTranslateOverride: scrollBehaviourDragImageTranslateOverride
});

// Fix for iOS Safari to allow polyfill to work correctly
window.addEventListener('touchmove', function() {}, {passive: false});

// Vor dem ersten Rendern, sonst blitzt das helle Schema kurz auf.
uiState.dunkelmodusInitialisieren();

const target = document.getElementById('app')!;
// Der Hinweis-Platzhalter aus index.html wird entfernt, sobald das Programm läuft – und erst
// dann: Scheitert der Start, bleibt er stehen und erklärt, was zu tun ist. mount() in Svelte 5
// hängt nur an, es leert das Zielelement nicht von selbst.
const platzhalter = [...target.childNodes];
const app = mount(App, { target })
platzhalter.forEach(knoten => knoten.remove());

export default app
