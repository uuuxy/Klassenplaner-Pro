package main

import (
	"encoding/json"
	"math/rand/v2"
	"strconv"
	"strings"
	"testing"
)

// Alle Kinder in den Tests sind erfunden.

func klein() dokument {
	return dokument{
		bereichKind: {
			"1": {"nachname": "Kaya", "vorname": "Emir", feldZweig: "R", feldKlasse: "R1", feldFest: false, "rawW1": ""},
			"2": {"nachname": "Demir", "vorname": "Elif", feldZweig: "R", feldKlasse: "R2", feldFest: true, "rawW1": ""},
			"3": {"nachname": "Braun", "vorname": "Tim", feldZweig: "H", feldKlasse: "H1", feldFest: false, "rawW1": ""},
		},
		bereichKlasse: {
			"R1": {"typ": "R", "max": 28.0}, "R2": {"typ": "R", "max": 28.0}, "H1": {"typ": "H", "max": 20.0},
		},
		bereichPlan: {bereichPlan: {"numR": 2.0, "numH": 1.0}},
	}
}

func lehrkraft() umstaende {
	return umstaende{darfEinteilen: true, gehaltenVon: func(string) string { return "" }, zuletzt: func(string) eintrag { return nil }}
}

func sekretariat() umstaende {
	u := lehrkraft()
	u.darfEinteilen = false
	return u
}

func feld(kind, name string, alt, neu any) teil {
	return teil{Bereich: bereichKind, ID: kind, Feld: name, Alt: alt, Neu: neu}
}

func uebernimm(t *testing.T, d dokument, sanft bool, u umstaende, teile ...teil) []teil {
	t.Helper()
	wirksam, _, err := d.uebernimm(teile, sanft, u)
	if err != nil {
		t.Fatalf("abgelehnt: %v", err)
	}
	return wirksam
}

func erwarte(t *testing.T, was string, ist, soll any) {
	t.Helper()
	if !gleich(ist, soll) {
		t.Errorf("%s: %v, erwartet %v", was, ist, soll)
	}
}

func alsJSON(t *testing.T, w any) string {
	t.Helper()
	roh, err := json.Marshal(w)
	if err != nil {
		t.Fatal(err)
	}
	return string(roh)
}

func TestVerschiedeneFelderStoerenSichNicht(t *testing.T) {
	d := klein()
	// Beide Fenster gingen vom selben Stand aus.
	uebernimm(t, d, false, lehrkraft(), feld("1", feldKlasse, "R1", "R2"))
	uebernimm(t, d, false, lehrkraft(), feld("1", "rawW1", "", "Demir, Elif"))
	erwarte(t, "Klasse", d[bereichKind]["1"][feldKlasse], "R2")
	erwarte(t, "Wunsch", d[bereichKind]["1"]["rawW1"], "Demir, Elif")
}

func TestBeimSelbenFeldGiltDieLetzteAenderung(t *testing.T) {
	d := klein()
	uebernimm(t, d, false, lehrkraft(), feld("1", feldKlasse, "R1", "R2"))
	wirksam := uebernimm(t, d, false, lehrkraft(), feld("1", feldKlasse, "R1", nil))
	erwarte(t, "Klasse", d[bereichKind]["1"][feldKlasse], nil)
	// Alt ist, was wirklich galt, nicht, was das zweite Fenster noch glaubte.
	erwarte(t, "Alt", wirksam[0].Alt, "R2")
}

func TestSanftLaesstDieArbeitAndererStehen(t *testing.T) {
	d := klein()
	uebernimm(t, d, false, lehrkraft(), feld("1", feldKlasse, "R1", "R2"))
	wirksam, uebergangen, err := d.uebernimm([]teil{feld("1", feldKlasse, "R1", nil), feld("2", feldKlasse, "R2", "R1")}, true, lehrkraft())
	if err != nil || len(wirksam) != 1 || uebergangen != 1 {
		t.Fatalf("wirksam %v, übergangen %d, %v", wirksam, uebergangen, err)
	}
	erwarte(t, "fremde Änderung bleibt", d[bereichKind]["1"][feldKlasse], "R2")
	erwarte(t, "eigene gilt", d[bereichKind]["2"][feldKlasse], "R1")
}

func TestGanzOderGarNicht(t *testing.T) {
	d := klein()
	vorher := alsJSON(t, d)
	_, _, err := d.uebernimm([]teil{feld("1", "rawW1", "", "Demir, Elif"), feld("2", feldKlasse, "R2", "R9")}, false, lehrkraft())
	if grund, ok := istAblehnung(err); !ok || grund != "Die Klasse R9 gibt es nicht mehr." {
		t.Fatalf("Grund: %q", grund)
	}
	if alsJSON(t, d) != vorher {
		t.Error("von einer abgelehnten Änderung blieb etwas stehen")
	}
}

func TestWerZiehtHaeltFest(t *testing.T) {
	d := klein()
	u := lehrkraft()
	u.gehaltenVon = func(kind string) string {
		if kind == "1" {
			return "K. Meier"
		}
		return ""
	}
	_, _, err := d.uebernimm([]teil{feld("1", feldKlasse, "R1", "R2")}, false, u)
	if grund, _ := istAblehnung(err); grund != "K. Meier verschiebt Emir Kaya gerade." {
		t.Fatalf("Grund: %q", grund)
	}
	// Ein Würfeln lässt das gehaltene Kind aus, statt ganz zu scheitern.
	_, uebergangen, err := d.uebernimm([]teil{feld("1", feldKlasse, "R1", "R2"), feld("2", feldKlasse, "R2", "R1")}, true, u)
	if err != nil || uebergangen != 1 {
		t.Fatalf("übergangen %d, %v", uebergangen, err)
	}
	erwarte(t, "gehaltenes Kind", d[bereichKind]["1"][feldKlasse], "R1")
	// Andere Felder desselben Kindes bleiben frei.
	uebernimm(t, d, false, u, feld("1", "bku", nil, true))
}

func TestKeinKindInEinerKlasseDieEsNichtGibt(t *testing.T) {
	d := klein()
	// Eine Klasse fällt weg, während jemand anders gerade ein Kind hineingesetzt hat.
	uebernimm(t, d, false, lehrkraft(), feld("1", feldKlasse, "R1", "R2"))
	wirksam := uebernimm(t, d, false, lehrkraft(), teil{Bereich: bereichKlasse, ID: "R2"})
	for _, kind := range []string{"1", "2"} {
		erwarte(t, "Klasse von "+kind, d[bereichKind][kind][feldKlasse], nil)
	}
	erwarte(t, "fixiert ohne Klasse", d[bereichKind]["2"][feldFest], false)
	if len(wirksam) != 4 {
		t.Errorf("Die Fenster müssen auch die Folgen erfahren: %s", alsJSON(t, wirksam))
	}
}

func TestZweigwechselNimmtDasKindAusDerKlasse(t *testing.T) {
	d := klein()
	uebernimm(t, d, false, lehrkraft(), feld("2", feldZweig, "R", "H"))
	erwarte(t, "Klasse", d[bereichKind]["2"][feldKlasse], nil)
	erwarte(t, "fixiert", d[bereichKind]["2"][feldFest], false)
	// Wer noch den alten Zweig sah, bekommt es gesagt.
	_, _, err := d.uebernimm([]teil{feld("2", feldKlasse, "R2", "R1")}, false, lehrkraft())
	if grund, _ := istAblehnung(err); grund != "Elif Demir ist inzwischen in einem anderen Zweig." {
		t.Errorf("Grund: %q", grund)
	}
	// Zweig und Klasse in einem Zug, auch wenn das Fenster sie andersherum nennt.
	uebernimm(t, d, false, lehrkraft(), feld("2", feldKlasse, nil, "R1"), feld("2", feldZweig, "H", "R"))
	erwarte(t, "neue Klasse", d[bereichKind]["2"][feldKlasse], "R1")
}

func TestAenderungAnEinemGeloeschtenKind(t *testing.T) {
	d := klein()
	uebernimm(t, d, false, lehrkraft(), teil{Bereich: bereichKind, ID: "1"})
	wirksam, uebergangen, err := d.uebernimm([]teil{feld("1", feldKlasse, "R1", "R2")}, false, lehrkraft())
	if err != nil || len(wirksam) != 0 || uebergangen != 1 {
		t.Errorf("wirksam %v, übergangen %d, %v", wirksam, uebergangen, err)
	}
	if _, da := d[bereichKind]["1"]; da {
		t.Error("das gelöschte Kind ist als Rest wieder da")
	}
}

func TestSekretariatPflegtNurDieListe(t *testing.T) {
	neu := eintrag{"nachname": "Bauer", "vorname": "Emil", feldZweig: "R", feldKlasse: nil, feldFest: false}
	inKlasse := eintrag{"nachname": "Bauer", "vorname": "Emil", feldZweig: "R", feldKlasse: "R1"}
	erlaubt := map[string][]teil{
		"Name":         {feld("1", "nachname", "Kaya", "Kaya-Yıldız")},
		"Wunsch":       {feld("1", "rawW1", "", "Demir, Elif")},
		"neues Kind":   {{Bereich: bereichKind, ID: "9", Neu: neu}},
		"Kind löschen": {{Bereich: bereichKind, ID: "1"}},
		"Zweigwechsel": {feld("2", feldZweig, "R", "H"), feld("2", feldKlasse, "R2", nil), feld("2", feldFest, true, false)},
		"Spalten der Tabelle": {
			{Bereich: bereichPlan, ID: bereichPlan, Feld: "csvHeaders", Neu: "Name;Vorname"},
			{Bereich: bereichPlan, ID: bereichPlan, Feld: "spalte:nachname", Neu: "Name"},
			{Bereich: bereichPlan, ID: bereichPlan, Feld: "spalte:merkmal:Bläserklasse", Neu: "Bläser"},
		},
	}
	for was, teile := range erlaubt {
		if _, _, err := klein().uebernimm(teile, false, sekretariat()); err != nil {
			t.Errorf("%s: %v", was, err)
		}
	}
	verboten := map[string][]teil{
		"verschieben":          {feld("1", feldKlasse, "R1", "R2")},
		"herausnehmen":         {feld("1", feldKlasse, "R1", nil)},
		"fixieren":             {feld("1", feldFest, false, true)},
		"Fixierung lösen":      {feld("2", feldFest, true, false)},
		"neues Kind mit Platz": {{Bereich: bereichKind, ID: "9", Neu: inKlasse}},
		"Klassenzahl":          {{Bereich: bereichPlan, ID: bereichPlan, Feld: "numR", Alt: 2.0, Neu: 3.0}},
		"Klassengröße":         {{Bereich: bereichKlasse, ID: "R1", Feld: "max", Alt: 28.0, Neu: 30.0}},
		"Klasse löschen":       {{Bereich: bereichKlasse, ID: "R1"}},
		"Klassenname":          {{Bereich: bereichPlan, ID: bereichPlan, Feld: "name:R1", Neu: "Nord"}},
		"Wurf":                 {{Bereich: bereichWurf, ID: "R1", Neu: map[string]any{"typ": "R", "nr": 1.0}}},
	}
	for was, teile := range verboten {
		d := klein()
		vorher := alsJSON(t, d)
		if _, _, err := d.uebernimm(teile, false, sekretariat()); err != nurEinteilung {
			t.Errorf("%s: %v", was, err)
		}
		if alsJSON(t, d) != vorher {
			t.Errorf("%s: trotz Ablehnung geändert", was)
		}
	}
}

func TestUnbekanntesKommtNichtInDenPlan(t *testing.T) {
	riesig := strings.Repeat("x", 5000)
	for name, x := range map[string]struct {
		teil  teil
		grund error
	}{
		"Bereich":               {teil{Bereich: "lehrer", ID: "1", Feld: "name", Neu: "x"}, fensterAlt},
		"Feld":                  {feld("1", "adresse", nil, "x"), fensterAlt},
		"Nummer":                {feld("../1", "bku", nil, true), fensterAlt},
		"Kind ohne Namen":       {teil{Bereich: bereichKind, ID: "9", Neu: map[string]any{feldZweig: "R"}}, fensterAlt},
		"Kind ist kein Eintrag": {teil{Bereich: bereichKind, ID: "9", Neu: "Emir"}, fensterAlt},
		"Plan löschen":          {teil{Bereich: bereichPlan, ID: bereichPlan}, fensterAlt},
		"Typ":                   {feld("1", "bku", nil, "ja"), wertFalsch},
		"Zweig":                 {feld("1", feldZweig, "R", "X"), wertFalsch},
		"zu lang":               {feld("1", "nachname", "Kaya", riesig), wertFalsch},
		"leerer Name":           {feld("1", "nachname", "Kaya", nil), wertFalsch},
		"keine Klasse mehr":     {teil{Bereich: bereichPlan, ID: bereichPlan, Feld: "numR", Neu: 0.0}, wertFalsch},
		"5000 Plätze":           {teil{Bereich: bereichKlasse, ID: "R1", Feld: "max", Neu: 5000.0}, wertFalsch},
	} {
		if _, _, err := klein().uebernimm([]teil{x.teil}, false, lehrkraft()); err != x.grund {
			t.Errorf("%s: %v", name, err)
		}
	}
	if (dokument{"lehrer": {}}).pruefe() == nil || klein().pruefe() != nil {
		t.Error("pruefe unterscheidet nicht")
	}
}

// Beliebige Änderungen in beliebiger Folge: Die Regel hält, und zurückgenommen steht alles wie zuvor.
func TestRegelHaeltBeiBeliebigenAenderungen(t *testing.T) {
	zufall := rand.New(rand.NewPCG(7, 11))
	eins := func(aus ...any) any { return aus[zufall.IntN(len(aus))] }
	d := klein()
	for runde := range 5000 {
		var teile []teil
		for range 1 + zufall.IntN(4) {
			kind := strconv.Itoa(1 + zufall.IntN(6))
			klasse := eins("R1", "R2", "R3", "H1", "H2").(string)
			switch zufall.IntN(7) {
			case 0, 1:
				teile = append(teile, feld(kind, feldKlasse, eins("R1", nil), eins("R1", "R2", "R3", "H1", nil)))
			case 2:
				teile = append(teile, feld(kind, feldZweig, nil, eins("R", "H", "schwebend")))
			case 3:
				teile = append(teile, feld(kind, feldFest, nil, eins(true, false)))
			case 4:
				teile = append(teile, teil{Bereich: bereichKind, ID: kind, Neu: map[string]any{"nachname": "N", "vorname": "V",
					feldZweig: eins("R", "H"), feldKlasse: eins("R1", "R3", "H2", nil), feldFest: eins(true, false)}})
			case 5:
				teile = append(teile, teil{Bereich: bereichKlasse, ID: klasse, Neu: map[string]any{"typ": klasse[:1], "max": 28.0}})
			case 6:
				teile = append(teile, teil{Bereich: eins(bereichKlasse, bereichKind).(string), ID: eins(klasse, kind).(string)})
			}
		}
		vorher := alsJSON(t, d)
		wirksam, _, err := d.uebernimm(teile, runde%2 == 0, lehrkraft())
		if err != nil {
			if alsJSON(t, d) != vorher {
				t.Fatalf("Runde %d: abgelehnt und doch geändert", runde)
			}
			continue
		}
		for id, k := range d[bereichKind] {
			klasse, sitzt := k[feldKlasse].(string)
			if sitzt && !d.passt(k, klasse) || !sitzt && k[feldFest] == true {
				t.Fatalf("Runde %d: Kind %s verletzt die Regel: %v", runde, id, k)
			}
		}
		nachher := alsJSON(t, d)
		// Ein Fenster, das nur die wirksamen Teile anwendet, kommt beim selben Stand heraus.
		var fenster dokument
		if err := json.Unmarshal([]byte(vorher), &fenster); err != nil {
			t.Fatal(err)
		}
		for _, w := range wirksam {
			fenster.setze(w)
		}
		if alsJSON(t, fenster) != nachher {
			t.Fatalf("Runde %d: das Fenster weicht ab\n%s\n%s", runde, alsJSON(t, fenster), nachher)
		}
		fenster.nimmZurueck(wirksam)
		if !gleichesDokument(fenster, vorher) {
			t.Fatalf("Runde %d: zurückgenommen ist nicht wie zuvor\n%s\n%s", runde, alsJSON(t, fenster), vorher)
		}
	}
}

func gleichesDokument(a dokument, roh string) bool {
	var b dokument
	if json.Unmarshal([]byte(roh), &b) != nil {
		return false
	}
	for bereich := range felder {
		if len(a[bereich]) != len(b[bereich]) {
			return false
		}
		for id, e := range a[bereich] {
			if !gleich(e, b[bereich][id]) {
				return false
			}
		}
	}
	return true
}
