import { describe, it, expect, vi, beforeEach } from 'vitest';
import { saveStateToLocalStorage, loadStateFromLocalStorage, importProjectData } from './persistence';
import { validateProjectData } from './projectValidation';
import { DomainState } from './state/domain.svelte';
import { uiState } from './state/ui.svelte';
import type { Student, Klasse } from './types';

// Mock localStorage and window
const localStorageMock = (() => {
    let store: Record<string, string> = {};
    return {
        getItem: vi.fn((key: string) => store[key] || null),
        setItem: vi.fn((key: string, value: string) => {
            store[key] = value.toString();
        }),
        removeItem: vi.fn((key: string) => {
            delete store[key];
        }),
        clear: vi.fn(() => {
            store = {};
        })
    };
})();

(globalThis as any).localStorage = localStorageMock as any;
(globalThis as any).window = {
    localStorage: localStorageMock
} as any;

describe('Persistence tests', () => {
    beforeEach(() => {
        localStorageMock.clear();
        vi.clearAllMocks();
    });

    it('successfully saves and loads DomainState without DataCloneError', () => {
        const domainState = new DomainState();

        // Populate with mockup reactive data structures
        domainState.rawStudentsData = [
            {
                id: 1,
                nachname: 'Mustermann',
                vorname: 'Max',
                fullname: 'Mustermann Max',
                geschlecht: 'M',
                alteKlasse: '4a',
                w1: 'Musterfrau Erika',
                w2: '',
                dn1: '',
                dn2: '',
                schulform: 'R',
                bku: true,
                spanisch: false,
                zugewiesenZu: '07R1',
                isLocked: false,
                hasFSP: false,
                customTags: { 'test-tag': true },
                rawData: {}
            }
        ];

        domainState.klassen = [
            {
                name: '07R1',
                typ: 'R',
                max: 25,
                targetSpan: 1,
                mitglieder: []
            }
        ];
        // Relink members
        domainState.klassen[0].mitglieder.push(domainState.rawStudentsData[0]);

        domainState.selectedProfile = { id: 'j7', tags: ['BKU', 'Spanisch'] };
        domainState.numR = 3;
        domainState.numH = 2;
        domainState.customCapacities = { '07R1': 25 };
        domainState.klassenNamen = { '07R1': '7a' };

        // Test saving
        expect(() => {
            saveStateToLocalStorage(domainState, uiState);
        }).not.toThrow();

        expect(localStorageMock.setItem).toHaveBeenCalledWith(
            'klassenplaner_state',
            expect.any(String)
        );

        const savedString = localStorageMock.setItem.mock.calls[0][1];
        const savedData = JSON.parse(savedString);

        // Verify that reactive proxy objects are stripped to plain JSON objects
        expect(savedData.rawStudentsData).toBeInstanceOf(Array);
        expect(savedData.rawStudentsData[0].nachname).toBe('Mustermann');
        expect(savedData.klassen[0].name).toBe('07R1');
        expect(savedData.klassen[0].targetSpan).toBe(1);
        expect(savedData.selectedProfile.id).toBe('j7');
        expect(savedData.customCapacities['07R1']).toBe(25);

        // Test loading into a fresh state
        const freshState = new DomainState();
        const success = loadStateFromLocalStorage(freshState, uiState);

        expect(success).toBe(true);
        expect(freshState.rawStudentsData.length).toBe(1);
        expect(freshState.rawStudentsData[0].nachname).toBe('Mustermann');
        expect(freshState.rawStudentsData[0].customTags?.['test-tag']).toBe(true);
        expect(freshState.klassen.length).toBe(1);
        expect(freshState.klassen[0].name).toBe('07R1');
        expect(freshState.klassen[0].mitglieder.length).toBe(1);
        expect(freshState.klassen[0].mitglieder[0].id).toBe(1);
        expect(freshState.selectedProfile).toBeDefined();
        expect(freshState.selectedProfile!.id).toBe('j7');
        expect(freshState.customCapacities['07R1']).toBe(25);
        expect(freshState.anzeigeName('07R1')).toBe('7a');
    });

    it('logs error when saveStateToLocalStorage fails', () => {
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const error = new Error('QuotaExceededError');
        localStorageMock.setItem.mockImplementationOnce(() => {
            throw error;
        });

        const domainState = new DomainState();
        saveStateToLocalStorage(domainState, uiState);

        expect(consoleErrorSpy).toHaveBeenCalledWith('Error saving state to localStorage:', error);

        consoleErrorSpy.mockRestore();
    });

    it('returns false and logs error when loading invalid JSON from localStorage', () => {
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        localStorageMock.setItem('klassenplaner_state', '{ invalid_json_here');

        const domainState = new DomainState();
        const success = loadStateFromLocalStorage(domainState, uiState);

        expect(success).toBe(false);
        expect(consoleErrorSpy).toHaveBeenCalledWith('Error loading state from localStorage:', expect.any(Error));

        consoleErrorSpy.mockRestore();
    });

    // Übernommen aus PR #132: getItem kann selbst werfen, etwa wenn der Browser den
    // Zugriff auf den localStorage verweigert (Privatmodus, gesperrte Cookies).
    it('fängt eine Ausnahme aus localStorage.getItem ab und liefert false', () => {
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const fehler = new Error('Access Denied');

        localStorageMock.getItem.mockImplementationOnce(() => {
            throw fehler;
        });

        const domainState = new DomainState();
        const success = loadStateFromLocalStorage(domainState, uiState);

        expect(success).toBe(false);
        expect(consoleErrorSpy).toHaveBeenCalledWith('Error loading state from localStorage:', fehler);

        consoleErrorSpy.mockRestore();
    });
});

describe('Board-Ansicht', () => {
    beforeEach(() => {
        localStorageMock.clear();
        vi.clearAllMocks();
        uiState.boardAnsicht = 'uebersicht';
    });

    it('übersteht das Speichern und Laden', () => {
        const state = new DomainState();
        state.selectProfile('j7');
        uiState.boardAnsicht = 'kompakt';
        saveStateToLocalStorage(state, uiState);

        uiState.boardAnsicht = 'uebersicht';
        expect(loadStateFromLocalStorage(new DomainState(), uiState)).toBe(true);
        expect(uiState.boardAnsicht).toBe('kompakt');
    });

    it('bleibt bei der Übersicht, wenn der Stand sie nicht kennt oder Unsinn enthält', () => {
        // "kompakteKarten" stammt aus Ständen vor der Übersicht. Wer so einen öffnet, soll
        // die neue Ansicht zu sehen bekommen und nicht für immer an der alten hängen.
        for (const rest of [{ kompakteKarten: true }, { boardAnsicht: 'kacheln' }, {}]) {
            localStorageMock.setItem('klassenplaner_state', JSON.stringify({ rawStudentsData: [], klassen: [], ...rest }));
            loadStateFromLocalStorage(new DomainState(), uiState);
            expect(uiState.boardAnsicht).toBe('uebersicht');
        }
    });
});

describe('importProjectData', () => {
    it('übernimmt Klassen-Anzeigenamen aus der Projektdatei', () => {
        const domainState = new DomainState();
        domainState.selectedProfile = { id: 'j7' } as any;
        const daten = validateProjectData({ profileId: 'j7', students: [], klassenNamen: { '07R1': '7a' } });
        importProjectData(domainState, uiState, daten);
        expect(domainState.anzeigeName('07R1')).toBe('7a');
    });

    beforeEach(() => {
        localStorageMock.clear();
        vi.clearAllMocks();
    });

    it('throws error when data is invalid or missing students array', () => {
        const domainState = new DomainState();

        expect(() => {
            importProjectData(domainState, uiState, null as any);
        }).toThrow('Ungültiges Projektformat');

        expect(() => {
            importProjectData(domainState, uiState, {} as any);
        }).toThrow('Ungültiges Projektformat');

        expect(() => {
            importProjectData(domainState, uiState, { students: null } as any);
        }).toThrow('Ungültiges Projektformat');
    });

    it('throws error when importing profile mismatches current profile', () => {
        const domainState = new DomainState();
        domainState.selectedProfile = { id: 'j7' } as any;

        const incomingData = {
            profileId: 'j5',
            students: []
        } as any;

        expect(() => {
            importProjectData(domainState, uiState, incomingData);
        }).toThrow("Fehler: Diese Datei gehört zum Profil 'Jahrgang 5'. Bitte wähle das passende Profil im Startbildschirm, um diese Datei zu laden.");

        const incomingData2 = {
            profileId: 'j7',
            students: []
        } as any;

        domainState.selectedProfile = { id: 'j5' } as any;

        expect(() => {
            importProjectData(domainState, uiState, incomingData2);
        }).toThrow("Fehler: Diese Datei gehört zum Profil 'Jahrgang 7'. Bitte wähle das passende Profil im Startbildschirm, um diese Datei zu laden.");
    });
});
