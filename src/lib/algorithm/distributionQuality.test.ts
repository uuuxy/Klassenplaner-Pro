import { describe, it, expect } from 'vitest';
import type { Student, Klasse } from '../types';
import { shuffleAndDistribute } from './distributor';
import { nachoptimiere } from './nachoptimierung';
import { addToMap } from './namensIndex';
import { getEffectiveSize } from './klassen';
import { calculateGlobalScore } from './bewertung';

/**
 * Qualitäts-Sicherung der Verteilung.
 *
 * Diese Tests prüfen nicht einzelne Score-Formeln, sondern das ERGEBNIS an einem
 * realistischen Jahrgang: harte Randbedingungen (Kapazität, Trennungen, BKU-Limit)
 * müssen eingehalten werden, und die Wunscherfüllung darf nicht unter eine Untergrenze
 * fallen. Damit fällt eine Verschlechterung der Verteilungsqualität sofort auf.
 */

const SETTINGS = {
    prioritaetWuensche: 'ausgewogen' as const,
    strengesBkuLimit: true,
    geschlechtAusgleichen: true,
    spanischAusgleichen: true
};

function mkStudent(id: number, schulform: string, opts: Partial<Student> = {}): Student {
    const pad = String(id).padStart(3, '0');
    return {
        id,
        nachname: `Nach${pad}`,
        vorname: `Vor${pad}`,
        fullname: `Nach${pad} Vor${pad}`,
        geschlecht: id % 2 === 0 ? 'M' : 'W',
        alteKlasse: `6${'abcd'[id % 4]}`,
        w1: '', w2: '', w3: '', dn1: '', dn2: '',
        schulform, bku: false, spanisch: false, hasFSP: false,
        zugewiesenZu: null, isLocked: false, rawData: {}, ...opts
    };
}

/** 200 Realschule + 100 Hauptschule, mit FSP, BKU, Spanisch, Wünschen und Trennungen. */
function buildJahrgang(): Student[] {
    const students: Student[] = [];
    for (let i = 0; i < 300; i++) {
        students.push(mkStudent(i + 1, i < 200 ? 'R' : 'H', {
            hasFSP: i % 25 === 0,
            bku: i < 200 && i % 4 === 0,
            spanisch: i < 200 && i % 3 === 0
        }));
    }
    students.forEach((s, i) => {
        const pool = students.filter(o => o.schulform === s.schulform && o.id !== s.id);
        s.w1 = pool[(i * 7 + 3) % pool.length].fullname;
        s.w2 = pool[(i * 13 + 5) % pool.length].fullname;
        if (i % 3 === 0) s.w3 = pool[(i * 17 + 11) % pool.length].fullname;
        if (i % 6 === 0) s.dn1 = pool[(i * 29 + 7) % pool.length].fullname;
    });
    return students;
}

function verteile(students: Student[], numR = 7, numH = 4) {
    return shuffleAndDistribute(students.map(s => ({ ...s })), [], {
        numR, numH,
        settingsR: SETTINGS, settingsH: SETTINGS,
        fspSplitModeR: false, fspSplitModeH: false,
        customCapacities: {}, scope: 'ALL', regenerateRandom: true, profile: 'j7'
    });
}

function nochmalOptimieren(klassen: Klasse[]) {
    const nameMap = new Map<string, Student[]>();
    klassen.forEach(k => k.mitglieder.forEach(m => addToMap(nameMap, m)));
    nachoptimiere(klassen, {
        settingsR: SETTINGS, settingsH: SETTINGS, fspSplitModeR: false, fspSplitModeH: false,
        profile: 'j7', grundschuleGroups: new Map(), nameMap
    });
}

function auswerten(klassen: Klasse[], students: Student[]) {
    const klasseVon = new Map<number, string | null>();
    students.forEach(s => klasseVon.set(s.id, s.zugewiesenZu));
    const nachName = new Map<string, Student[]>();
    students.forEach(s => {
        const k = s.fullname.toLowerCase();
        if (!nachName.has(k)) nachName.set(k, []);
        nachName.get(k)!.push(s);
    });
    const partner = (name: string, form: string) =>
        (nachName.get(name.toLowerCase()) || []).find(p => p.schulform === form);

    let w1Ges = 0, w1Erf = 0, trennungsbrueche = 0, ohneWunschkind = 0;
    for (const s of students) {
        const meine = klasseVon.get(s.id);
        const wunschkinder = [s.w1, s.w2, s.w3].flatMap(w => (w && partner(w, s.schulform)) || []);
        if (wunschkinder.length > 0 && !wunschkinder.some(p => klasseVon.get(p.id) === meine)) ohneWunschkind++;
        if (s.w1) {
            const t = partner(s.w1, s.schulform);
            if (t) {
                w1Ges++;
                if (meine && klasseVon.get(t.id) === meine) w1Erf++;
            }
        }
        for (const dn of [s.dn1, s.dn2]) {
            if (!dn) continue;
            const t = partner(dn, s.schulform);
            if (t && meine && klasseVon.get(t.id) === meine) trennungsbrueche++;
        }
    }

    return {
        w1Prozent: w1Ges > 0 ? (w1Erf / w1Ges) * 100 : 0,
        trennungsbrueche,
        ohneWunschkind,
        ueberfuellt: klassen.filter(k => getEffectiveSize(k) > k.max),
        bkuUeberLimit: klassen.filter(k => k.typ === 'R' && k.mitglieder.filter(m => m.bku).length > 15)
    };
}

describe('Verteilungsqualität', () => {
    it('verletzt bei einem realistischen Jahrgang keine harte Randbedingung', () => {
        const res = verteile(buildJahrgang());
        const q = auswerten(res.klassen, res.students);

        // Kapazität ist eine physische Grenze – niemals überschreitbar.
        expect(
            q.ueberfuellt.map(k => `${k.name}: ${getEffectiveSize(k)}/${k.max}`)
        ).toEqual([]);
        // Trennungswünsche sind ein K.O.-Kriterium.
        expect(q.trennungsbrueche).toBe(0);
        expect(q.bkuUeberLimit.map(k => k.name)).toEqual([]);

        // Jeder Schüler landet in genau einer Klasse seines eigenen Zweigs.
        expect(res.students.filter(s => s.zugewiesenZu).length).toBe(300);
        for (const s of res.students) {
            const k = res.klassen.find(kl => kl.name === s.zugewiesenZu);
            expect(k, `${s.fullname} hat keine gültige Klasse`).toBeDefined();
            expect(k!.typ).toBe(s.schulform);
        }
    }, 600000);

    it('lässt kaum ein Kind ohne Wunschkind und hält die Erstwünsche über der Untergrenze', () => {
        // Beobachtet 5-9 von 300 Kindern ohne Wunschkind bei ~76 % erfüllten Erstwünschen.
        // Vorher waren es rund 19 Kinder bei ~80 %: Die Bewertung kannte nur die Summe der
        // Wünsche. Beide Grenzen liegen neben der Streuung, eine echte Verschlechterung
        // fangen sie trotzdem.
        const res = verteile(buildJahrgang());
        const q = auswerten(res.klassen, res.students);
        expect(q.ohneWunschkind).toBeLessThanOrEqual(13);
        expect(q.w1Prozent).toBeGreaterThan(71);
    }, 600000);

    it('Nachoptimierung verbessert den Score und verletzt keine Randbedingung', () => {
        const students = buildJahrgang();
        const res = verteile(students);

        // Zwischendurch nimmt die Nachoptimierung Verschlechterungen in Kauf, am Ende
        // stellt sie aber den besten gesehenen Stand her – notfalls die Vorlage.
        const vorher = calculateGlobalScore(
            res.klassen, SETTINGS, SETTINGS, false, false, 'j7', new Map()
        );
        nochmalOptimieren(res.klassen);
        const nachher = calculateGlobalScore(
            res.klassen, SETTINGS, SETTINGS, false, false, 'j7', new Map()
        );
        expect(nachher).toBeLessThanOrEqual(vorher);

        // Harte Randbedingungen bleiben gewahrt.
        const q = auswerten(res.klassen, res.students);
        expect(q.ueberfuellt.map(k => k.name)).toEqual([]);
        expect(q.trennungsbrueche).toBe(0);
    }, 600000);

    it('Nachoptimierung verschiebt keine fixierten Schüler', () => {
        const students = buildJahrgang();
        const res = verteile(students);

        // Jeden zweiten Schüler fixieren und die Zuordnung merken.
        const fixiert = new Map<number, string | null>();
        res.students.forEach((s, i) => {
            if (i % 2 === 0) {
                s.isLocked = true;
                fixiert.set(s.id, s.zugewiesenZu);
            }
        });

        nochmalOptimieren(res.klassen);

        for (const s of res.students) {
            if (fixiert.has(s.id)) {
                expect(s.zugewiesenZu, `${s.fullname} wurde trotz Fixierung verschoben`)
                    .toBe(fixiert.get(s.id));
            }
        }
    }, 600000);

    it('bündelt IB/FSP-Schüler, ohne die Sammelklasse zu überfüllen', () => {
        const res = verteile(buildJahrgang());
        const rKlassen = res.klassen.filter(k => k.typ === 'R');
        const mitFsp = rKlassen.filter(k => k.mitglieder.some(m => m.hasFSP));

        // Bündelung: der Grossteil sitzt in EINER Klasse ...
        const groesste = Math.max(...mitFsp.map(k => k.mitglieder.filter(m => m.hasFSP).length));
        const gesamtFsp = res.students.filter(s => s.schulform === 'R' && s.hasFSP).length;
        expect(groesste / gesamtFsp).toBeGreaterThanOrEqual(0.5);

        // ... aber die Kapazität bleibt gewahrt (früher lief die Sammelklasse über,
        // weil der Bündelungs-Magnet die Kapazitätsstrafe überstimmte).
        for (const k of mitFsp) {
            expect(getEffectiveSize(k), `${k.name} überfüllt`).toBeLessThanOrEqual(k.max);
        }
    }, 600000);

    it('bewertet Geschlecht nur für M/W – "divers" verzerrt die Balance nicht', () => {
        const students: Student[] = [];
        for (let i = 0; i < 60; i++) {
            students.push(mkStudent(i + 1, 'R', { geschlecht: i < 20 ? 'M' : i < 40 ? 'W' : 'D' }));
        }
        const res = verteile(students, 3, 1);
        for (const k of res.klassen.filter(k => k.typ === 'R')) {
            const m = k.mitglieder.filter(x => x.geschlecht === 'M').length;
            const w = k.mitglieder.filter(x => x.geschlecht === 'W').length;
            expect(Math.abs(m - w)).toBeLessThanOrEqual(3);
        }
        expect(res.students.filter(s => s.zugewiesenZu).length).toBe(60);
    }, 600000);
});
