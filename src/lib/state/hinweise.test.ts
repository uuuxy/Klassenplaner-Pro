import { describe, expect, it } from 'vitest';
import type { Student } from '../types';
import { domainState } from './domain.svelte';
import { sammleHinweise } from './hinweise';
import { sammleWarnungen } from './warnungen.svelte';

function mk(id: number, name: string, zugewiesenZu: string | null, opts: Partial<Student> = {}): Student {
    return {
        id, nachname: name, vorname: '', fullname: name, geschlecht: 'M', alteKlasse: '6a',
        w1: '', w2: '', w3: '', dn1: '', dn2: '', schulform: 'R', bku: false, spanisch: false, hasFSP: false,
        zugewiesenZu, isLocked: false, rawData: {}, ...opts
    };
}

function setze(alle: Student[], klassen: [name: string, max: number][]) {
    domainState.selectProfile('j7');
    domainState.rawStudentsData = alle;
    domainState.allNamesInList = new Set(alle.map(s => s.fullname.toLowerCase()));
    domainState.klassen = klassen.map(([name, max]) => ({ name, typ: name[2], max, targetSpan: 0, mitglieder: [] }));
    domainState.klassen.forEach(k => k.mitglieder.push(...domainState.rawStudentsData.filter(s => s.zugewiesenZu === k.name)));
}

/** Eine Einteilung, an der alles auf einmal nicht stimmt. */
function durcheinander() {
    setze([
        mk(1, 'Abel Anna', '07R1', { w1: 'Berg Bea', dn1: 'Berg Bea', geschlechtGeraten: true }),
        mk(2, 'Berg Bea', '07R1', { w1: 'Berg Bea' }),
        mk(3, 'Coban Cem', '07R1', { w1: 'Niemand Nie', w2: 'Haas Hugo' }),
        mk(4, 'Dorn Lena', '07R1', { w1: 'Lena' }),
        mk(5, 'Ebel Lena', '07R1'),
        mk(6, 'Haas Hugo', '07H1', { schulform: 'H' }),
        mk(7, 'Offen Olga', null, { schulform: 'schwebend' }),
        ...Array.from({ length: 16 }, (_, i) => mk(20 + i, `Kind${i} K`, '07R1', { bku: true, spanisch: true }))
    ], [['07R1', 10], ['07R2', 10], ['07H1', 20]]);
}

describe('sammleHinweise', () => {
    it('sagt nichts, wo alles stimmt', () => {
        setze([mk(1, 'Abel Anna', '07R1', { w1: 'Berg Bea' }), mk(2, 'Berg Bea', '07R1')], [['07R1', 10]]);
        expect(sammleHinweise()).toEqual([]);
    });

    it('verschweigt nichts, was die Prüfung findet, und nennt das Falsche vor dem Auffälligen', () => {
        durcheinander();
        const { spanischSpanne, ...listen } = sammleWarnungen();
        const gefunden = Object.entries(listen).filter(([, liste]) => liste.length > 0).map(([art]) => art);
        // Musikprofile und die feste IB-Klasse gibt es nur in Jahrgang 5. Alles andere kommt hier vor.
        expect(Object.keys(listen).filter(art => !gefunden.includes(art))).toEqual(['grosseSammelklasse', 'ibAusserhalb', 'profilWarnungen']);
        expect(spanischSpanne).toBe(16);

        const hinweise = sammleHinweise();
        expect(hinweise).toHaveLength(gefunden.length + 1);
        expect(hinweise.map(h => h.schwer)).toEqual(hinweise.map(h => h.schwer).sort((a, b) => Number(b) - Number(a)));
        for (const h of hinweise) expect(h.anzahl, h.titel).toBeGreaterThan(0);
    });

    it('nennt zu jedem Hinweis über ein Kind auch das Kind, damit ein Klick dorthin führt', () => {
        durcheinander();
        const zu = (titel: string) => sammleHinweise().find(h => h.titel === titel)!.eintraege.map(e => e.kind?.id);
        expect(zu('Trennungs-Konflikte')).toEqual([1]);
        // „Lena“ passt auf zwei Kinder: Das ist nicht unbekannt, und es steht nur einmal da.
        expect(zu('Unbekannte Namen')).toEqual([3]);
        expect(zu('Mehrdeutige Namen')).toEqual([4]);
        expect(zu('Zweig steht nicht fest')).toEqual([7]);
        expect(zu('Geschlecht geschätzt')).toEqual([1]);
        expect(zu('Überfüllte Klassen')).toEqual([undefined]);
    });

    it('spricht auch bei einer einzigen Klasse und einem einzigen Kind richtig', () => {
        const zweiPlaetze = mk(1, 'Abel Anna', '07R1', { hasFSP: true });
        const texte = () => sammleHinweise().flatMap(h => [h.text, ...h.eintraege.map(e => e.text)]).join(' ');
        setze([zweiPlaetze], [['07R1', 1]]);
        expect(texte()).toContain('2 von 1 Plätzen belegt, 1 Kind ');
        expect(texte()).toContain('Die Klasse hat 1 Platz, gebraucht werden 2. Abhilfe: 2 Plätze je Klasse oder eine 2. Klasse.');
        setze([zweiPlaetze, mk(2, 'Berg Bea', '07R2')], [['07R1', 1], ['07R2', 1]]);
        expect(texte()).toContain('Die 2 Klassen haben zusammen 2 Plätze, gebraucht werden 3.');
    });

    it('meldet in der Förderstufe, wenn die IB-Klasse größer wird oder eines ihrer Kinder woanders sitzt', () => {
        const ib = (id: number, name: string, klasse: string, opts: Partial<Student> = {}) => mk(id, name, klasse, { schulform: 'H', hasFSP: true, ...opts });
        const zeige = (alle: Student[]) => {
            setze(alle, [['05F1', 3], ['05F2', 3]]);
            domainState.selectProfile('j5');
            domainState.klassen = domainState.klassen.map(k => ({ ...k, typ: 'H', max: 3 }));
            return sammleHinweise().map(h => [h.schwer, h.titel, ...h.eintraege.map(e => e.text)]);
        };
        // Vier von drei Plätzen, aber nur durch die IB-Kinder: Das ist so gewollt und kein Fehler.
        expect(zeige([ib(1, 'Abel Anna', '05F1'), ib(2, 'Berg Bea', '05F1'), mk(3, 'Coban Cem', '05F2', { schulform: 'H' })]))
            .toEqual([[false, 'IB-Klasse größer als eingestellt', '4 von 3 Plätzen belegt, 2 Kinder']]);
        // Kommt jemand hinzu, der nicht dorthin gehört, ist sie überfüllt.
        expect(zeige([ib(1, 'Abel Anna', '05F1'), ib(2, 'Berg Bea', '05F1'), mk(3, 'Coban Cem', '05F1', { schulform: 'H' }), mk(4, 'Dorn Dana', '05F2', { schulform: 'H' })])[0])
            .toEqual([true, 'Überfüllte Klassen', '5 von 3 Plätzen belegt, 3 Kinder']);
        expect(zeige([ib(1, 'Abel Anna', '05F1'), ib(2, 'Berg Bea', '05F2', { dn1: 'Abel Anna' })]))
            .toEqual([[false, 'IB-Kinder nicht in der IB-Klasse', 'Gehört in 05F1, sitzt in 05F2. Soll von Abel Anna getrennt sein']]);
        domainState.fspSplitModeH = true;
        expect(sammleHinweise()).toEqual([]);
        domainState.fspSplitModeH = false;
    });

    it('nimmt den Hinweis zurück, sobald der Zweig eingetragen ist', () => {
        setze([mk(1, 'Offen Olga', null, { schulform: 'schwebend', statusUngeklaert: true })], [['07R1', 10]]);
        expect(sammleHinweise().map(h => h.titel)).toContain('Zweig steht nicht fest');
        domainState.updateStudent(1, { schulform: 'R' });
        expect(sammleHinweise()).toEqual([]);
        expect(domainState.rawStudentsData[0].zugewiesenZu).toBe('07R1');
    });
});
