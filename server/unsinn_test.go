package main

import (
	"encoding/json"
	"math/rand/v2"
	"slices"
	"sync"
	"testing"
	"time"
)

// unsinn baut Nachrichten, wie sie kein Fenster schickt: richtige Namen an falschen Stellen, leere Werte, wo
// Einträge stehen müssten, und Zahlen, wo Text hingehört.
type unsinn struct{ *rand.Rand }

func (u unsinn) aus(w ...any) any { return w[u.IntN(len(w))] }

func (u unsinn) wert(tiefe int) any {
	switch n := u.IntN(14); {
	case n == 0 && tiefe > 0:
		return []any{u.wert(tiefe - 1), u.wert(tiefe - 1)}
	case n <= 4 && tiefe > 0:
		e := map[string]any{}
		for range u.IntN(7) {
			e[u.feld()] = u.wert(tiefe - 1)
		}
		return e
	}
	return u.aus(nil, true, false, 0, -1, 25, 1e300, "", "R", "H", "schwebend", "R1", "H1", "Mia", "17", "1", map[string]any{}, []any{})
}

func (u unsinn) feld() string {
	return u.aus("", "nachname", "vorname", feldZweig, feldKlasse, feldFest, "rawData", "bku", "typ", "max", "numR", "klassen",
		"plaetze", "nr", "merkmal:VM", "merkmal:", "platz:R1", "name:R1", "settingsR:bku", vorAktiverWurf+"R", feldAbgeschlossen, "__proto__", "ä").(string)
}

func (u unsinn) bereich() string {
	return u.aus(bereichKind, bereichKind, bereichKind, bereichKlasse, bereichPlan, bereichWurf, "", "fremd").(string)
}

func (u unsinn) id() string {
	return u.aus("1", "2", "3", "17", "R1", "R2", "H1", "R", bereichPlan, "", "-1", "99999999999999999999").(string)
}

func (u unsinn) eintrag() any {
	if u.IntN(3) > 0 {
		return u.wert(3)
	}
	// Fast richtig: Damit kommt der Unsinn an der ersten Prüfung vorbei.
	e := map[string]any{"nachname": "Kaya", "vorname": "Emir", feldZweig: u.aus("R", "H", "schwebend"), feldKlasse: u.aus(nil, "R1", "H1", "weg"), feldFest: u.aus(nil, true, false)}
	if u.IntN(2) == 0 {
		e = map[string]any{"typ": u.aus("R", "H"), "max": u.aus(1, 25, 999)}
	}
	if u.IntN(3) == 0 {
		e[u.feld()] = u.wert(2)
	}
	return e
}

func (u unsinn) nachricht(bestand string) []byte {
	n := map[string]any{"typ": u.aus("aenderung", "aenderung", "aenderung", "aenderung", "ersetzen", "davor", "marke", "marke", "", nil, 7),
		"kennung": neueKennung(), "bestand": u.aus(bestand, bestand, bestand, bestand, neueKennung(), "", nil), "sanft": u.aus(true, false, nil),
		"art": u.aus("", "wuerfeln", artLoeschen, "zurueck", "zieht", "waehlt", "bearbeitet", nil), "zweig": u.aus("", "R", nil),
		"kind": u.aus("1", "2", "17", "", "x", nil), "nr": u.aus(0, 1, 2, 3, -5, nil), "nurEigene": u.aus(true, false), "nurLeer": u.aus(true, false, false)}
	teile := []any{}
	for range u.IntN(5) {
		t := map[string]any{"b": u.bereich(), "id": u.id(), "neu": u.eintrag(), "alt": u.eintrag()}
		if u.IntN(2) == 0 {
			t["f"], t["neu"], t["alt"] = u.feld(), u.wert(2), u.wert(2)
		}
		teile = append(teile, t)
	}
	n["teile"] = u.aus(teile, teile, teile, nil, []any{nil})
	dok := map[string]any{}
	for range u.IntN(4) {
		dok[u.bereich()] = u.aus(map[string]any{u.id(): u.eintrag()}, map[string]any{u.id(): nil}, nil)
	}
	n["dokument"] = u.aus(dok, dok, nil)
	roh, _ := json.Marshal(n)
	if u.IntN(20) == 0 {
		roh = roh[:u.IntN(len(roh))]
	}
	return roh
}

func TestUnsinnBringtNiemandenZuFall(t *testing.T) {
	x := neuerPlan(t, klein())
	var alle sync.WaitGroup
	angenommen := make([]int, 10)
	for i := range angenommen {
		f := x.fenster([]string{"k.meier", "a.schulz", "t.vogel", "d.aydin", "r.winter"}[i%5])
		u := unsinn{rand.New(rand.NewPCG(uint64(i), 1227))}
		alle.Go(func() {
			for runde := range 300 {
				x.mu.Lock()
				bestand, leer := x.stand.Bestand, len(x.stand.Dokument[bereichKind]) == 0
				// Abgeschlossen nähme er nichts mehr an, und der Rest prüfte nichts.
				delete(x.stand.Dokument[bereichPlan][bereichPlan], feldAbgeschlossen)
				x.mu.Unlock()
				// Ohne Kinder liefe fast jede Nachricht ins Leere.
				if leer || runde%50 == 0 {
					x.ersetze(f.leitung, eingang{Kennung: neueKennung(), Bestand: neueKennung(), Dokument: klein()})
				}
				f.bearbeite(x.plan, u.nachricht(bestand))
				for _, n := range f.neues() {
					if n["typ"] == "aenderung" && n["fenster"] == f.fenster {
						angenommen[i]++
					}
				}
			}
		})
	}
	alle.Wait()
	// Nach einem Programmfehler hingen alle ab, siehe liesNeu.
	if len(x.leute) != len(angenommen) {
		t.Errorf("nur noch %d Fenster sind verbunden", len(x.leute))
	}
	if zusammen := slices.Max(angenommen); zusammen < 10 {
		t.Errorf("fast alles wurde abgewiesen, das prüft nichts: %v", angenommen)
	}
	nr, dokument := x.stand.Nr, alsJSON(t, x.stand.Dokument)
	x.oeffne()
	if x.stand.Nr != nr || alsJSON(t, x.stand.Dokument) != dokument {
		t.Error("auf der Platte steht etwas anderes als im Speicher")
	}
}

func TestProgrammfehlerKostetNurEinFenster(t *testing.T) {
	x := neuerPlan(t, nil)
	meier, schulz := x.fenster("k.meier"), x.fenster("a.schulz")
	x.ersetze(meier.leitung, eingang{Kennung: neueKennung(), Bestand: neueKennung(), Dokument: klein()})
	meier.aendere(feld("1", feldKlasse, "R1", "R2"))
	vorher := alsJSON(t, x.stand)
	zeit := x.jetzt
	x.jetzt = func() time.Time { panic("daran hat niemand gedacht") }
	roh, _ := json.Marshal(eingang{Typ: "aenderung", Kennung: neueKennung(), Bestand: x.stand.Bestand, Teile: []teil{feld("1", feldKlasse, "R2", "R1")}})
	meier.bearbeite(x.plan, roh)
	x.jetzt = zeit
	if alsJSON(t, x.stand) != vorher {
		t.Error("die abgebrochene Änderung ist halb übernommen")
	}
	if len(x.leute) != 0 {
		t.Error("die anderen Fenster erfahren nichts und zeigen einen falschen Stand")
	}
	schulz = x.fenster("a.schulz")
	schulz.aendere(feld("1", feldKlasse, "R2", "R1"))
	if n := schulz.letztes("aenderung"); n["fenster"] != schulz.fenster {
		t.Errorf("es geht nicht weiter: %v", n)
	}
}
