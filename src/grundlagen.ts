/**
 * Schriften, Icons und Ziehen mit dem Finger: was beide Fassungen vor dem ersten Bild brauchen, die
 * Einzeldatei (`main.ts`) und die Serverfassung (`gemeinsam/main.ts`).
 */

// Offline Fonts & Icons
//
// Google Sans ist die Schrift, in der Google seine eigenen Programme setzt, seit 2025 frei (OFL).
// Eine Familie für alles: Vorher waren es zwei in acht Schnitten, das Dreifache an Größe.
//
// Bewusst nur die Subsets `latin` und `latin-ext` statt der Sammel-CSS: Die lädt zusätzlich
// Kyrillisch, Griechisch und Vietnamesisch. `latin-ext` bleibt drin, weil Schülernamen regelmäßig
// Zeichen wie ć, š, ž oder ł tragen (U+0100-024F). Andere Gewichte als 400 und 500 nutzt
// app.css nirgends.
import '@fontsource/google-sans/latin-400.css';
import '@fontsource/google-sans/latin-ext-400.css';
import '@fontsource/google-sans/latin-500.css';
import '@fontsource/google-sans/latin-ext-500.css';
// Zugeschnitten von scripts/subset-icons.mjs, laeuft als prebuild/predev mit.
// Die vollstaendige Schrift aus `material-symbols` waere 5,1 MB gross.
import './assets/material-symbols-subset.css';

// Ziehen mit dem Finger, wo es der Browser nicht selbst kann: auf Android, auf dem Handy und auf Laptops mit
// Touchscreen. Das iPad bringt es mit und verlangt dieselbe Geste.
import { polyfill } from 'mobile-drag-drop';
import { scrollBehaviourDragImageTranslateOverride } from 'mobile-drag-drop/scroll-behaviour';
import 'mobile-drag-drop/default.css';

polyfill({
    dragImageTranslateOverride: scrollBehaviourDragImageTranslateOverride,
    // Erst halten, dann ziehen. Ohne die Wartezeit griffe jedes Wischen über die Liste ein Kind, statt zu scrollen.
    holdToDrag: 300,
    // Die Bibliothek fragt sonst das Ereignis nach seinem Weg, und den hat der Browser nach der Wartezeit vergessen.
    tryFindDraggableTarget: e => (e.target as Element).closest<HTMLElement>('[draggable=true]') ?? undefined
});

// Safari lässt das Ziehen sonst in ein Scrollen übergehen.
window.addEventListener('touchmove', () => {}, { passive: false });
