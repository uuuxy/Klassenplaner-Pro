package main

import (
	"errors"
	"maps"
	"reflect"
	"regexp"
	"slices"
	"strings"
	"unicode/utf8"
)

// Ein Plan besteht aus Feldern: Bereich, darin Einträge (ein Kind, eine Klasse), darin Felder. Eine
// Änderung nennt nur die Felder, die sie meint. So stören sich zwei Leute nicht, solange sie nicht
// dasselbe Feld desselben Kindes anfassen, und dann gilt die letzte Änderung.
//
// Was die Felder bedeuten, weiß die Oberfläche. Der Server kennt ihre Form und wer sie ändern darf,
// und er hält die eine Regel, die kein Fenster allein halten kann, weil Änderungen aneinander vorbei
// laufen: Jedes Kind sitzt in einer vorhandenen Klasse seines Zweigs oder in keiner.

type (
	eintrag  map[string]any
	dokument map[string]map[string]eintrag
)

const (
	bereichKind   = "kind"
	bereichKlasse = "klasse"
	bereichPlan   = "plan" // ein einziger Eintrag, ebenfalls „plan“: Klassenzahl, Einstellungen
	bereichWurf   = "wurf" // die letzten Ergebnisse von „Neu würfeln“, für alle dieselben

	feldZweig  = "schulform"
	feldKlasse = "zugewiesenZu"
	feldFest   = "isLocked"

	// feldAbgeschlossen steht nur bei einem abgeschlossenen Plan da, siehe abgeschlossen.
	feldAbgeschlossen = "abgeschlossen"
)

// teil ist die kleinste Änderung: ein Feld eines Eintrags. Ohne Feld ist der ganze Eintrag gemeint,
// Alt leer heißt dann neu, Neu leer heißt entfernt.
type teil struct {
	Bereich string `json:"b"`
	ID      string `json:"id"`
	Feld    string `json:"f,omitempty"`
	Alt     any    `json:"alt"`
	Neu     any    `json:"neu"`
}

// ablehnung ist ein Grund, den die Person am Bildschirm zu lesen bekommt.
type ablehnung string

func (a ablehnung) Error() string { return string(a) }

const (
	nurEinteilung = ablehnung("Die Einteilung können hier nur die Lehrkräfte ändern, die diesen Jahrgang planen.")
	fensterAlt    = ablehnung("Dieses Fenster passt nicht mehr zum Server. Bitte die Seite neu laden.")
	wertFalsch    = ablehnung("Diese Angabe nimmt der Server nicht an. Sie ist zu lang oder außerhalb des Möglichen.")
	andererWurf   = ablehnung("Inzwischen hat jemand anders neu gewürfelt. Dein Schritt passt nicht mehr dazu und gilt deshalb nicht.")
)

// vorAktiverWurf beginnt das Feld, das den sichtbaren Wurf eines Zweigs nennt.
const vorAktiverWurf = "aktiverWurf:"

// ── Welche Felder es gibt ────────────────────────────────────────────────────

type feldregel struct {
	// einteilung: gehört zur Einteilung. Das Sekretariat ändert nur, was auf der Schülerliste steht.
	einteilung bool
	gueltig    func(any) bool
}

func text(hoechstens int) func(any) bool {
	return func(w any) bool {
		s, ok := w.(string)
		return ok && utf8.RuneCountInString(s) <= hoechstens
	}
}

func eins(aus ...string) func(any) bool {
	return func(w any) bool {
		s, ok := w.(string)
		return ok && slices.Contains(aus, s)
	}
}

func janein(w any) bool { _, ok := w.(bool); return ok }

func zahlen(von, bis float64) func(any) bool {
	return func(w any) bool {
		z, ok := w.(float64)
		return ok && z >= von && z <= bis
	}
}

func oderLeer(regel func(any) bool) func(any) bool {
	return func(w any) bool { return w == nil || regel(w) }
}

// tabellenzeile ist die eingelesene Zeile der Schülerliste, Spalte für Spalte. Der Export gibt sie
// wieder aus.
func tabellenzeile(w any) bool {
	zeile, ok := w.(map[string]any)
	if !ok || len(zeile) > 200 {
		return false
	}
	for spalte, zelle := range zeile {
		if !text(200)(spalte) || !text(4000)(zelle) {
			return false
		}
	}
	return true
}

var felder = map[string]map[string]feldregel{
	bereichKind: {
		"nachname": {gueltig: text(200)}, "vorname": {gueltig: text(200)},
		"geschlecht": {gueltig: text(20)}, "geschlechtGeraten": {gueltig: janein},
		"alteKlasse": {gueltig: text(200)},
		"rawW1":      {gueltig: text(200)}, "rawW2": {gueltig: text(200)}, "rawW3": {gueltig: text(200)},
		"rawDn1": {gueltig: text(200)}, "rawDn2": {gueltig: text(200)},
		"bku": {gueltig: janein}, "spanisch": {gueltig: janein}, "hasFSP": {gueltig: janein},
		"statusUngeklaert": {gueltig: janein},
		"grundschule":      {gueltig: oderLeer(text(200))}, "schulzweigempfehlung": {gueltig: oderLeer(text(200))},
		"rawData":  {gueltig: tabellenzeile},
		feldZweig:  {gueltig: eins("R", "H", "schwebend")},
		feldKlasse: {einteilung: true, gueltig: oderLeer(text(20))},
		feldFest:   {einteilung: true, gueltig: janein},
	},
	bereichKlasse: {
		"typ":        {einteilung: true, gueltig: eins("R", "H")},
		"max":        {einteilung: true, gueltig: zahlen(1, 999)},
		"targetSpan": {einteilung: true, gueltig: zahlen(0, 999)},
	},
	bereichPlan: {
		"csvHeaders": {gueltig: text(20000)}, "csvSeparator": {gueltig: text(5)},
		"numR": {einteilung: true, gueltig: zahlen(1, 10)}, "numH": {einteilung: true, gueltig: zahlen(1, 10)},
		"fspSplitModeR": {einteilung: true, gueltig: janein}, "fspSplitModeH": {einteilung: true, gueltig: janein},
		"defaultMaxGym": {einteilung: true, gueltig: zahlen(1, 999)}, "defaultMaxFoe": {einteilung: true, gueltig: zahlen(1, 999)},
		feldAbgeschlossen: {einteilung: true, gueltig: func(w any) bool { return w == nil || w == true }},
	},
	bereichWurf: {
		"typ": {einteilung: true, gueltig: eins("R", "H")}, "nr": {einteilung: true, gueltig: zahlen(1, 1e6)},
		"klassen": {einteilung: true, gueltig: func(w any) bool { l, ok := w.([]any); return ok && len(l) <= 10 }},
		"plaetze": {einteilung: true, gueltig: func(w any) bool { m, ok := w.(map[string]any); return ok && len(m) <= 5000 }},
		"kennzahlen": {einteilung: true, gueltig: func(w any) bool {
			m, ok := w.(map[string]any)
			return ok && len(m) <= 20
		}},
	},
}

var (
	kindNummer = regexp.MustCompile(`^(0|[1-9][0-9]{0,15})$`)
	kurzname   = regexp.MustCompile(`^[0-9A-Za-z]{1,20}$`)
)

func schluesselGueltig(bereich, id string) bool {
	switch bereich {
	case bereichKind:
		return kindNummer.MatchString(id)
	case bereichPlan:
		return id == bereichPlan
	case bereichKlasse, bereichWurf:
		return kurzname.MatchString(id)
	}
	return false
}

// regelFuer kennt auch die Felder, deren Name erst im Betrieb entsteht: Merkmale eines Kindes,
// Einstellungen je Zweig, Name und Plätze je Klasse.
func regelFuer(bereich, name string) (feldregel, bool) {
	if r, ok := felder[bereich][name]; ok {
		return r, true
	}
	vorsatz, rest, ok := strings.Cut(name, ":")
	switch {
	case !ok || rest == "" || len(rest) > 100:
		return feldregel{}, false
	case bereich == bereichKind && vorsatz == "merkmal":
		return feldregel{gueltig: oderLeer(janein)}, true
	case bereich != bereichPlan:
		return feldregel{}, false
	}
	switch vorsatz {
	case "settingsR", "settingsH":
		if rest == "prioritaetWuensche" {
			return feldregel{einteilung: true, gueltig: eins("ausgewogen", "hoch", "absolut")}, true
		}
		return feldregel{einteilung: true, gueltig: janein}, true
	case "platz":
		return feldregel{einteilung: true, gueltig: oderLeer(zahlen(1, 999))}, true
	case "name":
		return feldregel{einteilung: true, gueltig: oderLeer(text(40))}, true
	case strings.TrimSuffix(vorAktiverWurf, ":"):
		return feldregel{einteilung: true, gueltig: zahlen(0, 1e6)}, true
	case "spalte":
		return feldregel{gueltig: oderLeer(text(200))}, true
	}
	return feldregel{}, false
}

func alsEintrag(w any) (eintrag, bool) {
	switch e := w.(type) {
	case eintrag:
		return e, true
	case map[string]any:
		return e, true
	}
	return nil, false
}

// Prüfung dessen, was ein Fenster schickt. Kennt der Server ein Feld gar nicht, ist das Fenster von
// gestern; nimmt er nur den Wert nicht, liegt es an der Eingabe.

func pruefeFeld(bereich, name string, wert any) error {
	r, bekannt := regelFuer(bereich, name)
	switch {
	case !bekannt:
		return fensterAlt
	case !r.gueltig(wert):
		return wertFalsch
	}
	return nil
}

func pruefeEintrag(bereich, id string, e eintrag) error {
	if !schluesselGueltig(bereich, id) {
		return fensterAlt
	}
	for name, wert := range e {
		if err := pruefeFeld(bereich, name, wert); err != nil {
			return err
		}
	}
	// Ohne sie weiß kein Fenster, wohin mit dem Kind oder der Klasse.
	if bereich == bereichKind && (e["nachname"] == nil || e["vorname"] == nil || e[feldZweig] == nil) ||
		bereich == bereichKlasse && (e["typ"] == nil || e["max"] == nil) {
		return fensterAlt
	}
	return nil
}

func (t teil) pruefe() error {
	neu, istEintrag := alsEintrag(t.Neu)
	switch {
	case !schluesselGueltig(t.Bereich, t.ID):
		return fensterAlt
	case t.Feld != "":
		return pruefeFeld(t.Bereich, t.Feld, t.Neu)
	case t.Bereich == bereichPlan:
		return fensterAlt
	case t.Neu == nil:
		return nil
	case !istEintrag:
		return fensterAlt
	}
	return pruefeEintrag(t.Bereich, t.ID, neu)
}

// pruefe einen ganzen Plan, wie ihn eine neue Schülerliste mitbringt.
func (d dokument) pruefe() error {
	for bereich, eintraege := range d {
		if felder[bereich] == nil {
			return fensterAlt
		}
		for id, e := range eintraege {
			if err := pruefeEintrag(bereich, id, e); err != nil {
				return err
			}
		}
	}
	return nil
}

// abgeschlossen: Der Plan ist fertig und bleibt, wie er ist, bis ihn jemand wieder öffnet. Ein leerer ist es nie, denn
// für ihn zeigt kein Fenster den Knopf dazu.
func (d dokument) abgeschlossen() bool {
	return len(d[bereichKind]) > 0 && d[bereichPlan][bereichPlan][feldAbgeschlossen] == true
}

// nurAbschluss: Die Änderung betrifft allein, ob der Plan abgeschlossen ist.
func nurAbschluss(teile []teil) bool {
	return len(teile) == 1 && teile[0].Bereich == bereichPlan && teile[0].Feld == feldAbgeschlossen
}

// ── Änderungen übernehmen ────────────────────────────────────────────────────

// gleich vergleicht zwei Werte; ein fehlendes Feld gilt wie ein leeres.
func gleich(a, b any) bool {
	x, xOk := alsEintrag(a)
	y, yOk := alsEintrag(b)
	if !xOk || !yOk {
		return reflect.DeepEqual(a, b)
	}
	for k := range x {
		if !gleich(x[k], y[k]) {
			return false
		}
	}
	for k := range y {
		if _, da := x[k]; !da && y[k] != nil {
			return false
		}
	}
	return true
}

// umstaende ist, was der Plan über die Person und den Augenblick weiß.
type umstaende struct {
	darfEinteilen bool
	// gehaltenVon nennt, wer dieses Kind gerade zieht; leer, wenn es niemand anders ist.
	gehaltenVon func(kind string) string
	// zuletzt sagt, wo ein Kind saß, bevor es gelöscht wurde oder den Zweig wechselte.
	zuletzt func(kind string) eintrag
}

// darfSetzen: Wer nur die Schülerliste pflegt, setzt kein Kind in eine Klasse. Er darf aber
// zurücknehmen, was er durfte, und dazu gehört der alte Platz.
func (u umstaende) darfSetzen(kind, feld string, neu any) bool {
	if u.darfEinteilen {
		return true
	}
	alt := u.zuletzt(kind)
	return alt != nil && gleich(alt[feld], neu)
}

type wirkung int

const (
	getan wirkung = iota
	nichtsZuTun
	ausgelassen
)

// rang ordnet die Teile einer Änderung: Klassen entstehen, bevor jemand hineinkommt, und fallen erst
// weg, wenn alle heraus sind. Der Zweig eines Kindes steht vor seiner Klasse.
func rang(t teil) int {
	switch {
	case t.Bereich == bereichPlan:
		return 0
	case t.Bereich == bereichKlasse && (t.Feld != "" || t.Neu != nil):
		return 1
	case t.Bereich == bereichKind && t.Feld == "" && t.Neu == nil:
		return 2
	case t.Bereich == bereichKind && t.Feld == "":
		return 3
	case t.Bereich == bereichKind && t.Feld == feldZweig:
		return 4
	case t.Bereich == bereichKind:
		return 5
	case t.Bereich == bereichKlasse:
		return 6
	}
	return 7
}

// uebernimm wendet eine Änderung ganz an oder gar nicht und liefert, was sich wirklich geändert hat,
// mit den Werten, die vorher galten. Mit sanft gilt jeder Teil nur, wo noch der Wert steht, von dem
// das Fenster ausging: So macht Rückgängig nie die Arbeit anderer zunichte, und ein Würfeln lässt
// stehen, was jemand im selben Augenblick von Hand gesetzt hat.
func (d dokument) uebernimm(teile []teil, sanft bool, u umstaende) (wirksam []teil, uebergangen int, err error) {
	for _, t := range teile {
		if err := t.pruefe(); err != nil {
			return nil, 0, err
		}
	}
	geordnet := slices.Clone(teile)
	slices.SortStableFunc(geordnet, func(a, b teil) int { return rang(a) - rang(b) })
	for _, t := range geordnet {
		erledigt, was, err := d.einTeil(t, sanft, u)
		if err != nil {
			d.nimmZurueck(wirksam)
			return nil, 0, err
		}
		switch was {
		case getan:
			wirksam = append(wirksam, erledigt)
		case ausgelassen:
			uebergangen++
		}
	}
	return fasseZusammen(append(wirksam, d.ordne()...)), uebergangen, nil
}

func (d dokument) einTeil(t teil, sanft bool, u umstaende) (teil, wirkung, error) {
	jetzt, da := d[t.Bereich][t.ID]
	if t.Feld == "" {
		return d.ganzerEintrag(t, jetzt, da, sanft, u)
	}
	// Das Kind oder die Klasse hat inzwischen jemand entfernt.
	if !da && t.Bereich != bereichPlan {
		return t, ausgelassen, nil
	}
	wert := jetzt[t.Feld]
	veraltet := sanft && !gleich(wert, t.Alt)
	switch {
	// Zwei würfeln im selben Augenblick: Kind für Kind verrechnet, entstünde eine Einteilung, die
	// keiner von beiden gewürfelt hat. Beide zählen vom selben Stand aus und kommen auf dieselbe
	// Nummer, deshalb steht das vor dem Vergleich mit dem neuen Wert.
	case veraltet && t.Bereich == bereichPlan && strings.HasPrefix(t.Feld, vorAktiverWurf):
		return t, 0, andererWurf
	case gleich(wert, t.Neu):
		return t, nichtsZuTun, nil
	case veraltet:
		return t, ausgelassen, nil
	}
	if r, _ := regelFuer(t.Bereich, t.Feld); r.einteilung && !d.mussWeichen(t) &&
		(t.Bereich != bereichKind && !u.darfEinteilen || t.Bereich == bereichKind && !u.darfSetzen(t.ID, t.Feld, t.Neu)) {
		return t, 0, nurEinteilung
	}
	if t.Bereich == bereichKind && t.Feld == feldKlasse {
		if grund := d.warumNichtDorthin(t, u); grund != "" {
			if sanft {
				return t, ausgelassen, nil
			}
			return t, 0, grund
		}
	}
	t.Alt = wert
	d.setze(t)
	return t, getan, nil
}

func (d dokument) ganzerEintrag(t teil, jetzt eintrag, da, sanft bool, u umstaende) (teil, wirkung, error) {
	if t.Bereich != bereichKind && !u.darfEinteilen {
		return t, 0, nurEinteilung
	}
	if t.Neu == nil {
		switch {
		case !da:
			return t, nichtsZuTun, nil
		case sanft && !gleich(jetzt, t.Alt):
			return t, ausgelassen, nil
		}
		t.Alt = jetzt
		d.setze(t)
		return t, getan, nil
	}
	neu, _ := alsEintrag(t.Neu)
	switch {
	case da && gleich(jetzt, neu):
		return t, nichtsZuTun, nil
	case da && sanft:
		return t, ausgelassen, nil
	}
	if t.Bereich == bereichKind && (neu[feldKlasse] != nil || neu[feldFest] == true) &&
		!(u.darfSetzen(t.ID, feldKlasse, neu[feldKlasse]) && u.darfSetzen(t.ID, feldFest, neu[feldFest])) {
		return t, 0, nurEinteilung
	}
	t.Alt = nil
	if da {
		t.Alt = jetzt
	}
	t.Neu = neu
	d.setze(t)
	return t, getan, nil
}

// setze schreibt den neuen Wert ins Dokument.
func (d dokument) setze(t teil) {
	if d[t.Bereich] == nil {
		d[t.Bereich] = map[string]eintrag{}
	}
	eintraege := d[t.Bereich]
	switch {
	case t.Feld == "" && t.Neu == nil:
		delete(eintraege, t.ID)
	case t.Feld == "":
		// Eine Kopie: Der Verlauf hält denselben Eintrag, und dort darf er sich nicht mehr ändern.
		neu, _ := alsEintrag(t.Neu)
		eintraege[t.ID] = ohneLeere(maps.Clone(neu))
	default:
		if eintraege[t.ID] == nil {
			eintraege[t.ID] = eintrag{}
		}
		if t.Neu == nil {
			delete(eintraege[t.ID], t.Feld)
		} else {
			eintraege[t.ID][t.Feld] = t.Neu
		}
	}
}

// ohneLeere: Ein leeres Feld steht nie im Dokument, es fehlt. Zwei Schreibweisen für dasselbe wären
// zwei verschiedene Pläne.
func ohneLeere(e eintrag) eintrag {
	maps.DeleteFunc(e, func(_ string, w any) bool { return w == nil })
	return e
}

func (d dokument) nimmZurueck(teile []teil) {
	for _, t := range slices.Backward(teile) {
		t.Alt, t.Neu = t.Neu, t.Alt
		d.setze(t)
	}
}

// ── Die Regel: jedes Kind in einer Klasse seines Zweigs oder in keiner ───────

func (d dokument) passt(kind eintrag, klasse string) bool {
	k, da := d[bereichKlasse][klasse]
	return da && k["typ"] == kind[feldZweig]
}

// mussWeichen: Das Kind hat den Zweig gewechselt und kann in seiner Klasse nicht bleiben. Es
// herauszunehmen ist dann keine Entscheidung über die Einteilung.
func (d dokument) mussWeichen(t teil) bool {
	if t.Bereich != bereichKind || (t.Neu != nil && t.Neu != false) {
		return false
	}
	kind := d[bereichKind][t.ID]
	klasse, sitzt := kind[feldKlasse].(string)
	return !sitzt || !d.passt(kind, klasse)
}

func (d dokument) warumNichtDorthin(t teil, u umstaende) ablehnung {
	kind := d[bereichKind][t.ID]
	if wer := u.gehaltenVon(t.ID); wer != "" {
		return ablehnung(wer + " verschiebt " + kind.vollerName() + " gerade.")
	}
	klasse, gewaehlt := t.Neu.(string)
	switch {
	case !gewaehlt || d.passt(kind, klasse):
		return ""
	case d[bereichKlasse][klasse] == nil:
		return ablehnung("Die Klasse " + klasse + " gibt es nicht mehr.")
	}
	return ablehnung(kind.vollerName() + " ist inzwischen in einem anderen Zweig.")
}

// ordne nimmt Kinder aus Klassen, die es nicht mehr gibt oder die nicht zu ihrem Zweig gehören. Sie
// stehen dann sichtbar unter „Unverteilt“, statt in keiner Spalte zu erscheinen.
func (d dokument) ordne() (geaendert []teil) {
	for _, id := range slices.Sorted(maps.Keys(d[bereichKind])) {
		kind := d[bereichKind][id]
		aendere := func(feld string, neu any) {
			t := teil{Bereich: bereichKind, ID: id, Feld: feld, Alt: kind[feld], Neu: neu}
			d.setze(t)
			geaendert = append(geaendert, t)
		}
		if klasse, sitzt := kind[feldKlasse].(string); sitzt && !d.passt(kind, klasse) {
			aendere(feldKlasse, nil)
		}
		if kind[feldKlasse] == nil && kind[feldFest] == true {
			aendere(feldFest, false)
		}
	}
	return geaendert
}

// fasseZusammen macht aus mehreren Änderungen desselben Feldes eine und lässt weg, was sich aufhebt.
func fasseZusammen(teile []teil) []teil {
	type stelle struct{ bereich, id, feld string }
	bei := map[stelle]int{}
	var aus []teil
	for _, t := range teile {
		s := stelle{t.Bereich, t.ID, t.Feld}
		if i, da := bei[s]; da {
			aus[i].Neu = t.Neu
			continue
		}
		bei[s] = len(aus)
		aus = append(aus, t)
	}
	return slices.DeleteFunc(aus, func(t teil) bool { return gleich(t.Alt, t.Neu) })
}

// plaetzeVorher merkt sich zu jedem Kind, das seinen Platz verliert, wo es saß.
func (d dokument) plaetzeVorher(teile []teil, merke func(kind string, platz eintrag)) {
	vorher := map[string]eintrag{}
	for _, t := range teile {
		switch {
		case t.Bereich != bereichKind:
		case t.Feld == "" && t.Neu == nil:
			alt, _ := alsEintrag(t.Alt)
			vorher[t.ID] = eintrag{feldKlasse: alt[feldKlasse], feldFest: alt[feldFest]}
		case t.Feld == feldKlasse && t.Neu == nil:
			vorher[t.ID] = eintrag{feldKlasse: t.Alt, feldFest: d[bereichKind][t.ID][feldFest]}
		}
	}
	for _, t := range teile {
		if platz := vorher[t.ID]; platz != nil && t.Bereich == bereichKind && t.Feld == feldFest {
			platz[feldFest] = t.Alt
		}
	}
	for id, platz := range vorher {
		merke(id, platz)
	}
}

// namen der Kinder, die eine Änderung betrifft, auch wenn sie das Kind gerade entfernt hat.
func (d dokument) namen(teile []teil) map[string]string {
	namen := map[string]string{}
	for _, t := range teile {
		if t.Bereich != bereichKind {
			continue
		}
		e, da := d[bereichKind][t.ID]
		if !da {
			e, _ = alsEintrag(t.Alt)
		}
		namen[t.ID] = e.listenname()
	}
	return namen
}

// listenname in der Reihenfolge der Schülerliste: „Kaya, Emir“.
func (e eintrag) listenname() string {
	vor, _ := e["vorname"].(string)
	nach, _ := e["nachname"].(string)
	return nach + ", " + vor
}

// vollerName für Meldungen, in der Reihenfolge, in der man ihn spricht.
func (e eintrag) vollerName() string {
	vor, _ := e["vorname"].(string)
	nach, _ := e["nachname"].(string)
	return strings.TrimSpace(vor + " " + nach)
}

func istAblehnung(err error) (string, bool) {
	var a ablehnung
	if errors.As(err, &a) {
		return string(a), true
	}
	return "", false
}
