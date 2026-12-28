import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { klassenlisten, listeAlsCsv, NEUE_KLASSE, spaltenDerListe } from './ausgabe';
import { ladeHerunter } from './dateien';
import { erkenneSpalten, parseCSV, parseCSVRows } from './parser/csvParser';
import { repairStudentData } from './persistence';
import { validateProjectData } from './projectValidation';
import { domainState } from './state/index';
import type { Student } from './types';

vi.mock('./dateien', async original => ({ ...await original<typeof import('./dateien')>(), ladeHerunter: vi.fn() }));

/**
 * Die Ausgaben zeigen die Spalten der eingelesenen Liste. Lange stand darin auch nur, was in der Datei stand: Ein
 * berichtigter Name kam falsch in LUSD an, ein von Hand hinzugefügtes Kind als leere Zeile mit einer Klasse.
 */
const LISTE = [
    'Nachname;Rufname;Geschlecht;Klasse;Schulform;Wunsch 1 Nachname;Wunsch 1 Vorname;Trennung 1;BKU;Spanisch;Förderschwerpunkt;Bemerkung',
    'Ahorn;Mia;weiblich;6a;Realschule;Birke;Tom;Eiche, Lea;ja;nein;;kommt später',
    'Birke;Tom;männlich;6a;Realschule;Ahorn;Mia;;nein;ja;IB Sprache;',
    'Eiche;Lea;weiblich;6b;Realschule;;;;nein;nein;;"sagt ""nie""; oft"',
    'Linde;Max;männlich;6b;Hauptschule;Tanne;Ida;;nein;nein;;',
    'Tanne;Ida;weiblich;6c;Hauptschule;;;;nein;nein;IB;'
];
const KOPF = LISTE[0].split(';');

const alsDatei = (zeilen: string[]) => new TextEncoder().encode(zeilen.join('\n')).buffer as ArrayBuffer;
const lade = async (zeilen: string[], ...rest: [] | [ReturnType<typeof erkenneSpalten>]) => {
    domainState.importCSVFromBuffer(alsDatei(zeilen), ...rest);
    await vi.runAllTimersAsync();
};
/** Die Zeilen der Ausgabe ohne die Überschrift. */
const ausgabe = (spalten = spaltenDerListe()) => parseCSVRows(listeAlsCsv(spalten), ';').slice(1);
const zeile = (name: string) => ausgabe().find(z => z[0] === name);
const kind = (name: string) => domainState.rawStudentsData.find(s => s.nachname === name)!;

beforeEach(async () => {
    vi.useFakeTimers();
    domainState.leere();
    domainState.selectProfile('j7');
    await lade(LISTE);
});
afterEach(() => vi.useRealTimers());

describe('Liste für LUSD und LANIS', () => {
    it('gibt unveränderte Zeilen Zeichen für Zeichen wieder aus', () => {
        expect(spaltenDerListe()).toEqual(KOPF);
        expect(ausgabe()).toEqual(parseCSVRows(LISTE.join('\n'), ';').slice(1));
    });

    it('enthält, was im Programm berichtigt wurde, in der Schreibweise der Liste', () => {
        domainState.updateStudent(kind('Ahorn').id, {
            nachname: 'Ahornblatt', geschlecht: 'M', alteKlasse: '6c', w1: 'Eiche Lea', dn1: '', bku: false, spanisch: true, hasFSP: true
        });
        // „IB Sprache“ sagt etwas über Tom. Für Mia darf nur „IB“ dastehen.
        expect(zeile('Ahornblatt')).toEqual(['Ahornblatt', 'Mia', 'männlich', '6c', 'Realschule', 'Eiche', 'Lea', '', 'nein', 'ja', 'IB', 'kommt später']);
        expect(zeile('Birke')).toEqual(LISTE[2].split(';'));
    });

    it('streicht kein Kreuz, das nur das Programm nicht führt', async () => {
        // BKU und Spanisch zählen nur in der Realschule. Hier ist ein Kind in der Hauptschule, bei einem fehlt der Zweig.
        const liste = ['Nachname;Vorname;Schulform;BKU;Spanisch', 'Ahorn;Mia;R;x;', 'Linde;Max;H;x;x', 'Tanne;Ida;;x;x'];
        await lade(liste);
        expect(domainState.rawStudentsData.map(s => s.bku)).toEqual([true, false, true]);
        const wieInDerListe = parseCSVRows(liste.join('\n'), ';').slice(1);
        expect(ausgabe()).toEqual(wieInDerListe);

        domainState.rawStudentsData = domainState.rawStudentsData.map(s => repairStudentData(JSON.parse(JSON.stringify(s)))); // wie beim Laden
        expect(domainState.rawStudentsData.map(s => s.bku)).toEqual([true, false, true]);
        domainState.updateStudent(kind('Ahorn').id, { schulform: 'H' });
        expect(ausgabe()).toEqual([['Ahorn', 'Mia', 'H', 'x', ''], ...wieInDerListe.slice(1)]);
    });

    it('enthält ein von Hand hinzugefügtes Kind mit allen Angaben', async () => {
        domainState.addStudent({ nachname: 'Zeder', vorname: 'Neo', geschlecht: 'M', alteKlasse: '6d', schulform: 'H', w1: 'Tanne Ida' });
        await vi.runAllTimersAsync();
        expect(zeile('Zeder')).toEqual(['Zeder', 'Neo', 'männlich', '6d', 'Hauptschule', 'Tanne', 'Ida', '', 'nein', 'nein', '', '']);
        expect(ausgabe([NEUE_KLASSE, 'Nachname']).find(z => z[1] === 'Zeder')![0]).toMatch(/^07H/);
    });

    it('zeigt nach dem Aktualisieren den Stand der neuen Liste samt neuer Spalten', () => {
        const neu = LISTE.map((z, i) => `${z.replace('kommt später', 'kommt pünktlich').replace(';6b;Haupt', ';6x;Haupt')};${i ? 100 + i : 'Nummer'}`);
        const davor = kind('Ahorn').zugewiesenZu;
        domainState.smartSyncCSVFromBuffer(alsDatei(neu));
        expect(kind('Ahorn').zugewiesenZu).toBe(davor);
        expect(spaltenDerListe()).toEqual([...KOPF, 'Nummer']);
        expect(ausgabe()).toEqual(parseCSVRows(neu.join('\n'), ';').slice(1));

        domainState.undo();
        expect(spaltenDerListe()).toEqual(KOPF);
        domainState.updateStudent(kind('Linde').id, { vorname: 'Maximilian' });
        expect(zeile('Linde')![1]).toBe('Maximilian');
    });

    it('merkt sich die Spalten mit dem Plan', () => {
        domainState.exportProject();
        const datei = JSON.parse(vi.mocked(ladeHerunter).mock.lastCall![0] as string);
        domainState.leere();
        domainState.importProject(validateProjectData(datei));
        expect(ausgabe()).toEqual(parseCSVRows(LISTE.join('\n'), ';').slice(1));
        // „Rufname“ erkennt das Programm nicht als Vornamen, das hat ihm beim Einlesen jemand gesagt.
        domainState.updateStudent(kind('Ahorn').id, { vorname: 'Mila' });
        expect(zeile('Ahorn')![1]).toBe('Mila');
    });

    it('findet die Spalten auch in Plänen aus älteren Fassungen', async () => {
        domainState.spalten = {};
        domainState.updateStudent(kind('Ahorn').id, { nachname: 'Ahornblatt', vorname: 'Mila', geschlecht: 'M' });
        expect(zeile('Ahornblatt')!.slice(0, 3)).toEqual(['Ahornblatt', 'Mila', 'männlich']);

        const kopf = 'Kind;Klasse;Schulform';
        await lade([kopf, 'Ahorn, Mia;6a;R', 'Birke, Tom;6a;R', 'Eiche, Lea;6b;R'], { ...erkenneSpalten(kopf.split(';')), nachname: 0, vorname: 0, geraten: [] });
        domainState.spalten = {};
        domainState.updateStudent(kind('Ahorn').id, { vorname: 'Mila' });
        expect(ausgabe().map(z => z[0])).toEqual(['Ahorn, Mila', 'Birke, Tom', 'Eiche, Lea']);
    });

    it('schreibt Namen so zusammen, wie die Liste es tut', async () => {
        const kopf = 'Name;Klasse;Schulform';
        await lade([kopf, 'Ahorn, Mia;6a;R', 'Birke, Tom;6a;R'], { ...erkenneSpalten(kopf.split(';')), vorname: 0, geraten: [] });
        expect(kind('Ahorn').vorname).toBe('Mia');
        domainState.updateStudent(kind('Ahorn').id, { vorname: 'Mila' });
        expect(ausgabe()).toEqual([['Ahorn, Mila', '6a', 'R'], ['Birke, Tom', '6a', 'R']]);
    });

    it('trägt nichts in eine Spalte ein, die nur nach ihrer Stelle geraten ist', async () => {
        await lade(['Nachname;Vorname;geboren;gewohnt', 'Ahorn;Mia;1.2.2014;hier', 'Birke;Tom;3.4.2014;dort']);
        domainState.updateStudent(kind('Ahorn').id, { geschlecht: 'M', alteKlasse: '6a' });
        expect(zeile('Ahorn')).toEqual(['Ahorn', 'Mia', '1.2.2014', 'hier']);
    });

    it('lässt ein geratenes Geschlecht leer und schreibt es, sobald es jemand bestätigt', async () => {
        await lade(['Nachname;Vorname;Geschlecht;Schulform', 'Ahorn;Mia;;R', 'Birke;Tom;m;R', 'Eiche;Lea;w;R']);
        expect(kind('Ahorn').geschlechtGeraten).toBe(true);
        expect(zeile('Ahorn')![2]).toBe('');
        domainState.updateStudent(kind('Ahorn').id, { geschlecht: 'W' });
        expect(zeile('Ahorn')![2]).toBe('w');
    });

    it('liest die eigene Ausgabe wieder ein, ohne die neue für die bisherige Klasse zu halten', async () => {
        const wieder = listeAlsCsv([NEUE_KLASSE, ...spaltenDerListe()]).trimEnd().split('\n');
        expect(wieder[0]).toMatch(/^Klasse_neu;Nachname/);
        await lade(wieder);
        expect(domainState.rawStudentsData.map(s => s.alteKlasse)).toEqual(['6a', '6a', '6b', '6b', '6c']);
        expect(spaltenDerListe()).toEqual(KOPF);
    });

    it('ergibt nach vielen Änderungen wieder eingelesen dieselben Kinder', () => {
        let zufall = 7;
        const eins = <T>(aus: readonly T[]) => aus[(zufall = (zufall * 48271) % 2147483647) % aus.length];
        const namen = domainState.rawStudentsData.map(s => s.fullname);
        for (let i = 0; i < 60; i++) {
            domainState.updateStudent(eins(domainState.rawStudentsData).id, eins<Partial<Student>>([
                { geschlecht: eins(['M', 'W']) }, { hasFSP: eins([true, false]) }, { bku: eins([true, false]) }, { spanisch: eins([true, false]) },
                { alteKlasse: eins(['6a', '6b', '']) }, { w1: eins([...namen, '', 'Unbekannt Uwe']) }, { dn1: eins([...namen, '']) }, { schulform: eins(['R', 'H']) }
            ]));
        }
        const wieder = parseCSV(listeAlsCsv(spaltenDerListe()), ['BKU', 'Spanisch'], {
            ...erkenneSpalten(KOPF, ['BKU', 'Spanisch']), vorname: 1, geraten: []
        }).students;
        const angaben = (s: Student) => [s.nachname, s.vorname, s.geschlecht, s.alteKlasse, s.schulform, s.bku, s.spanisch, s.hasFSP, s.rawW1 ?? ''];
        expect(wieder.map(angaben)).toEqual([...domainState.rawStudentsData].map(angaben));
    });
});

describe('Klassenlisten für Excel', () => {
    it('stellt die Klassen nebeneinander und zeigt den Stand des Plans', () => {
        domainState.klassen.filter(k => k.typ === 'H').forEach((k, i) => domainState.benenneKlasse(k.name, `7${'xyz'[i]}`));
        domainState.updateStudent(kind('Linde').id, { vorname: 'Maxim' });
        const [real, haupt] = klassenlisten(['Nachname', 'Rufname']);
        expect([real.name, haupt.name]).toEqual(['Realschule', 'Hauptschule']);
        const je = haupt.spaltenJeKlasse!;
        expect(je).toBe(3);
        expect(haupt.rows[0][0]).toBe('7x');
        expect(haupt.rows[1].slice(0, 3)).toEqual(['Nachname', 'Rufname', '']);
        expect(haupt.rows.slice(2).flat().filter(Boolean).sort()).toEqual(['Ida', 'Linde', 'Maxim', 'Tanne']);
    });
});
