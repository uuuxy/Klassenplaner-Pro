import { describe, it, expect } from 'vitest';
import { shuffleAndDistribute } from './distributor';
import type { Student, Klasse, SchoolFormSettings } from '../types';

/**
 * Sichert die Regel des J5-Profils ab: Bläserkinder gehören nach 05G1,
 * Singklassenkinder nach 05G2, und zwar auch dann, wenn Freundschaftswünsche in
 * die andere Richtung ziehen. Die Wünsche werden weiterhin berücksichtigt – aber
 * nicht auf Kosten der Profilklasse.
 */

function mk(id: number, opts: Partial<Student> = {}): Student {
    return {
        id, nachname: `N${id}`, vorname: `V${id}`, fullname: `N${id} V${id}`,
        geschlecht: id % 2 ? 'M' : 'W', alteKlasse: '4a',
        w1: '', w2: '', w3: '', dn1: '', dn2: '',
        schulform: 'R', bku: false, spanisch: false, hasFSP: false,
        zugewiesenZu: null, isLocked: false, rawData: {}, customTags: {}, ...opts
    };
}

const einstellungen: SchoolFormSettings = {
    prioritaetWuensche: 'ausgewogen', strengesBkuLimit: true,
    geschlechtAusgleichen: true, spanischAusgleichen: true
};

/** Ein Jahrgang mit 14 Bläser- und 18 Singklassenkindern. */
function jahrgang(): Student[] {
    return Array.from({ length: 153 }, (_, i) => {
        const nr = i + 1;
        const tags: Record<string, boolean> = {};
        if (nr <= 14) tags['Bläserklasse'] = true;
        else if (nr <= 32) tags['Singklasse'] = true;
        return mk(nr, { customTags: tags });
    });
}

function verteile(schueler: Student[], kapazitaet = 30) {
    return shuffleAndDistribute(schueler, [], {
        numR: 5, numH: 0, settingsR: einstellungen, settingsH: einstellungen,
        fspSplitModeR: false, fspSplitModeH: false, customCapacities: {},
        scope: 'ALL', regenerateRandom: true, profile: 'j5',
        defaultMaxGym: kapazitaet, defaultMaxFoe: 23
    });
}

const mitTag = (klassen: Klasse[], name: string, tag: string) =>
    klassen.find(k => k.name === name)!.mitglieder.filter(m => m.customTags?.[tag]).length;

describe('J5-Profilklassen', () => {
    it('setzt alle Profilkinder in ihre Klasse, auch bei knapper Kapazität', () => {
        // 153 Schüler auf 150 Plätze: Die gemischten Klassen laufen über, die
        // Profilzuordnung muss trotzdem halten.
        const { klassen } = verteile(jahrgang(), 30);

        expect(mitTag(klassen, '05G1', 'Bläserklasse')).toBe(14);
        expect(mitTag(klassen, '05G2', 'Singklasse')).toBe(18);
        // Kein Profilkind in der jeweils fremden oder in einer gemischten Klasse.
        expect(mitTag(klassen, '05G2', 'Bläserklasse')).toBe(0);
        expect(mitTag(klassen, '05G1', 'Singklasse')).toBe(0);
        for (const name of ['05G3', '05G4', '05G5']) {
            expect(mitTag(klassen, name, 'Bläserklasse'), name).toBe(0);
            expect(mitTag(klassen, name, 'Singklasse'), name).toBe(0);
        }
    });

    it('lässt sich von Wünschen über die Profilgrenze nicht herausziehen', () => {
        // Der reale Fall: Das Bläserkind wünscht sich seinen Grundschulfreund, und
        // der spielt kein Instrument. Bis diese Regel eingebaut war, wanderte die
        // ganze Wunschkette als Block in eine gemischte Klasse - das Bläserkind also
        // aus seiner Bläserklasse heraus.
        const schueler = jahrgang();
        for (let i = 0; i < 32; i++) {
            const freund = schueler[40 + i];           // sicher ohne Profil
            schueler[i].w1 = freund.fullname;
            freund.w1 = schueler[i].fullname;
        }

        const { klassen } = verteile(schueler, 30);

        expect(mitTag(klassen, '05G1', 'Bläserklasse')).toBe(14);
        expect(mitTag(klassen, '05G2', 'Singklasse')).toBe(18);
        for (const name of ['05G3', '05G4', '05G5']) {
            expect(mitTag(klassen, name, 'Bläserklasse'), name).toBe(0);
            expect(mitTag(klassen, name, 'Singklasse'), name).toBe(0);
        }
    });

    it('erfüllt Wünsche weiterhin, wo sie erfüllbar sind', () => {
        // Wünsche innerhalb derselben Gruppe stehen der Profilzuordnung nicht im Weg
        // und müssen deshalb fast vollständig aufgehen.
        const schueler = jahrgang();
        for (let i = 0; i < schueler.length - 1; i += 2) {
            schueler[i].w1 = schueler[i + 1].fullname;
            schueler[i + 1].w1 = schueler[i].fullname;
        }

        const { students } = verteile(schueler, 30);
        const nachName = new Map(students.map(s => [s.fullname, s]));
        const mitWunsch = students.filter(s => s.w1);
        const erfuellt = mitWunsch.filter(s => {
            const partner = nachName.get(s.w1);
            return partner?.zugewiesenZu && partner.zugewiesenZu === s.zugewiesenZu;
        });

        expect(erfuellt.length / mitWunsch.length).toBeGreaterThan(0.95);
    });

    it('gilt nicht für die Förderstufe – dort gibt es keine Profilklassen', () => {
        const foerder = Array.from({ length: 40 }, (_, i) =>
            mk(i + 1, { schulform: 'H', customTags: { 'Bläserklasse': i < 5 } }));

        const ergebnis = shuffleAndDistribute(foerder, [], {
            numR: 0, numH: 3, settingsR: einstellungen, settingsH: einstellungen,
            fspSplitModeR: false, fspSplitModeH: false, customCapacities: {},
            scope: 'ALL', regenerateRandom: true, profile: 'j5',
            defaultMaxGym: 30, defaultMaxFoe: 23
        });

        // 05F1 und 05F2 dürfen ganz normal befüllt werden.
        const belegt = ergebnis.klassen.filter(k => k.typ === 'H' && k.mitglieder.length > 0);
        expect(belegt.length).toBeGreaterThan(1);
    });

    it('ein Musikhäkchen bindet ein Kind der Förderstufe an keine Klasse', () => {
        // Das Häkchen zog beide in die 05F1, obwohl es dort keine Bläserklasse gibt, und wog
        // dabei schwerer als die Trennung.
        const foerder = Array.from({ length: 30 }, (_, i) => mk(i + 1, {
            schulform: 'H', customTags: { 'Bläserklasse': i < 2 }, dn1: i === 0 ? 'N2 V2' : ''
        }));
        const { students } = shuffleAndDistribute(foerder, [], {
            numR: 0, numH: 3, settingsR: einstellungen, settingsH: einstellungen,
            fspSplitModeR: false, fspSplitModeH: false, customCapacities: {},
            scope: 'ALL', regenerateRandom: true, profile: 'j5',
            defaultMaxGym: 30, defaultMaxFoe: 23
        });
        expect(students[0].zugewiesenZu).not.toBe(students[1].zugewiesenZu);
    });
});
