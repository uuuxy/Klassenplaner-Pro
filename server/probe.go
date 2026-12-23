package main

import (
	"context"
	"net/http"
	"slices"
	"strings"
)

// Probebetrieb (-probe): zum Ausprobieren auf dem eigenen Rechner. Alles läuft wie im Ernstfall, nur das
// Schulkonto ist nachgestellt: Jeder Anmeldename gilt, und das Passwort ist immer dasselbe. Der Server
// hört dabei nur auf den eigenen Rechner (konfiguration.go), und mit einem Verzeichnisdienst startet er
// so gar nicht erst.
const (
	probeAdmin    = "admin"
	probePasswort = "probe"
)

// probeleute sind erfunden. Sie haben beim ersten Start schon eine Rolle, damit die Verwaltung nicht leer
// ist.
var probeleute = []benutzer{
	{Konto: "k.meier", Vorname: "Klara", Nachname: "Meier", Rollen: []string{rolleKlasse6}},
	{Konto: "a.schulz", Vorname: "Arne", Nachname: "Schulz", Rollen: []string{rolleKlasse6}},
	{Konto: "d.aydin", Vorname: "Derya", Nachname: "Aydın", Rollen: []string{rolleKlasse6}},
	{Konto: "j.brandt", Vorname: "Jule", Nachname: "Brandt", Rollen: []string{rolleUnterstufe}},
	{Konto: "t.vogel", Vorname: "Tilo", Nachname: "Vogel", Rollen: []string{rolleLeitung}},
	{Konto: "r.winter", Vorname: "Rosa", Nachname: "Winter", Rollen: []string{rolleSekretariat}},
}

func probeZugang(_ context.Context, kennung, passwort string) (benutzer, error) {
	if passwort != probePasswort {
		return benutzer{}, errAbgelehnt
	}
	konto := strings.ToLower(kennung)
	if i := slices.IndexFunc(probeleute, func(b benutzer) bool { return b.Konto == konto }); i >= 0 {
		return probeleute[i], nil
	}
	vor, nach, beides := strings.Cut(konto, ".")
	if !beides {
		vor, nach = "", konto
	}
	return benutzer{Konto: konto, Vorname: erster(vor), Nachname: erster(nach) + strings.TrimPrefix(nach, strings.ToLower(erster(nach)))}, nil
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
	schreibeJSON(w, http.StatusOK, map[string]any{"schule": a.konf.Schulname, "probe": a.konf.Probe})
}
