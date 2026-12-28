package main

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"
)

type probeplan struct {
	*plan
	t     *testing.T
	daten string
	tage  int
	zeit  time.Time
}

func neuerPlan(t *testing.T, d dokument) *probeplan {
	t.Helper()
	x := &probeplan{t: t, daten: t.TempDir(), zeit: time.Date(2027, 5, 3, 10, 0, 0, 0, time.UTC)}
	x.oeffne()
	if d != nil {
		x.stand.Dokument = d
	}
	return x
}

// oeffne liest den Plan von der Platte wie nach einem Neustart.
func (x *probeplan) oeffne() {
	x.t.Helper()
	ablage, err := neueAblage(x.daten, "j7", x.tage)
	if err != nil {
		x.t.Fatal(err)
	}
	if x.plan, err = oeffnePlan("j7", ablage, func() time.Time { return x.zeit }); err != nil {
		x.t.Fatal(err)
	}
}

type fenster struct {
	*leitung
	x *probeplan
}

func (x *probeplan) fenster(konto string) *fenster {
	x.t.Helper()
	p, err := probeZugang(context.Background(), konto, probePasswort)
	if err != nil {
		x.t.Fatal(err)
	}
	_, ende := context.WithCancelCause(context.Background())
	f := &fenster{x: x, leitung: &leitung{wer: p, fenster: neueKennung(), post: make(chan []byte, maxStau), ende: ende,
		darfEinteilen: p.darfEinteilen("j7"), marken: map[string]string{}}}
	x.tritBei(f.leitung)
	return f
}

// post holt alles, was beim Fenster angekommen ist.
func (f *fenster) neues() []map[string]any {
	f.x.t.Helper()
	var alle []map[string]any
	for {
		select {
		case roh := <-f.post:
			var n map[string]any
			if err := json.Unmarshal(roh, &n); err != nil {
				f.x.t.Fatal(err)
			}
			alle = append(alle, n)
		default:
			return alle
		}
	}
}

func (f *fenster) letztes(typ string) map[string]any {
	f.x.t.Helper()
	alle := f.neues()
	for i := len(alle) - 1; i >= 0; i-- {
		if alle[i]["typ"] == typ {
			return alle[i]
		}
	}
	f.x.t.Fatalf("%s bekam kein „%s“, sondern %v", f.wer.Konto, typ, alle)
	return nil
}

func (f *fenster) aendere(teile ...teil) eingang {
	e := eingang{Kennung: neueKennung(), Bestand: f.x.stand.Bestand, Teile: teile}
	f.x.verbuche(f.leitung, e)
	return e
}

func TestAlleErfahrenVonJederAenderung(t *testing.T) {
	x := neuerPlan(t, klein())
	meier, schulz := x.fenster("k.meier"), x.fenster("a.schulz")
	stand := schulz.letztes("stand")
	if len(stand["personen"].([]any)) != 2 || stand["einteilen"] != true {
		t.Errorf("Stand: %v", stand)
	}
	e := meier.aendere(feld("1", feldKlasse, "R1", "R2"))
	for _, f := range []*fenster{meier, schulz} {
		n := f.letztes("aenderung")
		if n["kennung"] != e.Kennung || n["fenster"] != meier.fenster || n["nr"] != 1.0 || n["p"] != 0.0 {
			t.Errorf("%s: %v", f.wer.Konto, n)
		}
	}
	// Bringt die Änderung nichts, erfährt es nur, wer sie geschickt hat.
	meier.aendere(feld("1", feldKlasse, "R1", "R2"))
	meier.letztes("aenderung")
	if n := schulz.neues(); len(n) != 0 {
		t.Errorf("überflüssig: %v", n)
	}
}

func TestDoppeltGeschicktZaehltEinmal(t *testing.T) {
	x := neuerPlan(t, klein())
	meier, schulz := x.fenster("k.meier"), x.fenster("a.schulz")
	e := meier.aendere(feld("1", feldKlasse, "R1", "R2"))
	schulz.aendere(feld("1", feldKlasse, "R2", nil))
	// Die Bestätigung ging verloren, das Fenster schickt dieselbe Änderung noch einmal.
	x.verbuche(meier.leitung, e)
	if n := meier.letztes("schon"); n["kennung"] != e.Kennung {
		t.Errorf("%v", n)
	}
	erwarte(t, "Klasse", x.stand.Dokument[bereichKind]["1"][feldKlasse], nil)
}

func TestNachEinemNeustartIstAllesDa(t *testing.T) {
	x := neuerPlan(t, klein())
	x.fenster("k.meier").aendere(feld("1", feldKlasse, "R1", "R2"))
	x.fenster("a.schulz").aendere(teil{Bereich: bereichKind, ID: "3"})
	vorher := alsJSON(t, x.stand)
	x.oeffne()
	if alsJSON(t, x.stand) != vorher {
		t.Error("der Plan ist ein anderer")
	}
	zeilen, _ := x.liesVerlauf(0, "")
	if len(zeilen) != 2 || zeilen[0].Person.Name != "A. Schulz" || zeilen[1].Person.Name != "K. Meier" {
		t.Fatalf("Verlauf: %s", alsJSON(t, zeilen))
	}
	if zeilen[0].Namen["3"] != "Braun, Tim" || zeilen[1].Namen["1"] != "Kaya, Emir" {
		t.Errorf("Namen: %s", alsJSON(t, zeilen))
	}
}

func TestStromausfallMittenImVerlauf(t *testing.T) {
	x := neuerPlan(t, klein())
	meier := x.fenster("k.meier")
	meier.aendere(feld("1", feldKlasse, "R1", "R2"))
	pfad := filepath.Join(x.daten, "j7", "verlauf.jsonl")
	f, err := os.OpenFile(pfad, os.O_APPEND|os.O_WRONLY, 0)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := f.WriteString(`{"nr":2,"ze`); err != nil {
		t.Fatal(err)
	}
	if err := f.Close(); err != nil {
		t.Fatal(err)
	}
	// Auch in einer halb geschriebenen Datei stehen Namen.
	halb := filepath.Join(x.daten, "j7", "plan.json"+halbGeschrieben+"17")
	if err := os.WriteFile(halb, []byte(`{"nr":2,"doku`), 0o600); err != nil {
		t.Fatal(err)
	}
	x.oeffne()
	if _, err := os.Stat(halb); !os.IsNotExist(err) {
		t.Errorf("%s liegt noch da: %v", halb, err)
	}
	x.fenster("k.meier").aendere(feld("1", feldKlasse, "R2", "R1"))
	x.oeffne()
	if zeilen, _ := x.liesVerlauf(0, ""); len(zeilen) != 2 {
		t.Errorf("Verlauf: %s", alsJSON(t, zeilen))
	}
}

func TestBeschaedigterPlanWirdNichtUeberschrieben(t *testing.T) {
	x := neuerPlan(t, nil)
	pfad := filepath.Join(x.daten, "j7", "plan.json")
	if err := os.WriteFile(pfad, []byte(`{"nr":3,`), 0o600); err != nil {
		t.Fatal(err)
	}
	if _, err := oeffnePlan("j7", x.ablage, time.Now); err == nil {
		t.Error("mit einem leeren Plan weitergemacht")
	}
	// Fehlt er ganz, liegt vielleicht noch etwas daneben, das zu retten ist.
	x = neuerPlan(t, klein())
	x.fenster("k.meier").aendere(feld("1", feldKlasse, "R1", "R2"))
	if err := os.Remove(filepath.Join(x.daten, "j7", "plan.json")); err != nil {
		t.Fatal(err)
	}
	if _, err := oeffnePlan("j7", x.ablage, time.Now); err == nil || !strings.Contains(err.Error(), "fehlt") {
		t.Errorf("neben dem alten Verlauf neu angefangen: %v", err)
	}
}

// Wer den Ordner im laufenden Betrieb kopiert, erwischt womöglich einen Verlauf, der schon weiter ist.
func TestSicherungAusDemLaufendenBetrieb(t *testing.T) {
	x := neuerPlan(t, nil)
	neueListe(x.fenster("k.meier"), "neue-liste", klein())
	pfad := filepath.Join(x.daten, "j7", "plan.json")
	gesichert, err := os.ReadFile(pfad)
	if err != nil {
		t.Fatal(err)
	}
	schulz := x.fenster("a.schulz")
	// Danach liegen drei frühere Stände da, alle mit höheren Nummern als die, die gleich neu vergeben werden.
	for range 5 {
		neueListe(schulz, "neue-liste", klein())
	}
	if err := os.WriteFile(pfad, gesichert, 0o600); err != nil {
		t.Fatal(err)
	}
	x.oeffne()
	// Bekommt dieselbe Personennummer wie vorhin A. Schulz und vergibt dieselben Nummern für Schritte.
	aydin := x.fenster("d.aydin")
	aydin.aendere(feld("1", feldKlasse, "R1", "R2"))
	neueListe(aydin, "neue-liste", klein())
	x.oeffne()
	zeilen, _ := x.liesVerlauf(0, "")
	if len(zeilen) != 3 || zeilen[0].Person.Name != "D. Aydın" || zeilen[1].Person.Name != "D. Aydın" ||
		zeilen[2].Person.Name != "K. Meier" || zeilen[0].Nr != 3 || !zeilen[0].Davor {
		t.Fatalf("Verlauf: %s", alsJSON(t, zeilen))
	}
	x.holeDavor(x.fenster("k.meier").leitung, eingang{Kennung: neueKennung(), Nr: 3})
	erwarte(t, "der Plan vor der letzten Liste", x.stand.Dokument[bereichKind]["1"][feldKlasse], "R2")
}

func TestVolleFestplatte(t *testing.T) {
	x := neuerPlan(t, klein())
	meier, schulz := x.fenster("k.meier"), x.fenster("a.schulz")
	vorher := alsJSON(t, x.stand)
	x.ablage.ordner = filepath.Join(x.daten, "gibt-es-nicht")
	schulz.neues()
	meier.aendere(feld("1", feldKlasse, "R1", "R2"), teil{Bereich: bereichKlasse, ID: "R2"})
	if n := meier.letztes("abgelehnt"); n["grund"] != string(speichernGestoert) {
		t.Errorf("%v", n)
	}
	if n := schulz.neues(); len(n) != 0 {
		t.Errorf("andere sahen eine Änderung, die es nicht gibt: %v", n)
	}
	if alsJSON(t, x.stand) != vorher {
		t.Errorf("der Plan im Speicher weicht von der Platte ab")
	}
}

func TestGriff(t *testing.T) {
	x := neuerPlan(t, klein())
	meier, schulz := x.fenster("k.meier"), x.fenster("a.schulz")
	x.markiere(meier.leitung, markeZieht, "1")
	marken := schulz.letztes("marken")["marken"].([]any)
	if len(marken) != 1 || marken[0].(map[string]any)["kind"] != "1" {
		t.Fatalf("Marken: %v", marken)
	}
	x.markiere(schulz.leitung, markeZieht, "1")
	if n := schulz.letztes("besetzt"); n["name"] != "K. Meier" {
		t.Errorf("%v", n)
	}
	schulz.aendere(feld("1", feldKlasse, "R1", "R2"))
	if n := schulz.letztes("abgelehnt"); n["grund"] != "K. Meier verschiebt Emir Kaya gerade." {
		t.Errorf("%v", n)
	}
	meier.aendere(feld("1", feldKlasse, "R1", "R2"))
	meier.letztes("aenderung")

	// Das Fenster meldet das Loslassen nie: Nach der Frist ist das Kind wieder frei.
	x.loeseAlten(meier.leitung, "1")
	if x.gehaltenVon("1", nil) == "" {
		t.Error("zu früh gelöst")
	}
	x.zeit = x.zeit.Add(griffDauer)
	x.loeseAlten(meier.leitung, "1")
	if wer := x.gehaltenVon("1", nil); wer != "" {
		t.Errorf("%s hält noch fest", wer)
	}
	// Wer geht, lässt los.
	x.markiere(meier.leitung, markeZieht, "1")
	x.geh(meier.leitung)
	if len(schulz.letztes("marken")["marken"].([]any)) != 0 {
		t.Error("die Marke blieb stehen")
	}
	// Was danach noch ankommt, gilt nicht.
	nr := x.stand.Nr
	meier.aendere(feld("1", feldKlasse, "R2", "R1"))
	if x.stand.Nr != nr {
		t.Error("eine Änderung nach dem Gehen wurde angenommen")
	}
}

func TestFensterVerbindetSichNeu(t *testing.T) {
	x := neuerPlan(t, klein())
	meier := x.fenster("k.meier")
	x.markiere(meier.leitung, markeZieht, "1")
	neu := *meier.leitung
	neu.marken, neu.post = map[string]string{}, make(chan []byte, maxStau)
	x.tritBei(&neu)
	if len(x.leute) != 1 {
		t.Fatalf("%d Leitungen für ein Fenster", len(x.leute))
	}
	(&fenster{leitung: &neu, x: x}).aendere(feld("1", feldKlasse, "R1", "R2"))
	erwarte(t, "das eigene Kind", x.stand.Dokument[bereichKind]["1"][feldKlasse], "R2")
	// Die Nummer eines fremden Fensters steht in dessen Marken. Damit wirft man niemanden hinaus.
	fremd := x.fenster("a.schulz")
	fremd.fenster = neu.fenster
	x.tritBei(fremd.leitung)
	if len(x.anwesende()) != 2 {
		t.Errorf("anwesend: %v", x.anwesende())
	}
}

func neueListe(f *fenster, art string, d dokument) eingang {
	e := eingang{Kennung: neueKennung(), Art: art, Bestand: neueKennung(), Dokument: d}
	f.x.ersetze(f.leitung, e)
	return e
}

func TestNeueListe(t *testing.T) {
	x := neuerPlan(t, nil)
	winter, meier := x.fenster("r.winter"), x.fenster("k.meier")
	// Die erste Liste lädt oft das Sekretariat hoch.
	e := neueListe(winter, "neue-liste", klein())
	if n := meier.letztes("ersetzt"); n["bestand"] != e.Bestand || len(n["dokument"].(map[string]any)["kind"].(map[string]any)) != 3 {
		t.Fatalf("%v", n)
	}
	// Ab dann steckt Arbeit darin, die das Sekretariat nicht verwerfen darf.
	neueListe(winter, "neue-liste", dokument{})
	if n := winter.letztes("abgelehnt"); n["grund"] != string(nurEinteilung) {
		t.Errorf("%v", n)
	}
	// Was für die alte Liste unterwegs war, trifft in der neuen womöglich ein anderes Kind.
	alt := eingang{Kennung: neueKennung(), Bestand: x.stand.Bestand, Teile: []teil{feld("1", feldKlasse, "R1", "R2")}}
	neueListe(meier, "neue-liste", dokument{bereichKind: {"1": {"nachname": "Bauer", "vorname": "Emil", feldZweig: "R", feldKlasse: "R7"}}})
	x.verbuche(winter.leitung, alt)
	if n := winter.letztes("abgelehnt"); n["grund"] != string(inzwischenErsetzt) {
		t.Errorf("%v", n)
	}
	erwarte(t, "Klasse, die es nicht gibt", x.stand.Dokument[bereichKind]["1"][feldKlasse], nil)

	// Der alte Stand liegt noch da, mit den Namen von damals.
	zeilen, _ := x.liesVerlauf(0, "")
	if !zeilen[0].Davor || zeilen[1].Davor || zeilen[0].Kinder != 1 {
		t.Fatalf("Verlauf: %s", alsJSON(t, zeilen))
	}
	x.holeDavor(winter.leitung, eingang{Kennung: neueKennung(), Nr: zeilen[0].Nr})
	if n := winter.letztes("abgelehnt"); n["grund"] != string(nurEinteilung) {
		t.Errorf("%v", n)
	}
	x.holeDavor(meier.leitung, eingang{Kennung: neueKennung(), Nr: zeilen[0].Nr})
	if n := winter.letztes("ersetzt"); n["art"] != "davor" || len(x.stand.Dokument[bereichKind]) != 3 {
		t.Errorf("%v", n)
	}
	x.holeDavor(meier.leitung, eingang{Kennung: neueKennung(), Nr: 99})
	if n := meier.letztes("abgelehnt"); n["grund"] != "Dieser Stand ist nicht mehr gespeichert." {
		t.Errorf("%v", n)
	}
}

func TestZweiLadenGleichzeitigDieErsteListe(t *testing.T) {
	x := neuerPlan(t, nil)
	meier, schulz := x.fenster("k.meier"), x.fenster("a.schulz")
	neueListe(meier, "neue-liste", klein())
	x.ersetze(schulz.leitung, eingang{Kennung: neueKennung(), Art: "neue-liste", Bestand: neueKennung(), NurLeer: true})
	if n := schulz.letztes("abgelehnt"); n["grund"] != string(listeSchonDa) {
		t.Errorf("%v", n)
	}
	// Rückgängig gilt nur, solange niemand anders weitergearbeitet hat.
	neueListe(meier, "neue-liste", klein())
	nr := x.stand.Nr
	schulz.aendere(feld("1", feldKlasse, "R1", "R2"))
	x.holeDavor(meier.leitung, eingang{Kennung: neueKennung(), Nr: nr, NurEigene: true})
	if n := meier.letztes("abgelehnt"); n["grund"] != string(schonWeiter) {
		t.Errorf("%v", n)
	}
	// Eigene Schritte dazwischen hindern nicht.
	neueListe(meier, "neue-liste", klein())
	nr = x.stand.Nr
	meier.aendere(feld("2", feldKlasse, "R2", "R1"))
	x.holeDavor(meier.leitung, eingang{Kennung: neueKennung(), Nr: nr, NurEigene: true})
	erwarte(t, "die Arbeit vor der neuen Liste", x.stand.Dokument[bereichKind]["1"][feldKlasse], "R2")
}

func TestZweiWuerfelnGleichzeitig(t *testing.T) {
	x := neuerPlan(t, klein())
	meier, schulz := x.fenster("k.meier"), x.fenster("a.schulz")
	wurf := func(f *fenster, kind, ziel string) {
		x.verbuche(f.leitung, eingang{Kennung: neueKennung(), Bestand: x.stand.Bestand, Art: "wuerfeln", Sanft: true, Teile: []teil{
			{Bereich: bereichPlan, ID: bereichPlan, Feld: vorAktiverWurf + "R", Neu: 1.0},
			{Bereich: bereichWurf, ID: "R1", Neu: map[string]any{"typ": "R", "nr": 1.0}},
			feld(kind, feldKlasse, x.stand.Dokument[bereichKind][kind][feldKlasse], ziel),
		}})
	}
	wurf(meier, "1", "R2")
	wurf(schulz, "2", "R1")
	if n := schulz.letztes("abgelehnt"); n["grund"] != string(andererWurf) {
		t.Errorf("%v", n)
	}
	erwarte(t, "Wurf von K. Meier", x.stand.Dokument[bereichKind]["1"][feldKlasse], "R2")
	erwarte(t, "nichts vom zweiten Wurf", x.stand.Dokument[bereichKind]["2"][feldKlasse], "R2")
}

func TestLoeschenFuerAlleLaesstNichtsZurueck(t *testing.T) {
	x := neuerPlan(t, nil)
	meier := x.fenster("k.meier")
	x.ablage.tage = 14
	neueListe(meier, "neue-liste", klein())
	neueListe(meier, "neue-liste", klein())
	x.zeit = x.zeit.AddDate(0, 0, 1)
	meier.aendere(teil{Bereich: bereichKind, ID: "1"})
	erwarte(t, "auch ein Tagesstand liegt da", len(x.ablage.tagesstaende()), 1)
	x.zeit = x.zeit.AddDate(0, 0, 1)
	neueListe(meier, artLoeschen, dokument{})
	ordner := filepath.Join(x.daten, "j7")
	dateien, err := os.ReadDir(ordner)
	if err != nil {
		t.Fatal(err)
	}
	for _, d := range dateien {
		roh, err := os.ReadFile(filepath.Join(ordner, d.Name()))
		if err != nil {
			t.Fatal(err)
		}
		for _, name := range []string{"Kaya", "Demir", "Braun"} {
			if strings.Contains(string(roh), name) {
				t.Errorf("%s steht noch in %s", name, d.Name())
			}
		}
	}
	if zeilen, _ := x.liesVerlauf(0, ""); len(dateien) != 1 || len(zeilen) != 0 {
		t.Errorf("%d Dateien, Verlauf %v", len(dateien), zeilen)
	}
}

func TestAbgeschlossenerPlanBleibtWieErIst(t *testing.T) {
	x := neuerPlan(t, nil)
	meier, winter := x.fenster("k.meier"), x.fenster("r.winter")
	abschluss := func(alt, neu any) teil {
		return teil{Bereich: bereichPlan, ID: bereichPlan, Feld: feldAbgeschlossen, Alt: alt, Neu: neu}
	}
	abgelehnt := func(f *fenster, was string, grund ablehnung) {
		t.Helper()
		if n := f.letztes("abgelehnt"); n["grund"] != string(grund) {
			t.Errorf("%s: %v", was, n["grund"])
		}
	}
	// Für einen leeren Plan zeigt kein Fenster den Knopf zum Öffnen. Abgeschlossen bekäme ihn niemand mehr auf.
	meier.aendere(abschluss(nil, true))
	neueListe(winter, "neue-liste", klein())
	neueListe(meier, "neue-liste", klein())
	liste := x.stand.Nr

	winter.aendere(abschluss(nil, true))
	abgelehnt(winter, "das Sekretariat schließt ab", nurEinteilung)
	meier.aendere(abschluss(nil, false))
	abgelehnt(meier, "zwei Schreibweisen für „offen“", wertFalsch)
	meier.aendere(abschluss(nil, true))
	vorher := alsJSON(t, x.stand.Dokument)

	winter.aendere(feld("1", "vorname", "Emir", "Emil"))
	abgelehnt(winter, "Schülerliste", planZu)
	meier.aendere(feld("1", feldKlasse, "R1", "R2"))
	abgelehnt(meier, "Einteilung", planZu)
	meier.aendere(abschluss(true, nil), feld("1", feldKlasse, "R1", "R2"))
	abgelehnt(meier, "Öffnen und gleich etwas mit", planZu)
	neueListe(meier, "neue-liste", klein())
	abgelehnt(meier, "neue Liste", planZu)
	neueListe(meier, artLoeschen, dokument{})
	abgelehnt(meier, "Löschen", planZu)
	x.holeDavor(meier.leitung, eingang{Kennung: neueKennung(), Nr: liste})
	abgelehnt(meier, "früherer Plan", planZu)
	winter.aendere(abschluss(true, nil))
	abgelehnt(winter, "das Sekretariat öffnet", nurEinteilung)
	x.oeffne()
	erwarte(t, "der abgeschlossene Plan nach einem Neustart", alsJSON(t, x.stand.Dokument), vorher)

	meier = x.fenster("k.meier")
	meier.aendere(abschluss(true, nil))
	meier.aendere(feld("1", feldKlasse, "R1", "R2"))
	erwarte(t, "nach dem Öffnen", x.stand.Dokument[bereichKind]["1"][feldKlasse], "R2")
}

func TestTagesstaende(t *testing.T) {
	x := neuerPlan(t, nil)
	x.tage = 3
	x.oeffne()
	liegen := func() (tage []string) {
		t.Helper()
		for _, s := range x.ablage.tagesstaende() {
			tage = append(tage, s.tag)
		}
		return tage
	}
	setze := func(von, nach string) { x.fenster("k.meier").aendere(feld("1", feldKlasse, von, nach)) }
	neueListe(x.fenster("k.meier"), "neue-liste", klein())
	setze("R1", "R2")
	erwarte(t, "am ersten Tag gibt es noch keinen", len(liegen()), 0)

	// Halb zwölf nach Weltzeit ist in Deutschland schon der nächste Tag.
	x.zeit = time.Date(2027, 5, 3, 23, 30, 0, 0, time.UTC)
	x.fenster("k.meier").aendere(feld("9", feldKlasse, nil, "R1"))
	if zeilen, _ := x.liesVerlauf(0, ""); zeilen[0].ErsteAmTag {
		t.Error("eine Änderung ohne Wirkung zählt nicht als die erste")
	}
	setze("R2", "R1")
	setze("R1", "R2")
	erwarte(t, "einer je Tag", alsJSON(t, liegen()), `["20270504"]`)
	zeilen, _ := x.liesVerlauf(0, "")
	if zeilen[0].ErsteAmTag || !zeilen[1].ErsteAmTag || zeilen[2].ErsteAmTag {
		t.Fatalf("Verlauf: %s", alsJSON(t, zeilen))
	}

	// Drei Wochen Ferien: Der letzte Stand davor liegt drei Tage lang da, ab dem ersten Tag danach.
	x.zeit = x.zeit.AddDate(0, 0, 21)
	setze("R2", "R1")
	zeilen, _ = x.liesVerlauf(0, "")
	erwarte(t, "nur der von heute, der andere ist abgelaufen", alsJSON(t, liegen()), `["20270525"]`)
	x.holeDavor(x.fenster("k.meier").leitung, eingang{Kennung: neueKennung(), Nr: zeilen[0].Nr})
	erwarte(t, "der Plan vor den Ferien", x.stand.Dokument[bereichKind]["1"][feldKlasse], "R2")
	x.zeit = x.zeit.AddDate(0, 0, 3)
	x.raeumeTage()
	erwarte(t, "am dritten Tag noch da", len(liegen()), 1)
	x.zeit = x.zeit.AddDate(0, 0, 1)
	x.raeumeTage()
	erwarte(t, "danach auch ohne Änderung gelöscht", len(liegen()), 0)
	if zeilen, _ = x.liesVerlauf(0, ""); slices.ContainsFunc(zeilen, func(z verlaufszeile) bool { return z.ErsteAmTag }) {
		t.Errorf("der Verlauf bietet Gelöschtes an: %s", alsJSON(t, zeilen))
	}

	// Aus einer älteren Sicherung geht es mit Nummern weiter, die es schon einmal gab.
	if err := x.ablage.legeTagBeiseite(x.stand.Nr+1, "20270601", planstand{}); err != nil {
		t.Fatal(err)
	}
	setze("R2", "R1")
	erwarte(t, "der überholte ist weg", alsJSON(t, liegen()), `["20270529"]`)

	// Schaltet die Schule es ab, bleibt nichts liegen. Ebenso nach dem Löschen für alle.
	x.tage = 0
	x.oeffne()
	x.raeumeTage()
	x.zeit = x.zeit.AddDate(0, 0, 1)
	setze("R1", "R2")
	erwarte(t, "abgeschaltet", len(liegen()), 0)
}

func TestSekretariatNimmtZurueckWasEsDurfte(t *testing.T) {
	x := neuerPlan(t, klein())
	winter := x.fenster("r.winter")
	// Falscher Zweig: Das Kind verliert seine Klasse. Rückgängig setzt es wieder hinein.
	winter.aendere(feld("2", feldZweig, "R", "H"), feld("2", feldKlasse, "R2", nil), feld("2", feldFest, true, false))
	erwarte(t, "herausgenommen", x.stand.Dokument[bereichKind]["2"][feldKlasse], nil)
	winter.aendere(feld("2", feldFest, false, true), feld("2", feldKlasse, nil, "R2"), feld("2", feldZweig, "H", "R"))
	erwarte(t, "alter Platz", x.stand.Dokument[bereichKind]["2"][feldKlasse], "R2")
	erwarte(t, "alte Fixierung", x.stand.Dokument[bereichKind]["2"][feldFest], true)
	// Dasselbe nach dem Löschen.
	alt := x.stand.Dokument[bereichKind]["1"]
	winter.aendere(teil{Bereich: bereichKind, ID: "1", Alt: alt})
	winter.aendere(teil{Bereich: bereichKind, ID: "1", Neu: alt})
	erwarte(t, "alter Platz nach dem Löschen", x.stand.Dokument[bereichKind]["1"][feldKlasse], "R1")
	// Aber nicht in eine andere Klasse.
	winter.aendere(teil{Bereich: bereichKind, ID: "1"})
	winter.aendere(teil{Bereich: bereichKind, ID: "1", Neu: map[string]any{"nachname": "Kaya", "vorname": "Emir", feldZweig: "R", feldKlasse: "R2"}})
	if n := winter.letztes("abgelehnt"); n["grund"] != string(nurEinteilung) {
		t.Errorf("%v", n)
	}
}

func TestRechteGeltenSofort(t *testing.T) {
	x := neuerPlan(t, klein())
	meier, schulz := x.fenster("k.meier"), x.fenster("a.schulz")
	x.aendereRechte("k.meier", true, false)
	if n := meier.letztes("rechte"); n["einteilen"] != false {
		t.Errorf("%v", n)
	}
	meier.aendere(feld("1", feldKlasse, "R1", "R2"))
	meier.letztes("abgelehnt")
	x.aendereRechte("k.meier", false, false)
	nr := x.stand.Nr
	meier.aendere(feld("1", "rawW1", "", "Demir, Elif"))
	if x.stand.Nr != nr || len(x.leute) != 1 {
		t.Error("ohne Rolle weitergearbeitet")
	}
	schulz.aendere(feld("1", feldKlasse, "R1", "R2"))
	schulz.letztes("aenderung")
}

func TestZweiMitDemselbenKurznamen(t *testing.T) {
	x := neuerPlan(t, klein())
	x.fenster("k.meier")
	zweite := &leitung{wer: benutzer{Konto: "kl.meier", Vorname: "Konrad", Nachname: "Meier"}, fenster: neueKennung(),
		post: make(chan []byte, maxStau), marken: map[string]string{}}
	x.tritBei(zweite)
	if a := x.anwesende(); a[0].Name != "Klara Meier" || a[1].Name != "Konrad Meier" {
		t.Errorf("%v", a)
	}
}

func TestVerlaufBlaetternUndSuchen(t *testing.T) {
	x := neuerPlan(t, klein())
	meier, schulz := x.fenster("k.meier"), x.fenster("a.schulz")
	for i := range verlaufSeite + 5 {
		f, ziel := meier, "R2"
		if i%2 == 1 {
			f, ziel = schulz, "R1"
		}
		f.aendere(feld("1", feldKlasse, nil, ziel))
	}
	meier.aendere(feld("1", "bku", nil, true), feld("2", "bku", nil, true))
	seite1, mehr := x.liesVerlauf(0, "")
	seite2, mehr2 := x.liesVerlauf(seite1[len(seite1)-1].Nr, "")
	if len(seite1) != verlaufSeite || !mehr || len(seite2) != 6 || mehr2 {
		t.Errorf("%d %t, %d %t", len(seite1), mehr, len(seite2), mehr2)
	}
	// Die Geschichte eines Kindes: nur, was dieses Kind betrifft.
	if z, _ := x.liesVerlauf(0, "demir"); len(z) != 1 || len(z[0].Teile) != 1 || z[0].Teile[0].ID != "2" {
		t.Errorf("Suche nach dem Kind: %s", alsJSON(t, z))
	}
	if z, _ := x.liesVerlauf(0, "schulz"); len(z) != (verlaufSeite+5)/2 {
		t.Errorf("Suche nach der Person: %d", len(z))
	}
}
