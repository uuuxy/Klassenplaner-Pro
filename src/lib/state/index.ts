import { uiState } from './ui.svelte';
import { domainState } from './domain.svelte';

export { uiState, domainState };

// Initialize domain state which might need to load from local storage
// We do it here to ensure both states exist before loading
if (typeof window !== 'undefined') {
    domainState.init();
}
