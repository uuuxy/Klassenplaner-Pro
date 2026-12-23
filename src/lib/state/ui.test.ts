import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { UIState } from './ui.svelte';
import type { Student } from '../types';

describe('UIState', () => {
    let uiState: UIState;

    beforeEach(() => {
        uiState = new UIState();
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it('initializes with correct default values', () => {
        expect(uiState.searchQuery).toBe('');
        expect(uiState.activeTab).toBe('R');
        expect(uiState.hoveredStudent).toBeNull();
        expect(uiState.currentView).toBe('board');
        expect(uiState.searchHighlightedStudentId).toBeNull();
        expect(uiState.isEditorOpen).toBe(false);
        expect(uiState.editingStudent).toBeNull();
        expect(uiState.isLoading).toBe(false);
        expect(uiState.loadingMessage).toBe('');
    });

    describe('openEditor', () => {
        it('opens editor without a student', () => {
            uiState.openEditor();
            expect(uiState.isEditorOpen).toBe(true);
            expect(uiState.editingStudent).toBeNull();
        });

        it('opens editor with a student and copies data', () => {
            const student: Student = {
                id: 1,
                nachname: 'Doe',
                vorname: 'John',
                fullname: 'Doe John',
                geschlecht: 'M',
                alteKlasse: '',
                bku: false,
                spanisch: false,
                schulform: 'R',
                w1: '',
                w2: '',
                dn1: '',
                dn2: '',
                zugewiesenZu: null,
                isLocked: false,
                hasFSP: false,
                customTags: {},
                rawData: {}
            };

            uiState.openEditor(student);
            expect(uiState.isEditorOpen).toBe(true);
            expect(uiState.editingStudent).toEqual(student);
            expect(uiState.editingStudent).not.toBe(student); // Ensure it's a copy
        });
    });

    describe('closeEditor', () => {
        it('closes editor and clears student data', () => {
            uiState.isEditorOpen = true;
            uiState.editingStudent = { id: 1, nachname: 'Doe' };

            uiState.closeEditor();

            expect(uiState.isEditorOpen).toBe(false);
            expect(uiState.editingStudent).toBeNull();
        });
    });

    describe('scrollToStudent', () => {
        let getElementByIdSpy: ReturnType<typeof vi.spyOn>;
        let scrollIntoViewMock: ReturnType<typeof vi.fn>;

        beforeEach(() => {
            scrollIntoViewMock = vi.fn();

            if (typeof globalThis.document === 'undefined') {
                globalThis.document = { getElementById: () => null } as any;
            }

            // Mock document object and getElementById
            getElementByIdSpy = vi.spyOn(globalThis.document, 'getElementById').mockImplementation((id: string) => {
                if (id === 'student-card-1') {
                    return { scrollIntoView: scrollIntoViewMock } as unknown as HTMLElement;
                }
                return null;
            });
        });

        it('does nothing if document is undefined', () => {
            const originalDocument = globalThis.document;
            // Gezielte Zusicherung statt @ts-ignore: nur der delete-Ausdruck braucht die
            // Lockerung, der Rest des Tests bleibt typgeprüft.
            delete (globalThis as { document?: Document }).document;

            uiState.scrollToStudent({ id: 1, schulform: 'R' } as Student);

            expect(uiState.searchHighlightedStudentId).toBeNull();

            // Restore
            globalThis.document = originalDocument;
        });

        it('switches tab and view if needed and scrolls after delay', () => {
            uiState.activeTab = 'H';
            uiState.currentView = 'dashboard';

            uiState.scrollToStudent({ id: 1, schulform: 'R' } as Student);

            expect(uiState.currentView).toBe('board');
            expect(uiState.activeTab).toBe('R');
            expect(uiState.searchHighlightedStudentId).toBe(1);

            // scrollIntoView should not be called immediately due to the 100ms timer
            expect(scrollIntoViewMock).not.toHaveBeenCalled();

            vi.advanceTimersByTime(100);

            expect(getElementByIdSpy).toHaveBeenCalledWith('student-card-1');
            expect(scrollIntoViewMock).toHaveBeenCalledWith({ behavior: 'smooth', block: 'center', inline: 'center' });
        });

        it('scrolls immediately if no tab or view change is needed', () => {
            uiState.activeTab = 'R';
            uiState.currentView = 'board';

            uiState.scrollToStudent({ id: 1, schulform: 'R' } as Student);

            expect(uiState.currentView).toBe('board');
            expect(uiState.activeTab).toBe('R');
            expect(uiState.searchHighlightedStudentId).toBe(1);

            // scrollIntoView should be called immediately
            expect(getElementByIdSpy).toHaveBeenCalledWith('student-card-1');
            expect(scrollIntoViewMock).toHaveBeenCalledWith({ behavior: 'smooth', block: 'center', inline: 'center' });
        });

        it('clears searchHighlightedStudentId after 2000ms', () => {
            uiState.activeTab = 'R';
            uiState.currentView = 'board';

            uiState.scrollToStudent({ id: 1, schulform: 'R' } as Student);

            expect(uiState.searchHighlightedStudentId).toBe(1);

            vi.advanceTimersByTime(2000);

            expect(uiState.searchHighlightedStudentId).toBeNull();
        });

        it('handles consecutive calls to scrollToStudent correctly by clearing timers', () => {
            uiState.activeTab = 'H';
            uiState.currentView = 'dashboard';

            // First call
            uiState.scrollToStudent({ id: 1, schulform: 'R' } as Student);

            // Advance time slightly, but not enough to trigger scroll
            vi.advanceTimersByTime(50);

            // Second call
            uiState.scrollToStudent({ id: 2, schulform: 'R' } as Student);

            // The first scroll timer should be cancelled, so advancing another 50ms should not trigger scroll for student 1
            vi.advanceTimersByTime(50);
            expect(scrollIntoViewMock).not.toHaveBeenCalled();

            // Advance another 50ms to trigger the second scroll (total 100ms since second call)
            // Note: student 2 is not mocked in getElementByIdSpy so scrollIntoViewMock won't be called,
            // but we can check the searchHighlightedStudentId
            vi.advanceTimersByTime(50);
            expect(uiState.searchHighlightedStudentId).toBe(2);
            expect(getElementByIdSpy).toHaveBeenCalledWith('student-card-2');
        });
    });
});
