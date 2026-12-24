import { mount } from 'svelte'
import './app.css'
import App from './App.svelte'
import { uiState } from './lib/state/ui.svelte'
import './grundlagen'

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
