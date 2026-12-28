import { afterEach, expect, it, vi } from 'vitest';
import { ladeHerunter } from './dateien';

afterEach(() => vi.unstubAllGlobals());

// Steht der Verweis beim Klick nicht auf der Seite, lädt Safari nichts herunter. Wird die Adresse
// nicht freigegeben, behält der Browser die Datei im Speicher.
it('klickt einen Verweis, der auf der Seite steht, und räumt ihn wieder weg', () => {
    const ablauf: string[] = [];
    const verweis = { href: '', download: '', click: () => ablauf.push(`Klick auf ${verweis.download} unter ${verweis.href}`) };
    vi.stubGlobal('document', {
        createElement: () => verweis,
        body: { appendChild: () => ablauf.push('dazu'), removeChild: () => ablauf.push('weg') }
    });
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:probe');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(adresse => { ablauf.push(`frei ${adresse}`); });
    ladeHerunter('Inhalt', 'plan.json', 'application/json');
    expect(ablauf).toEqual(['dazu', 'Klick auf plan.json unter blob:probe', 'weg', 'frei blob:probe']);
});
