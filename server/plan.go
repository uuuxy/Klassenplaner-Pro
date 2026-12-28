package main

import (
	"crypto/rand"
	"encoding/json"
	"log/slog"
	"slices"
	"strings"
	"sync"
	"time"
	"unicode"
)

const (
	// griffDauer: So lange hält jemand ein Kind höchstens fest. Gemeldet wird das Loslassen vom
	// Fenster; die Frist greift nur, wenn die Meldung ausbleibt.
	griffDauer = 60 * time.Second
	// gemerkteKennungen: Reißt die Verbindung, schickt ein Fenster Unbestätigtes noch einmal. An der
	// Kennung erkennt der Plan, was er schon verbucht hat.
	gemerkteKennungen = 2000
)

// planstand ist alles, was von einem Plan auf der Platte liegt, bis auf den Verlauf.
type planstand struct {
	// Nr zählt jede Änderung.
	Nr int64 `json:"nr"`
	// Bestand wechselt mit jeder neuen Schülerliste: Danach tragen dieselben Nummern andere Kinder,
	// und was noch für die alte Liste unterwegs ist, darf nicht mehr gelten.
	Bestand   string    `json:"bestand"`
	Geaendert time.Time `json:"geaendert"`
	// Personen, die je mitgearbeitet haben; ihre Stelle hier ist ihre Nummer und bestimmt die Farbe.
	Personen []mitarbeiter `json:"personen"`
	Dokument dokument      `json:"dokument"`
}

type mitarbeiter struct {
	Konto   string `json:"konto"`
	Voll    string `json:"voll"`    // Klara Meier
	Kurz    string `json:"kurz"`    // K. Meier
	Kuerzel string `json:"kuerzel"` // KM
}

// plan ist der gemeinsame Plan eines Jahrgangs. Alles läuft durch mu: Die Reihenfolge, in der der
// Server Änderungen annimmt, ist damit für alle Fenster dieselbe.
type plan struct {
	id     string
	mu     sync.Mutex
	stand  planstand
	ablage planablage
	jetzt  func() time.Time

	verlauf  []verlaufseintrag
	leute    []*leitung
	verbucht []string
	// vorher: wo Kinder saßen, die ihren Platz verloren haben, siehe umstaende.zuletzt. Nur bis zum
	// Neustart.
	vorher map[string]eintrag
}

func oeffnePlan(id string, ablage planablage, jetzt func() time.Time) (*plan, error) {
	p := &plan{id: id, ablage: ablage, jetzt: jetzt, vorher: map[string]eintrag{}}
	stand, verlauf, err := ablage.lies()
	if err != nil {
		return nil, err
	}
	if stand == nil {
		stand = &planstand{Bestand: neueKennung()}
	}
	if stand.Dokument == nil {
		stand.Dokument = dokument{}
	}
	// Nach dem Löschen für alle braucht auch niemand mehr zu wissen, wer daran gearbeitet hat.
	if len(stand.Dokument[bereichKind]) == 0 && len(verlauf) == 0 {
		stand.Personen = nil
	}
	// Eine Sicherung aus dem laufenden Betrieb erwischt womöglich einen Verlauf, der weiter ist als der
	// Plan. Diese Schritte gibt es nicht mehr, und ihre Nummern werden neu vergeben.
	gilt := slices.DeleteFunc(slices.Clone(verlauf), func(e verlaufseintrag) bool { return e.Nr > stand.Nr })
	if zuviel := len(verlauf) - len(gilt); zuviel > 0 {
		slog.Warn("Der Verlauf war weiter als der Plan, seine letzten Einträge entfallen", "plan", id, "anzahl", zuviel)
		if err := ablage.schreibeVerlauf(gilt); err != nil {
			return nil, err
		}
	}
	p.stand, p.verlauf = *stand, gilt
	return p, nil
}

// liesNeu holt den Plan wieder von der Platte, nachdem eine Änderung mittendrin abbrach: Dort steht nur, was
// ganz übernommen ist. Alle Fenster verbinden sich neu und bekommen dabei diesen Stand.
func (p *plan) liesNeu() {
	p.mu.Lock()
	defer p.mu.Unlock()
	neu, err := oeffnePlan(p.id, p.ablage, p.jetzt)
	if err != nil {
		slog.Error("Plan nicht neu gelesen", "plan", p.id, "fehler", err)
		return
	}
	p.stand, p.verlauf, p.vorher = neu.stand, neu.verlauf, neu.vorher
	for _, l := range p.leute {
		l.ende(nil)
	}
	p.leute = nil
}

func neueKennung() string { return strings.ToLower(rand.Text()) }

// ── Nachrichten ──────────────────────────────────────────────────────────────

// eingang ist eine Nachricht aus einem Fenster. Typ entscheidet, welche Angaben gelten.
type eingang struct {
	Typ string `json:"typ"`

	// aenderung und ersetzen
	Kennung string `json:"kennung"`
	Bestand string `json:"bestand"`
	Art     string `json:"art"`
	Zweig   string `json:"zweig"`
	Sanft   bool   `json:"sanft"`
	Teile   []teil `json:"teile"`

	// ersetzen
	Dokument dokument `json:"dokument"`
	// NurLeer: Das Fenster sah einen leeren Plan. Hat inzwischen jemand eine Liste hochgeladen, darf
	// die zweite sie nicht wegwischen.
	NurLeer bool `json:"nurLeer"`

	// davor: Nr nennt die neue Liste, deren Vorgänger zurückkommen soll. Mit NurEigene gilt das nur,
	// solange seither niemand anders weitergearbeitet hat; so nimmt Rückgängig nichts von anderen mit.
	Nr        int64 `json:"nr"`
	NurEigene bool  `json:"nurEigene"`

	// marke: was dieses Fenster gerade mit einem Kind tut
	Kind string `json:"kind"`
}

type nachricht map[string]any

type person struct {
	P       int    `json:"p"`
	Name    string `json:"name"`
	Kuerzel string `json:"kuerzel"`
}

func (p *plan) personNr(nr int) person {
	return person{P: nr, Name: p.name(nr), Kuerzel: p.stand.Personen[nr].Kuerzel}
}

// name ist die Kurzform. Bei zwei K. Meier steht der ganze Name da, sonst weiß niemand, wer gemeint ist.
func (p *plan) name(nr int) string {
	m := p.stand.Personen[nr]
	for i, andere := range p.stand.Personen {
		if i != nr && andere.Kurz == m.Kurz {
			return m.Voll
		}
	}
	return m.Kurz
}

// anAlle verschickt an alle Fenster. Wer nicht hinterherkommt, wird getrennt und holt sich beim
// Wiederverbinden den ganzen Stand; auf ein hängendes Gerät wartet hier niemand.
func (p *plan) anAlle(n nachricht) {
	roh, err := json.Marshal(n)
	if err != nil {
		slog.Error("Nachricht nicht verschickt", "fehler", err)
		return
	}
	for _, l := range slices.Clone(p.leute) {
		l.schicke(roh)
	}
}

func (l *leitung) an(n nachricht) {
	roh, err := json.Marshal(n)
	if err != nil {
		slog.Error("Nachricht nicht verschickt", "fehler", err)
		return
	}
	l.schicke(roh)
}

// ── Kommen und Gehen ─────────────────────────────────────────────────────────

func (p *plan) tritBei(l *leitung) {
	p.mu.Lock()
	defer p.mu.Unlock()
	// Dasselbe Fenster verbindet sich neu, und die alte Leitung ist noch nicht als tot erkannt. Sie
	// hielte sonst das Kind fest, das gerade hier gezogen wird.
	for _, alte := range slices.Clone(p.leute) {
		if alte.fenster == l.fenster && alte.wer.Konto == l.wer.Konto {
			p.entferne(alte)
			alte.ende(nil)
		}
	}
	p.trageEin(l)
	p.leute = append(p.leute, l)
	l.an(nachricht{
		"typ": "stand", "nr": p.stand.Nr, "bestand": p.stand.Bestand, "dokument": p.stand.Dokument,
		"p": l.p, "einteilen": l.darfEinteilen, "personen": p.anwesende(), "marken": p.marken(),
		"programm": l.programm,
	})
	p.anAlle(nachricht{"typ": "anwesend", "personen": p.anwesende()})
}

func (p *plan) geh(l *leitung) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.entferne(l) {
		p.anAlle(nachricht{"typ": "anwesend", "personen": p.anwesende()})
		p.anAlle(nachricht{"typ": "marken", "marken": p.marken()})
	}
}

// entferne nimmt die Leitung aus dem Plan. Was danach noch von ihr kommt, gilt nicht mehr.
func (p *plan) entferne(l *leitung) bool {
	i := slices.Index(p.leute, l)
	if i >= 0 {
		p.leute = slices.Delete(p.leute, i, i+1)
	}
	return i >= 0
}

// trageEin gibt der Person ihre Nummer. Auf die Platte kommt sie mit ihrer ersten Änderung; wer nur
// zusieht, steht dort nicht.
func (p *plan) trageEin(l *leitung) {
	neu := mitarbeiter{Konto: l.wer.Konto, Voll: l.wer.voll(), Kurz: l.wer.kurz(), Kuerzel: l.wer.kuerzel()}
	l.p = slices.IndexFunc(p.stand.Personen, func(m mitarbeiter) bool { return m.Konto == neu.Konto })
	if l.p < 0 {
		l.p = len(p.stand.Personen)
		p.stand.Personen = append(p.stand.Personen, neu)
	}
	p.stand.Personen[l.p] = neu
}

// anwesende nennt jede Person einmal, auch wenn sie zwei Fenster offen hat.
func (p *plan) anwesende() []person {
	da := []person{}
	for _, l := range p.leute {
		if !slices.ContainsFunc(da, func(x person) bool { return x.P == l.p }) {
			da = append(da, p.personNr(l.p))
		}
	}
	return da
}

// ── Wer gerade was in der Hand hat ───────────────────────────────────────────

// marke zeigt den anderen, was ein Fenster mit einem Kind tut: ausgewählt, im Dialog offen oder am
// Ziehen. Ein gezogenes Kind kann solange niemand anders umsetzen.
type marke struct {
	Fenster string `json:"fenster"`
	P       int    `json:"p"`
	Kind    string `json:"kind"`
	Art     string `json:"art"`
}

const markeZieht = "zieht"

var markenarten = []string{"waehlt", "bearbeitet", markeZieht}

func (p *plan) marken() []marke {
	alle := []marke{}
	for _, l := range p.leute {
		for _, art := range markenarten {
			if kind := l.marken[art]; kind != "" {
				alle = append(alle, marke{Fenster: l.fenster, P: l.p, Kind: kind, Art: art})
			}
		}
	}
	return alle
}

func (p *plan) markiere(l *leitung, art, kind string) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if !slices.Contains(p.leute, l) || !slices.Contains(markenarten, art) ||
		(kind != "" && !kindNummer.MatchString(kind)) || l.marken[art] == kind {
		return
	}
	if art == markeZieht && kind != "" {
		if wer := p.gehaltenVon(kind, l); wer != "" {
			l.an(nachricht{"typ": "besetzt", "kind": kind, "name": wer})
			return
		}
		l.gegriffen = p.jetzt()
		time.AfterFunc(griffDauer, func() { p.loeseAlten(l, kind) })
	}
	l.marken[art] = kind
	p.anAlle(nachricht{"typ": "marken", "marken": p.marken()})
}

// loeseAlten löst einen Griff, den das Fenster nie losgelassen hat.
func (p *plan) loeseAlten(l *leitung, kind string) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if l.marken[markeZieht] == kind && p.jetzt().Sub(l.gegriffen) >= griffDauer {
		l.marken[markeZieht] = ""
		p.anAlle(nachricht{"typ": "marken", "marken": p.marken()})
	}
}

func (p *plan) gehaltenVon(kind string, ausser *leitung) string {
	for _, l := range p.leute {
		if l != ausser && l.marken[markeZieht] == kind {
			return p.name(l.p)
		}
	}
	return ""
}

// ── Änderungen ───────────────────────────────────────────────────────────────

const (
	inzwischenErsetzt = ablehnung("Der Plan wurde inzwischen durch eine neue Liste ersetzt. Deine letzte Änderung galt noch der alten.")
	speichernGestoert = ablehnung("Der Server kann gerade nicht speichern. Deine letzte Änderung ist nicht übernommen.")
	listeSchonDa      = ablehnung("Inzwischen hat schon jemand eine Liste hochgeladen. Du siehst jetzt diesen Plan.")
	schonWeiter       = ablehnung("Das lässt sich nicht mehr zurücknehmen: Andere haben inzwischen weitergearbeitet.")
	// Wortgleich in domain.svelte.ts: Dieselbe Meldung steht dann nur einmal da.
	planZu = ablehnung("Der Plan ist abgeschlossen. Ändern lässt er sich erst, wenn ihn jemand wieder öffnet.")
)

// verbuche nimmt eine Änderung an, sichert sie und schickt sie an alle, auch an den Absender: Für ihn
// ist sie die Bestätigung.
func (p *plan) verbuche(l *leitung, e eingang) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if !slices.Contains(p.leute, l) || p.schonVerbucht(l, e) {
		return
	}
	if e.Bestand != p.stand.Bestand {
		l.lehneAb(e, inzwischenErsetzt)
		return
	}
	if p.stand.Dokument.abgeschlossen() && !nurAbschluss(e.Teile) {
		l.lehneAb(e, planZu)
		return
	}
	ersteAmTag := p.hebeTagAuf()
	wirksam, uebergangen, err := p.stand.Dokument.uebernimm(e.Teile, e.Sanft, umstaende{
		darfEinteilen: l.darfEinteilen,
		gehaltenVon:   func(kind string) string { return p.gehaltenVon(kind, l) },
		zuletzt:       func(kind string) eintrag { return p.vorher[kind] },
	})
	if err != nil {
		l.lehneAb(e, err)
		return
	}
	n := nachricht{"typ": "aenderung", "kennung": e.Kennung, "fenster": l.fenster, "p": l.p, "art": e.Art,
		"zweig": e.Zweig, "teile": wirksam, "uebergangen": uebergangen}
	if len(wirksam) == 0 {
		p.merkeKennung(e.Kennung)
		n["nr"], n["teile"] = p.stand.Nr, []teil{}
		l.an(n)
		return
	}
	vorher := p.stand
	p.stand.Nr++
	p.stand.Geaendert = p.jetzt()
	zeile := verlaufseintrag{Nr: p.stand.Nr, Zeit: p.stand.Geaendert, P: l.p, Art: e.Art, Zweig: e.Zweig,
		Teile: ohneWuerfe(wirksam), Namen: p.stand.Dokument.namen(wirksam), ErsteAmTag: ersteAmTag}
	if err := p.sichere(zeile); err != nil {
		slog.Error("Änderung nicht gespeichert", "plan", p.id, "fehler", err)
		p.stand.Nr, p.stand.Geaendert = vorher.Nr, vorher.Geaendert
		p.stand.Dokument.nimmZurueck(wirksam)
		l.lehneAb(e, speichernGestoert)
		return
	}
	p.stand.Dokument.plaetzeVorher(wirksam, func(kind string, platz eintrag) { p.vorher[kind] = platz })
	p.merkeKennung(e.Kennung)
	n["nr"], n["zeit"] = p.stand.Nr, p.stand.Geaendert
	p.anAlle(n)
}

// ersetze tauscht den ganzen Plan aus: neue Schülerliste, Projektdatei oder „für alle löschen“.
func (p *plan) ersetze(l *leitung, e eingang) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if !slices.Contains(p.leute, l) || p.schonVerbucht(l, e) {
		return
	}
	leer := len(p.stand.Dokument[bereichKind]) == 0
	switch {
	case e.NurLeer && !leer:
		l.lehneAb(e, listeSchonDa)
	// Die erste Liste darf auch das Sekretariat hochladen: Da ist noch keine Einteilung, die jemand
	// verlieren könnte.
	case !leer && !l.darfEinteilen:
		l.lehneAb(e, nurEinteilung)
	case p.stand.Dokument.abgeschlossen():
		l.lehneAb(e, planZu)
	case !gueltigeKennung(e.Bestand), e.Bestand == p.stand.Bestand:
		l.lehneAb(e, fensterAlt)
	default:
		if err := e.Dokument.pruefe(); err != nil {
			l.lehneAb(e, err)
			return
		}
		p.tausche(l, e, e.Bestand, e.Dokument)
	}
}

// holeDavor macht eine neue Liste oder Projektdatei ungeschehen, auch wenn sie jemand anders geladen
// hat und dessen Fenster längst zu ist. Ebenso alles seit Beginn eines Tages, siehe hebeTagAuf.
func (p *plan) holeDavor(l *leitung, e eingang) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if !slices.Contains(p.leute, l) || p.schonVerbucht(l, e) {
		return
	}
	switch {
	case !l.darfEinteilen:
		l.lehneAb(e, nurEinteilung)
		return
	case p.stand.Dokument.abgeschlossen():
		l.lehneAb(e, planZu)
		return
	case e.NurEigene && slices.ContainsFunc(p.verlauf, func(v verlaufseintrag) bool { return v.Nr > e.Nr && v.P != l.p }):
		l.lehneAb(e, schonWeiter)
		return
	}
	stand, err := p.ablage.holeBeiseite(e.Nr)
	if err != nil {
		l.lehneAb(e, err)
		return
	}
	e.Art = "davor"
	p.tausche(l, e, neueKennung(), stand.Dokument)
}

// tausche setzt den neuen Plan ein und schickt ihn an alle. Der alte bleibt als Datei liegen, damit ihn
// auch jemand anders zurückholen kann; nur beim Löschen für alle bleibt nichts, auch kein Verlauf.
func (p *plan) tausche(l *leitung, e eingang, bestand string, neu dokument) {
	if neu == nil {
		neu = dokument{}
	}
	for _, eintraege := range neu {
		for _, x := range eintraege {
			ohneLeere(x)
		}
	}
	neu.ordne()
	ersteAmTag := e.Art != artLoeschen && p.hebeTagAuf()
	vorher, verlauf := p.stand, p.verlauf
	p.stand.Nr++
	p.stand.Geaendert = p.jetzt()
	p.stand.Bestand, p.stand.Dokument = bestand, neu
	if err := p.sichereTausch(l.p, e.Art, vorher, ersteAmTag); err != nil {
		slog.Error("Neuer Plan nicht gespeichert", "plan", p.id, "fehler", err)
		p.stand, p.verlauf = vorher, verlauf
		l.lehneAb(e, speichernGestoert)
		return
	}
	p.vorher = map[string]eintrag{}
	// Wer noch etwas in der Hand hatte, hielt ein Kind der alten Liste.
	for _, alle := range p.leute {
		clear(alle.marken)
	}
	p.merkeKennung(e.Kennung)
	p.anAlle(nachricht{"typ": "ersetzt", "kennung": e.Kennung, "fenster": l.fenster, "p": l.p, "art": e.Art,
		"nr": p.stand.Nr, "zeit": p.stand.Geaendert, "bestand": p.stand.Bestand, "dokument": p.stand.Dokument,
		"davor": len(vorher.Dokument[bereichKind]) > 0 && e.Art != artLoeschen})
	p.anAlle(nachricht{"typ": "marken", "marken": p.marken()})
}

func (p *plan) sichereTausch(wer int, art string, vorher planstand, ersteAmTag bool) error {
	if art == artLoeschen {
		p.verlauf = nil
		return p.ablage.leere(p.stand)
	}
	zeile := verlaufseintrag{Nr: p.stand.Nr, Zeit: p.stand.Geaendert, P: wer, Art: art,
		Kinder: len(p.stand.Dokument[bereichKind]), Davor: len(vorher.Dokument[bereichKind]) > 0, ErsteAmTag: ersteAmTag}
	if zeile.Davor {
		if err := p.ablage.legeBeiseite(p.stand.Nr, vorher); err != nil {
			return err
		}
	}
	return p.sichere(zeile)
}

// hebeTagAuf hebt vor der ersten Änderung eines Tages den Plan auf, wie ihn der letzte Arbeitstag hinterließ. Erst
// dann steht fest, dass es sein letzter Stand war. Ob es gelang, steht im Verlauf bei dieser Änderung.
func (p *plan) hebeTagAuf() bool {
	heute := tagVon(p.jetzt())
	if p.ablage.tage == 0 || len(p.stand.Dokument[bereichKind]) == 0 || tagVon(p.stand.Geaendert) == heute {
		return false
	}
	if err := p.ablage.legeTagBeiseite(p.stand.Nr+1, heute, p.stand); err != nil {
		slog.Warn("Der Stand des letzten Arbeitstags ist nicht aufgehoben", "plan", p.id, "fehler", err)
		return false
	}
	return true
}

func (p *plan) raeumeTage() {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.ablage.raeumeTage(tagVon(p.jetzt()))
}

// sichere schreibt erst den Plan, dann den Verlauf. Bricht der Strom dazwischen ab, fehlt höchstens
// eine Zeile im Verlauf, nie eine Änderung im Plan.
func (p *plan) sichere(e verlaufseintrag) error {
	if err := p.ablage.schreibe(p.stand); err != nil {
		return err
	}
	if err := p.ablage.haengeAn(e); err != nil {
		slog.Error("Verlauf nicht geschrieben", "plan", p.id, "fehler", err)
	}
	p.verlauf = append(p.verlauf, e)
	return nil
}

func (l *leitung) lehneAb(e eingang, err error) {
	grund, ok := istAblehnung(err)
	if !ok {
		slog.Error("Änderung gescheitert", "fehler", err)
		grund = string(speichernGestoert)
	}
	l.an(nachricht{"typ": "abgelehnt", "kennung": e.Kennung, "grund": grund})
}

func (p *plan) schonVerbucht(l *leitung, e eingang) bool {
	if !slices.Contains(p.verbucht, e.Kennung) {
		return false
	}
	l.an(nachricht{"typ": "schon", "kennung": e.Kennung})
	return true
}

func (p *plan) merkeKennung(k string) {
	p.verbucht = append(p.verbucht, k)
	if zuviel := len(p.verbucht) - gemerkteKennungen; zuviel > 0 {
		p.verbucht = slices.Delete(p.verbucht, 0, zuviel)
	}
}

func gueltigeKennung(k string) bool {
	return len(k) >= 8 && len(k) <= 64 && strings.IndexFunc(k, func(r rune) bool {
		return r > unicode.MaxASCII || (!unicode.IsLetter(r) && !unicode.IsDigit(r) && r != '-')
	}) < 0
}

// aendereRechte gilt sofort, auch in offenen Fenstern: Wer keine Rolle mehr hat, sieht nichts mehr.
func (p *plan) aendereRechte(konto string, darfOeffnen, darfEinteilen bool) {
	p.mu.Lock()
	defer p.mu.Unlock()
	for _, l := range slices.Clone(p.leute) {
		switch {
		case l.wer.Konto != konto:
		case !darfOeffnen:
			p.entferne(l)
			l.beende("Du hast für diesen Plan keine Rolle mehr.")
		case l.darfEinteilen != darfEinteilen:
			l.darfEinteilen = darfEinteilen
			l.an(nachricht{"typ": "rechte", "einteilen": darfEinteilen})
		}
	}
}
