package main

import (
	"context"
	"errors"
	"net/http"
	"slices"
	"strings"
	"unicode/utf8"
)

// Probebetrieb (-probe): zum Ausprobieren auf dem eigenen Rechner. Alles läuft wie im Ernstfall, nur das
// Schulkonto ist nachgestellt: Jeder Anmeldename gilt, und das Passwort ist immer dasselbe. Der Server
// hört dabei nur auf den eigenen Rechner (konfiguration.go), und mit einem Verzeichnisdienst startet er
// so gar nicht erst.
const (
	probeAdmin    = "admin"
	probePasswort = "probe"
)

// probeleute sind erfunden. Sie haben beim ersten Start schon eine Rolle, damit „Rollen und Rechte“
// nicht leer ist.
var probeleute = []benutzer{
	{Konto: "k.meier", Vorname: "Klara", Nachname: "Meier", Rolle: rolleKlasse6},
	{Konto: "a.schulz", Vorname: "Arne", Nachname: "Schulz", Rolle: rolleKlasse6},
	{Konto: "d.aydin", Vorname: "Derya", Nachname: "Aydın", Rolle: rolleKlasse6},
	{Konto: "j.brandt", Vorname: "Jule", Nachname: "Brandt", Rolle: rolleUnterstufe},
	{Konto: "t.vogel", Vorname: "Tilo", Nachname: "Vogel", Rolle: rolleLeitung},
	{Konto: "r.winter", Vorname: "Rosa", Nachname: "Winter", Rolle: rolleSekretariat},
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
	return benutzer{Konto: konto, Vorname: gross(vor), Nachname: gross(nach)}, nil
}

func gross(s string) string {
	_, n := utf8.DecodeRuneInString(s)
	return strings.ToUpper(s[:n]) + s[n:]
}

// besetzeProbe vergibt die Rollen beim ersten Start. Danach gelten die Änderungen aus der App.
func (l *rollenliste) besetzeProbe() error {
	if len(l.eintraege) > 0 {
		return nil
	}
	for _, b := range probeleute {
		if err := errors.Join(l.kennt(b), l.setze(b.Konto, b.Rolle)); err != nil {
			return err
		}
	}
	return nil
}

// start sagt der Anmeldeseite, was sie zeigen soll. Diese Tür steht jedem offen.
func (a *app) start(w http.ResponseWriter, _ *http.Request) {
	schreibeJSON(w, http.StatusOK, map[string]any{"schule": a.konf.Schulname, "probe": a.konf.Probe})
}
