import { uiState } from './ui.svelte';
import { domainState } from './domain.svelte';

export { uiState, domainState };

// Initialize domain state which might need to load from local storage
// We do it here to ensure both states exist before loading
// In der Serverfassung kommt der Plan vom Server.
if (typeof window !== 'undefined' && import.meta.env.MODE !== 'server') {
    domainState.init();
}
