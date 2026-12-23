package main

import (
	"net/http"
	"slices"
)

// Probebetrieb (-probe): zum Ausprobieren auf dem eigenen Rechner, mit erfundenen Leuten statt einer
// Anmeldung. Jedes Fenster sagt selbst, wer es ist. So arbeiten zwei Fenster nebeneinander wie zwei
// Personen, was mit einem gemeinsamen Cookie nicht ginge. Der Server hört dabei nur auf den eigenen
// Rechner (konfiguration.go), und mit einem Verzeichnisdienst startet er so gar nicht erst.
var probeleute = []benutzer{
	{Konto: "k.meier", Vorname: "Klara", Nachname: "Meier", Rollen: []string{rolleKlasse6}},
	{Konto: "a.schulz", Vorname: "Arne", Nachname: "Schulz", Rollen: []string{rolleKlasse6}},
	{Konto: "d.aydin", Vorname: "Derya", Nachname: "Aydın", Rollen: []string{rolleKlasse6}},
	{Konto: "j.brandt", Vorname: "Jule", Nachname: "Brandt", Rollen: []string{rolleUnterstufe}},
	{Konto: "t.vogel", Vorname: "Tilo", Nachname: "Vogel", Rollen: []string{rolleLeitung}},
	{Konto: "r.winter", Vorname: "Rosa", Nachname: "Winter", Rollen: []string{rolleSekretariat}},
}

// probeperson liest, als wer sich das Fenster ausgibt: im Kopf X-Als, bei der Leitung in der Adresse,
// weil ein Browser ihr keine eigenen Köpfe mitgeben kann.
func probeperson(r *http.Request) (benutzer, bool) {
	als := r.Header.Get("X-Als")
	if als == "" {
		als = r.URL.Query().Get("als")
	}
	i := slices.IndexFunc(probeleute, func(b benutzer) bool { return b.Konto == als })
	if i < 0 {
		return benutzer{}, false
	}
	return probeleute[i], true
}

// besetzeProbe vergibt die Rollen beim ersten Start. Danach gelten die Änderungen aus der App.
func (l *rollenliste) besetzeProbe() error {
	if len(l.eintraege) > 0 {
		return nil
	}
	for _, b := range probeleute {
		if err := l.kennt(b); err != nil {
			return err
		}
		for _, rolle := range b.Rollen {
			if err := l.setze(b.Konto, rolle, true); err != nil {
				return err
			}
		}
	}
	return nil
}

// start sagt der Anmeldeseite, was sie zeigen soll. Diese Tür steht jedem offen.
func (a *app) start(w http.ResponseWriter, _ *http.Request) {
	type wahl struct {
		Konto  string   `json:"konto"`
		Name   string   `json:"name"`
		Rollen []string `json:"rollen"`
	}
	leute := []wahl{}
	if a.konf.Probe {
		for _, b := range probeleute {
			x := wahl{Konto: b.Konto, Name: b.voll(), Rollen: []string{}}
			for _, id := range a.rollen.von(b.Konto) {
				r, _ := rolleMit(id)
				x.Rollen = append(x.Rollen, r.Name)
			}
			leute = append(leute, x)
		}
	}
	schreibeJSON(w, http.StatusOK, map[string]any{"schule": a.konf.Schulname, "probe": a.konf.Probe, "leute": leute})
}
