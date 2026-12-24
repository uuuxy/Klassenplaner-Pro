import { describe, it, expect, vi, beforeEach } from 'vitest';
import { assignUnassignedWithScoring, shuffleAndDistribute } from './distributor';
import { calculateGlobalScore } from './bewertung';

/**
 * Der Verteiler zieht seinen Zufall aus secureRandom. Ungeseedet fiel der
 * FSP-Bündelungstest in etwa einem von 25 Läufen durch – das Ergebnis lag
 * dann bei 5 statt 6 und "verify" war kein verlässliches Signal mehr. Hier
 * ersetzt ein deterministischer Generator (Mulberry32, wie im Score-Orakel)
 * den Kryptozufall; vor jedem Test wird er auf denselben Startwert gesetzt.
 */
let zufallsstand = 0;
vi.mock('../utils/mathUtils', () => ({
    secureRandom: () => {
        zufallsstand = (zufallsstand + 0x6D2B79F5) >>> 0;
        let t = zufallsstand;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
}));
beforeEach(() => { zufallsstand = 20260829; });
import type { Student, Klasse, SchoolFormSettings } from '../types';

/**
 * Prüft die Regeln aus docs/Sortierprinzipien.md am echten Verteiler statt an
 * einzelnen Funktionen: Für jede Regel wird ein Jahrgang gebaut, verteilt und das
 * Ergebnis gemessen.
 *
 * Diese Tests sind aus einem Audit entstanden. Sie beschreiben, was die Verteilung
 * zusichert – wer eine Gewichtung in bewertung.ts verschiebt, sieht hier sofort,
 * welche Zusicherung er dabei bricht.
 */

function mk(id: number, o: Partial<Student> = {}): Student {
    return {
        id, nachname: `N${id}`, vorname: `V${id}`, fullname: `N${id} V${id}`,
        geschlecht: id % 2 ? 'M' : 'W', alteKlasse: '4a',
        w1: '', w2: '', w3: '', dn1: '', dn2: '',
        schulform: 'R', bku: false, spanisch: false, hasFSP: false,
        zugewiesenZu: null, isLocked: false, rawData: {}, customTags: {}, ...o
    };
}

const einstellungen = (o: Partial<SchoolFormSettings> = {}): SchoolFormSettings => ({
    prioritaetWuensche: 'ausgewogen', strengesBkuLimit: true,
    geschlechtAusgleichen: true, spanischAusgleichen: true, ...o
});

function verteile(schueler: Student[], o: Record<string, any> = {}) {
    return shuffleAndDistribute(schueler, o.currentKlassen ?? [], {
        numR: o.numR ?? 4, numH: o.numH ?? 0,
        settingsR: einstellungen(o.einstellungen), settingsH: einstellungen(o.einstellungen),
        fspSplitModeR: o.fspSplitModeR ?? false, fspSplitModeH: o.fspSplitModeH ?? false,
        customCapacities: {}, scope: o.scope ?? 'ALL', regenerateRandom: true,
        profile: o.profile ?? 'j7', defaultMaxGym: o.maxGym, defaultMaxFoe: o.maxFoe
    });
}

/** Vollname -> zugewiesene Klasse. */
const klasseVon = (students: Student[]) => new Map(students.map(s => [s.fullname, s.zugewiesenZu]));
const rKlassen = (klassen: Klasse[]) => klassen.filter(k => k.typ === 'R');
const effektiv = (k: Klasse) => k.mitglieder.reduce((a, m) => a + (m.hasFSP ? 2 : 1), 0);

describe('Trennungen', () => {
    it('werden bei ausreichender Kapazität ausnahmslos eingehalten', () => {
        const s = Array.from({ length: 60 }, (_, i) => mk(i + 1));
        for (let i = 0; i < 15; i++) s[i].dn1 = s[i + 30].fullname;

        const k = klasseVon(verteile(s, { numR: 4, maxGym: 20 }).students);

        for (let i = 0; i < 15; i++) {
            expect(k.get(s[i].fullname), `Paar ${i}`).not.toBe(k.get(s[i + 30].fullname));
        }
    });

    it('gelten beidseitig, auch wenn nur eine Seite sie eingetragen hat', () => {
        const s = Array.from({ length: 40 }, (_, i) => mk(i + 1));
        s[0].dn1 = s[20].fullname;   // s[20] nennt s[0] nicht

        const k = klasseVon(verteile(s, { numR: 4, maxGym: 15 }).students);

        expect(k.get(s[0].fullname)).not.toBe(k.get(s[20].fullname));
    });

    it('schlagen einen gleichzeitig eingetragenen Wunsch', () => {
        const s = Array.from({ length: 30 }, (_, i) => mk(i + 1));
        s[0].w1 = s[1].fullname;
        s[0].dn1 = s[1].fullname;

        const k = klasseVon(verteile(s, { numR: 3, maxGym: 12 }).students);

        expect(k.get(s[0].fullname)).not.toBe(k.get(s[1].fullname));
    });

    it.each([4, 12, 24])('halten auch bei "absolut", wenn dort %i Fixierte nur dieses eine Kind als Freund haben', warten => {
        // Jedes wartende Kind bringt 48.000 Punkte. Eine Trennung wog 200.000, ab vier Kindern
        // saß das beliebte also neben dem, von dem es getrennt sein soll.
        const s = Array.from({ length: 90 }, (_, i) => mk(i + 1));
        const [beliebt, feind, ...rest] = s;
        beliebt.dn1 = feind.fullname;
        for (const wartend of [feind, ...rest.slice(0, warten)]) Object.assign(wartend, { isLocked: true, zugewiesenZu: '07R1' });
        for (const wartend of rest.slice(0, warten)) wartend.w1 = beliebt.fullname;
        beliebt.w1 = rest[0].fullname;

        const k = klasseVon(verteile(s, { numR: 3, einstellungen: { prioritaetWuensche: 'absolut' } }).students);
        expect(k.get(beliebt.fullname)).not.toBe('07R1');
    });

    it('werden dort verletzt, wo es die wenigsten sind, wenn überall eine im Weg steht', () => {
        // Drei Kinder in 07R1, eines in 07R2 und zwei in 07R3 sollen nicht mit N1 zusammensitzen.
        const s = Array.from({ length: 30 }, (_, i) => mk(i + 1, i ? { isLocked: true, zugewiesenZu: `07R${i % 3 + 1}` } : {}));
        for (const nr of [3, 6, 9, 1, 2, 5]) s[nr].dn1 = s[0].fullname;
        s[0].w1 = s[3].fullname;
        expect(klasseVon(verteile(s, { numR: 3 }).students).get(s[0].fullname)).toBe('07R2');

        // Ein einzelnes neues Kind geht denselben Weg, ohne dass die anderen neu verteilt werden.
        const klassen = ['07R1', '07R2', '07R3'].map((name): Klasse =>
            ({ name, typ: 'R', max: 15, targetSpan: 0, mitglieder: s.filter(m => m.isLocked && m.zugewiesenZu === name) }));
        const neues = { ...s[0] };
        assignUnassignedWithScoring([neues], klassen, einstellungen(), einstellungen(), false, false, 'j7');
        expect(neues.zugewiesenZu).toBe('07R2');
    });
});

describe('Trennungen unter Förderkindern', () => {
    // Bündelung ist ein organisatorischer Wunsch, eine Trennung eine pädagogische
    // Entscheidung. Mit 900.000 gegen 100.000 Punkten gewann trotzdem immer die Bündelung:
    // Zwei IB-Kinder mit eingetragener Trennung landeten in 20 von 20 Läufen zusammen.
    const jahrgang = () => {
        const s = Array.from({ length: 40 }, (_, i) => mk(i + 1, { schulform: 'H', hasFSP: i < 8 }));
        s[0].dn1 = s[1].fullname;
        return s;
    };

    it.each([
        ['j5', { numH: 4, profile: 'j5', maxGym: 30, maxFoe: 23 }],
        ['j7', { numH: 2, profile: 'j7' }]
    ])('wiegen im Profil %s schwerer als die Bündelung', (_, optionen) => {
        for (let lauf = 0; lauf < 5; lauf++) {
            const { students, klassen } = verteile(jahrgang(), optionen);
            const wo = klasseVon(students);
            expect(wo.get('N1 V1')).not.toBe(wo.get('N2 V2'));

            // Gebündelt bleibt, was gebündelt werden darf: höchstens das getrennte Kind sitzt woanders.
            const jeKlasse = klassen.filter(k => k.typ === 'H').map(k => k.mitglieder.filter(m => m.hasFSP).length);
            expect(Math.max(...jeKlasse)).toBe(7);
        }
    });
});

describe('Bündelung der Förderkinder', () => {
    /** Alle haben Freunde quer durch den Jahrgang, auch über die Förderung hinweg: Das zieht die Gruppe auseinander. */
    const jahrgang = (anzahl: number, jedes: number, schulform: string) => {
        const s = Array.from({ length: anzahl }, (_, i) => mk(i + 1, { schulform, hasFSP: i % jedes === 0 }));
        s.forEach((kind, i) => {
            kind.w1 = s[(i * 7 + 3) % anzahl].fullname;
            kind.w2 = s[(i * 5 + 11) % anzahl].fullname;
        });
        return s;
    };
    const jeKlasse = (klassen: Klasse[], typ: string) =>
        klassen.filter(k => k.typ === typ).map(k => k.mitglieder.filter(m => m.hasFSP).length);

    it.each(['ausgewogen', 'hoch', 'absolut'])('braucht so wenige Klassen, wie die Plätze erlauben (Wünsche: %s)', prioritaetWuensche => {
        // Zwölf Förderkinder, höchstens elf passen in eine Klasse. Bei "absolut" saßen sie in
        // allen vier, obwohl das Aufteilen ausgeschaltet war.
        for (let lauf = 0; lauf < 4; lauf++) {
            const { klassen } = verteile(jahrgang(72, 6, 'R'), { numR: 4, einstellungen: { prioritaetWuensche } });
            expect(jeKlasse(klassen, 'R').filter(n => n > 0)).toHaveLength(2);
        }
    });

    it.each(['ausgewogen', 'hoch', 'absolut'])('sammelt in der Förderstufe in der 05F1 (Wünsche: %s)', prioritaetWuensche => {
        for (let lauf = 0; lauf < 4; lauf++) {
            const o = { numH: 4, profile: 'j5', maxFoe: 23, einstellungen: { prioritaetWuensche } };
            expect(jeKlasse(verteile(jahrgang(72, 8, 'H'), o).klassen, 'H')).toEqual([9, 0, 0, 0]);
            // Fünfzehn belegen dreißig von 23 Plätzen. Sie kommen trotzdem alle dorthin und sonst niemand.
            const { klassen } = verteile(jahrgang(60, 4, 'H'), o);
            expect(jeKlasse(klassen, 'H')).toEqual([15, 0, 0, 0]);
            expect(klassen.find(k => k.name === '05F1')!.mitglieder).toHaveLength(15);
        }
    });

    it.each(['ausgewogen', 'hoch', 'absolut'])('schickt bei einer Trennung nur das eine Kind fort (Wünsche: %s)', prioritaetWuensche => {
        // Früher zog es bei "absolut" seine Freunde mit, aus neun wurden vier und fünf.
        for (let lauf = 0; lauf < 4; lauf++) {
            const s = jahrgang(72, 8, 'H');
            s[8].dn1 = s[0].fullname;
            const { klassen } = verteile(s, { numH: 4, profile: 'j5', maxFoe: 23, einstellungen: { prioritaetWuensche } });
            const [sammelklasse, ...andere] = jeKlasse(klassen, 'H');
            expect([sammelklasse, ...andere.sort()]).toEqual([8, 0, 0, 1]);
        }
    });

    it('lässt in der 05F1 kein Förderkind weichen, weil dort jemand von Hand sitzt', () => {
        const s = jahrgang(72, 6, 'H');
        for (const kind of [s[1], s[2], s[3]]) Object.assign(kind, { isLocked: true, zugewiesenZu: '05F1' });
        const { klassen } = verteile(s, { numH: 4, profile: 'j5', maxFoe: 23, einstellungen: { prioritaetWuensche: 'absolut' } });
        expect(jeKlasse(klassen, 'H')).toEqual([12, 0, 0, 0]);
        expect(klassen.find(k => k.name === '05F1')!.mitglieder).toHaveLength(15);
    });

    it('setzt auch ein nachgetragenes Förderkind in die volle 05F1', () => {
        const s = jahrgang(72, 6, 'H');
        const { klassen } = verteile(s, { numH: 4, profile: 'j5', maxFoe: 23 });
        const neues = mk(99, { schulform: 'H', hasFSP: true });
        assignUnassignedWithScoring([neues], klassen, einstellungen(), einstellungen(), false, false, 'j5');
        expect(neues.zugewiesenZu).toBe('05F1');
    });
});

describe('Neu würfeln in nur einem Zweig', () => {
    it('lässt den anderen unberührt, auch wenn dort noch etwas zu verbessern wäre', () => {
        // Zwei Hauptschulklassen, von Hand besetzt. N101 und N121 wünschen sich einander und
        // sitzen getrennt – genau das hat die Nachoptimierung früher ungefragt "verbessert".
        const r = Array.from({ length: 40 }, (_, i) => mk(i + 1, { schulform: 'R' }));
        const h = Array.from({ length: 40 }, (_, i) => mk(i + 101, { schulform: 'H', zugewiesenZu: i < 20 ? '07H1' : '07H2' }));
        h[0].w1 = h[20].fullname;
        h[20].w1 = h[0].fullname;
        const currentKlassen = ['07H1', '07H2'].map(name => (
            { name, typ: 'H', max: 24, targetSpan: 0, mitglieder: h.filter(s => s.zugewiesenZu === name) }
        ));

        const { students, klassen } = verteile([...r, ...h], { numR: 2, numH: 2, currentKlassen, scope: 'R' });
        expect(klasseVon(students.filter(s => s.schulform === 'H'))).toEqual(klasseVon(h));
        expect(klassen.filter(k => k.typ === 'H').map(k => k.mitglieder.length)).toEqual([20, 20]);
        expect(students.filter(s => s.schulform === 'R' && s.zugewiesenZu)).toHaveLength(40);
    });
});

describe('Fixierte Schüler', () => {
    it('bleiben in ihrer Klasse', () => {
        const s = Array.from({ length: 40 }, (_, i) => mk(i + 1));
        for (let i = 0; i < 6; i++) { s[i].isLocked = true; s[i].zugewiesenZu = '07R3'; }
        const vorhanden: Klasse[] = ['07R1', '07R2', '07R3'].map(name =>
            ({ name, typ: 'R', max: 15, mitglieder: [], targetSpan: 0 }));

        const k = klasseVon(verteile(s, { numR: 3, maxGym: 15, currentKlassen: vorhanden }).students);

        for (let i = 0; i < 6; i++) expect(k.get(s[i].fullname), s[i].fullname).toBe('07R3');
    });
});

describe('Förderschwerpunkt', () => {
    const mitFsp = () => Array.from({ length: 48 }, (_, i) => mk(i + 1, { hasFSP: i < 8 }));
    const fspJeKlasse = (klassen: Klasse[]) =>
        rKlassen(klassen).map(k => k.mitglieder.filter(m => m.hasFSP).length);

    it('wird gebündelt, wenn die Aufteilung ausgeschaltet ist', () => {
        const verteilung = fspJeKlasse(verteile(mitFsp(), { numR: 4, maxGym: 20, fspSplitModeR: false }).klassen);
        // Vollständige Bündelung verhindert die Kapazität (FSP zählt doppelt), aber
        // der Schwerpunkt muss klar erkennbar in einer Klasse liegen.
        expect(Math.max(...verteilung)).toBeGreaterThanOrEqual(6);
    });

    it('wird gleichmäßig verteilt, wenn die Aufteilung eingeschaltet ist', () => {
        const verteilung = fspJeKlasse(verteile(mitFsp(), { numR: 4, maxGym: 20, fspSplitModeR: true }).klassen);
        expect(Math.max(...verteilung) - Math.min(...verteilung)).toBeLessThanOrEqual(2);
    });

    it('wird auch in der Förderstufe gleichmäßig verteilt und lässt keine Kleinstklasse übrig', () => {
        // Die 05F1 ist nur beim Bündeln die Sammelklasse. Beim Aufteilen saßen dort trotzdem
        // ausschließlich Förderkinder: fünf, neben drei Klassen mit rund siebzehn Kindern.
        const s = Array.from({ length: 60 }, (_, i) => mk(i + 1, { schulform: 'H', hasFSP: i % 3 === 0 }));
        const { klassen } = verteile(s, { numH: 4, profile: 'j5', maxFoe: 23, fspSplitModeH: true });
        const foerderstufe = klassen.filter(k => k.typ === 'H');
        expect(foerderstufe.map(k => k.mitglieder.filter(m => m.hasFSP).length)).toEqual([5, 5, 5, 5]);
        for (const k of foerderstufe) expect(k.mitglieder.length, k.name).toBe(15);
    });

    it('zählt bei der Kapazität doppelt', () => {
        const s = Array.from({ length: 60 }, (_, i) => mk(i + 1, { hasFSP: i < 12 }));
        const { klassen } = verteile(s, { numR: 4, maxGym: 20 });
        // Ausschlaggebend ist die effektive Belegung, nicht die Kopfzahl.
        for (const k of rKlassen(klassen)) expect(effektiv(k), k.name).toBeLessThanOrEqual(k.max);
    });
});

describe('Mischkriterien', () => {
    it('hält das BKU-Limit von 15 je Realschulklasse ein', () => {
        const s = Array.from({ length: 60 }, (_, i) => mk(i + 1, { bku: i < 40 }));
        const { klassen } = verteile(s, { numR: 4, maxGym: 20 });
        for (const k of rKlassen(klassen)) {
            expect(k.mitglieder.filter(m => m.bku).length, k.name).toBeLessThanOrEqual(15);
        }
    });

    it('verteilt den Überhang gleichmäßig, wenn das BKU-Limit nicht zu halten ist', () => {
        // Mehr BKU-Kinder als Plätze unter dem Limit: Eine Pauschale je Klasse machte jedes
        // weitere Kind umsonst, heraus kam 20/19/15.
        const s = Array.from({ length: 84 }, (_, i) => mk(i + 1, { bku: i < 54 }));
        const je = rKlassen(verteile(s, { numR: 3, maxGym: 30 }).klassen)
            .map(k => k.mitglieder.filter(m => m.bku).length);
        expect(je).toEqual([18, 18, 18]);
    });

    it('verteilt Spanisch gleichmäßig', () => {
        const s = Array.from({ length: 60 }, (_, i) => mk(i + 1, { spanisch: i < 24 }));
        const je = rKlassen(verteile(s, { numR: 4, maxGym: 20 }).klassen)
            .map(k => k.mitglieder.filter(m => m.spanisch).length);
        expect(Math.max(...je) - Math.min(...je)).toBeLessThanOrEqual(2);
    });

    it('mischt die Geschlechter', () => {
        const s = Array.from({ length: 60 }, (_, i) => mk(i + 1, { geschlecht: i < 30 ? 'M' : 'W' }));
        const je = rKlassen(verteile(s, { numR: 4, maxGym: 20 }).klassen)
            .map(k => k.mitglieder.filter(m => m.geschlecht === 'M').length);
        expect(Math.max(...je) - Math.min(...je)).toBeLessThanOrEqual(3);
    });
});

describe('Kapazität', () => {
    it('läuft nicht über, solange Plätze reichen', () => {
        const s = Array.from({ length: 60 }, (_, i) => mk(i + 1));
        const { klassen } = verteile(s, { numR: 4, maxGym: 16 });
        for (const k of klassen) expect(k.mitglieder.length, k.name).toBeLessThanOrEqual(k.max);
    });

    it('wiegt schwerer als alles, was eine überfüllte Klasse anderswo ersparen kann', () => {
        // 96 Kinder ohne Instrument auf drei gemischte Klassen zu 30. Entweder weichen sechs
        // in die halb leere Singklasse aus, oder eine gemischte Klasse nimmt sie zusätzlich auf.
        // Die Strafe galt einmal je Klasse statt je Platz, da gewann die überfüllte Klasse.
        const ohne = Array.from({ length: 96 }, (_, i) => mk(i + 1));
        const klasse = (nr: number, mitglieder: Student[]): Klasse =>
            ({ name: `05G${nr}`, typ: 'R', max: 30, targetSpan: 0, mitglieder });
        const punkte = (singklasse: Student[], gemischt: Student[]) => calculateGlobalScore([
            klasse(1, []), klasse(2, singklasse), klasse(3, gemischt),
            klasse(4, ohne.slice(36, 66)), klasse(5, ohne.slice(66))
        ], einstellungen(), einstellungen(), false, false, 'j5');

        const ausgewichen = punkte(ohne.slice(0, 6), ohne.slice(6, 36));
        const ueberfuellt = punkte([], ohne.slice(0, 36));
        expect(ueberfuellt).toBeGreaterThan(ausgewichen);
    });
});

describe('Musikklassen bei Platzmangel', () => {
    it.each(['ausgewogen', 'absolut'])('nehmen so wenige Kinder ohne Instrument auf wie möglich (Wünsche: %s)', prioritaetWuensche => {
        // 94 Kinder ohne Instrument brauchen 98 Plätze, die gemischten Klassen haben 90. Am
        // wenigsten Kinder müssen ausweichen, wenn es die vier Förderkinder sind, denn sie
        // belegen je zwei Plätze. Die Suche blieb oft bei fünf Kindern stehen, das vierte
        // Förderkind allein in einer gemischten Klasse.
        const kinder = Array.from({ length: 133 }, (_, i) => mk(i + 1, {
            customTags: { 'Bläserklasse': i < 20, 'Singklasse': i >= 20 && i < 39 },
            hasFSP: i >= 39 && i % 24 === 16
        }));
        const ohneMusik = kinder.slice(39);
        expect(ohneMusik.filter(s => s.hasFSP)).toHaveLength(4);
        ohneMusik.forEach((s, i) => {
            s.w1 = ohneMusik[(i * 7 + 3) % 94].fullname;
            s.w2 = ohneMusik[(i * 5 + 11) % 94].fullname;
        });

        for (let lauf = 0; lauf < 3; lauf++) {
            const { klassen } = verteile(kinder.map(s => ({ ...s })), {
                numR: 5, profile: 'j5', maxGym: 30, einstellungen: { prioritaetWuensche }
            });
            const fremd = rKlassen(klassen).slice(0, 2).map(k => k.mitglieder.filter(m => m.id > 39));
            expect(fremd.flat().map(m => m.hasFSP)).toEqual([true, true, true, true]);
            expect(fremd.map(f => f.length).sort()).toEqual([0, 4]);
            for (const k of klassen) expect(effektiv(k), k.name).toBeLessThanOrEqual(30);
        }
    }, 30000); // reichlich, auch wenn der Rechner nebenher beschäftigt ist
});

describe('Wünsche', () => {
    it('erfüllt gegenseitige Wünsche fast vollständig', () => {
        const s = Array.from({ length: 60 }, (_, i) => mk(i + 1));
        for (let i = 0; i < s.length - 1; i += 2) {
            s[i].w1 = s[i + 1].fullname;
            s[i + 1].w1 = s[i].fullname;
        }
        const { students } = verteile(s, { numR: 4, maxGym: 18 });
        const k = klasseVon(students);
        const erfuellt = s.filter(x => k.get(x.w1) === k.get(x.fullname)).length;
        expect(erfuellt / s.length).toBeGreaterThan(0.9);
    });

    it('hält geschlossene Wunschketten zusammen', () => {
        const s = Array.from({ length: 60 }, (_, i) => mk(i + 1));
        for (let i = 0; i < 30; i += 3) {
            s[i].w1 = s[i + 1].fullname;
            s[i + 1].w1 = s[i + 2].fullname;
            s[i + 2].w1 = s[i].fullname;
        }
        const k = klasseVon(verteile(s, { numR: 4, maxGym: 18 }).students);
        let ganz = 0;
        for (let i = 0; i < 30; i += 3) {
            if (k.get(s[i].fullname) === k.get(s[i + 1].fullname)
                && k.get(s[i + 1].fullname) === k.get(s[i + 2].fullname)) ganz++;
        }
        expect(ganz).toBeGreaterThanOrEqual(9);
    });
});

describe('Fehlerhafte Eingaben werfen die Verteilung nicht um', () => {
    const alleZugewiesen = (students: Student[], erwartet: number) =>
        expect(students.filter(s => s.zugewiesenZu).length).toBe(erwartet);

    it('Wunschname existiert nicht', () => {
        const s = Array.from({ length: 30 }, (_, i) => mk(i + 1, { w1: 'Gibt Esnicht' }));
        alleZugewiesen(verteile(s, { numR: 3, maxGym: 12 }).students, 30);
    });

    it('Wunsch auf sich selbst', () => {
        const s = Array.from({ length: 30 }, (_, i) => mk(i + 1));
        s[0].w1 = s[0].fullname;
        alleZugewiesen(verteile(s, { numR: 3, maxGym: 12 }).students, 30);
    });

    it('leere Liste und einzelner Schüler', () => {
        expect(verteile([], { numR: 3, maxGym: 12 }).students).toHaveLength(0);
        alleZugewiesen(verteile([mk(1)], { numR: 3, maxGym: 12 }).students, 1);
    });

    it('Schüler ohne geklärten Zweig bleiben unverteilt', () => {
        const s = [
            ...Array.from({ length: 30 }, (_, i) => mk(i + 1)),
            ...Array.from({ length: 5 }, (_, i) => mk(100 + i, { schulform: 'schwebend' }))
        ];
        const { students } = verteile(s, { numR: 3, maxGym: 15 });
        expect(students.filter(x => x.schulform === 'schwebend' && x.zugewiesenZu)).toHaveLength(0);
    });

    it('Namensgleiche in verschiedenen Zweigen', () => {
        const doppelt = mk(2, { schulform: 'H' });
        doppelt.nachname = 'N1'; doppelt.vorname = 'V1'; doppelt.fullname = 'N1 V1';
        const s = [mk(1, { schulform: 'R' }), doppelt, mk(3, { schulform: 'R', w1: 'N1 V1' })];
        const { students } = verteile(s, { numR: 2, numH: 2, maxGym: 10, maxFoe: 10 });
        expect(students.every(x => x.zugewiesenZu)).toBe(true);
    });
});
