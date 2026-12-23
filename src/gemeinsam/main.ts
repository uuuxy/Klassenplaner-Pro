import { mount } from 'svelte';
import '../app.css';
import Gemeinsam from './Gemeinsam.svelte';
import { uiState } from '../lib/state/ui.svelte';
import '../grundlagen';
import './farben.css';

// Vor dem ersten Rendern, sonst blitzt das helle Schema kurz auf.
uiState.dunkelmodusInitialisieren();

const ziel = document.getElementById('app')!;
ziel.replaceChildren();
mount(Gemeinsam, { target: ziel });
