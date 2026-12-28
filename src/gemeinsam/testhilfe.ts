import { DomainState } from '../lib/state/domain.svelte';
import type { Student } from '../lib/types';
import type { Abgleich } from './abgleich';
import type { Dokument } from './dokument';
import { liesZustand } from './zustand';

/**
 * Für die beiden Zufallstests: abgleich.test.ts mit nachgebautem und server.test.ts mit echtem
 * Server. Beide machen dieselben Schritte.
 */

/** Alle Kinder sind erfunden. */
const NAMEN = ['Bauer Emil', 'Kaya Emir', 'Braun Tim', 'Demir Elif', 'Kovač Ana', 'Weiß Jonas', 'Şahin Defne', 'Wolf Pia'];

export function kind(id: number, extra: Partial<Student> = {}): Student {
    const [nachname, vorname] = NAMEN[id % NAMEN.length].split(' ');
    return {
        id, nachname, vorname: vorname + id, fullname: `${nachname} ${vorname}${id}`, geschlecht: id % 2 ? 'M' : 'W', alteKlasse: '6a',
        w1: '', w2: '', w3: '', dn1: '', dn2: '', rawW1: '', rawW2: '', rawW3: '', rawDn1: '', rawDn2: '',
        schulform: id % 4 === 3 ? 'H' : 'R', bku: false, spanisch: false, hasFSP: false,
        zugewiesenZu: null, isLocked: false, customTags: {}, rawData: { Nachname: nachname, Bemerkung: `Zeile ${id}` }, ...extra
    };
}

export function beispiel(anzahl = 16): Dokument {
    const ds = new DomainState();
    ds.selectProfile('j7');
    ds.rawStudentsData = Array.from({ length: anzahl }, (_, i) => kind(i + 1));
    ds.csvHeaders = 'Nachname;Bemerkung';
    ds.spalten = { nachname: 'Nachname' };
    ds.rebuildKlassenFromData();
    return liesZustand(ds);
}

/** Wiederholbarer Zufall, damit sich ein Fehler nachstellen lässt. */
export function wuerfel(saat: number) {
    let z = saat;
    return (bis: number) => {
        z = (z * 1664525 + 1013904223) >>> 0;
        return Math.floor((z / 2 ** 32) * bis);
    };
}

export interface Testfenster {
    ds: DomainState;
    abgleich: Abgleich;
    tu(aktion: (ds: DomainState) => void, art?: string, sanft?: boolean): void;
    /** Leitung abreißen lassen und neu verbinden. */
    verbinde(): void;
}

let naechsteId = 1000;

/** Tut in einem Fenster irgendetwas, das auch eine Lehrkraft tun könnte. */
export function zufallsschritt(f: Testfenster, zufall: (bis: number) => number) {
    const liste = f.ds.rawStudentsData;
    const s = liste[zufall(liste.length)];
    const klassen = f.ds.klassen;
    switch (zufall(19)) {
        case 0: case 1: case 2: case 3:
            if (s && klassen.length) f.tu(ds => ds.moveStudent(s.id, klassen[zufall(klassen.length)].name));
            break;
        case 4: if (s) f.tu(ds => ds.toggleLock(s.id)); break;
        case 5: if (s) f.tu(ds => ds.updateStudent(s.id, { nachname: NAMEN[zufall(NAMEN.length)].split(' ')[0] })); break;
        case 6: if (s) f.tu(ds => ds.updateStudent(s.id, { w1: NAMEN[zufall(NAMEN.length)], customTags: { VM: zufall(2) === 0 } })); break;
        case 7: if (s) f.tu(ds => ds.updateStudent(s.id, { schulform: ['R', 'H', 'schwebend'][zufall(3)] })); break;
        case 8: f.tu(ds => { ds.addStudent({ ...kind(naechsteId), id: undefined }); ds.rawStudentsData.at(-1)!.id = naechsteId++; }); break;
        case 9: if (s && liste.length > 4) f.tu(ds => ds.deleteStudent(s.id)); break;
        case 10: if (klassen.length) f.tu(ds => ds.updateClassCapacity(klassen[zufall(klassen.length)].name, 20 + zufall(10))); break;
        case 11: if (klassen.length) f.tu(ds => ds.benenneKlasse(klassen[zufall(klassen.length)].name, ['', '7a', '7b'][zufall(3)])); break;
        case 12:
            // Viele auf einmal, wie nach dem Würfeln.
            f.tu(ds => {
                for (const k of ds.rawStudentsData) {
                    const im = ds.klassen.filter(x => x.typ === k.schulform);
                    if (im.length && !k.isLocked) k.zugewiesenZu = im[zufall(im.length)].name;
                }
                ds.verknuepfeKlassenMitSchuelern();
            }, 'wuerfeln', true);
            break;
        case 13: case 14: f.abgleich.rueckgaengig(); break;
        case 15: f.abgleich.wiederherstellen(); break;
        case 16: if (zufall(6) === 0) f.verbinde(); break;
        case 17:
            if (zufall(12) === 0) {
                f.ds.rawStudentsData = Array.from({ length: 6 + zufall(6) }, (_, i) => kind(i + 1));
                f.ds.klassen = [];
                f.ds.rebuildKlassenFromData();
                f.abgleich.ersetze('neue-liste');
            }
            break;
        case 18:
            // Seltener zu als auf, sonst prüfte der Rest nichts.
            if (f.ds.abgeschlossen || zufall(4) === 0) {
                f.tu(ds => ds.setzeAbgeschlossen(!ds.abgeschlossen), f.ds.abgeschlossen ? 'oeffnen' : 'abschliessen', true);
            }
            break;
    }
}
