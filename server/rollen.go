package main

import (
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"io/fs"
	"maps"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"unicode"
	"unicode/utf8"
)

// Rollen: Wer welchen Plan öffnet und was er darin darf. Vergeben werden sie in der App. Eine Person
// kann mehrere haben, denn eine Klassenlehrkraft der 6 kann zugleich Unterstufenleitung sein. Ohne
// Rolle sieht niemand etwas.
const (
	rolleKlasse6     = "klasse6"
	rolleUnterstufe  = "unterstufe"
	rolleLeitung     = "leitung"
	rolleSekretariat = "sekretariat"
	// rolleAdmin steht fest in ADMINS, damit sich niemand aussperren kann.
	rolleAdmin = "admin"
)

type recht int

const (
	keins recht = iota
	// nurListe: die Schülerliste hochladen und ändern, die Einteilung nur ansehen.
	nurListe
	alles
)

type rolle struct {
	ID           string `json:"id"`
	Name         string `json:"name"`
	Beschreibung string `json:"beschreibung"`
	plaene       map[string]recht
	// vergibt Rollen an andere.
	vergibt bool
}

var rollen = []rolle{
	{ID: rolleKlasse6, Name: "Klassenlehrkraft der 6", Beschreibung: "Plant die 7. Klassen.",
		plaene: map[string]recht{"j7": alles}},
	{ID: rolleUnterstufe, Name: "Unterstufenleitung", Beschreibung: "Plant die 5. Klassen.",
		plaene: map[string]recht{"j5": alles}},
	{ID: rolleLeitung, Name: "Schulleitung", Beschreibung: "Plant beide Jahrgänge und vergibt Rollen.",
		plaene: map[string]recht{"j5": alles, "j7": alles}, vergibt: true},
	{ID: rolleSekretariat, Name: "Sekretariat", Beschreibung: "Lädt Schülerlisten hoch und ändert sie, sieht die Einteilung nur an.",
		plaene: map[string]recht{"j5": nurListe, "j7": nurListe}},
	{ID: rolleAdmin, Name: "Admin", plaene: map[string]recht{"j5": alles, "j7": alles}, vergibt: true},
}

// planIDs sind die Jahrgänge, die es gibt, in der Reihenfolge der Auswahl.
var planIDs = []string{"j5", "j7"}

func rolleMit(id string) (rolle, bool) {
	i := slices.IndexFunc(rollen, func(r rolle) bool { return r.ID == id })
	if i < 0 {
		return rolle{}, false
	}
	return rollen[i], true
}

// ── Wer angemeldet ist ───────────────────────────────────────────────────────

type benutzer struct {
	Konto, Vorname, Nachname string
	Rollen                   []string
	// sitzung endet mit der Anmeldung. Im Probebetrieb gibt es keine.
	sitzung context.Context
}

func (b benutzer) recht(plan string) recht {
	hoechstes := keins
	for _, id := range b.Rollen {
		if r, ok := rolleMit(id); ok {
			hoechstes = max(hoechstes, r.plaene[plan])
		}
	}
	return hoechstes
}

func (b benutzer) darfOeffnen(plan string) bool   { return b.recht(plan) > keins }
func (b benutzer) darfEinteilen(plan string) bool { return b.recht(plan) == alles }

func (b benutzer) darfRollenVergeben() bool {
	return slices.ContainsFunc(b.Rollen, func(id string) bool { r, _ := rolleMit(id); return r.vergibt })
}

func (b benutzer) voll() string {
	return cmp.Or(strings.TrimSpace(b.Vorname+" "+b.Nachname), b.Konto)
}

func erster(s string) string {
	r, n := utf8.DecodeRuneInString(strings.TrimSpace(s))
	if n == 0 {
		return ""
	}
	return string(unicode.ToUpper(r))
}

// kurz ist „K. Meier“: So steht der Name am Kind, dort ist wenig Platz.
func (b benutzer) kurz() string {
	if b.Vorname == "" || b.Nachname == "" {
		return b.voll()
	}
	return erster(b.Vorname) + ". " + b.Nachname
}

func (b benutzer) kuerzel() string {
	return cmp.Or(erster(b.Vorname)+erster(b.Nachname), erster(b.Konto))
}

// ── Vergebene Rollen ─────────────────────────────────────────────────────────

type rollenliste struct {
	mu        sync.Mutex
	pfad      string
	admins    map[string]bool
	eintraege map[string]rolleneintrag
	// wartend hat sich angemeldet und keine Rolle, noch nicht oder nicht mehr. Nur bis zum Neustart:
	// Wer nie eine bekommt, soll hier nicht gespeichert bleiben.
	wartend map[string]string
}

type rolleneintrag struct {
	Name   string   `json:"name"`
	Rollen []string `json:"rollen"`
}

func ladeRollen(daten string, admins map[string]bool) (*rollenliste, error) {
	l := &rollenliste{pfad: filepath.Join(daten, "rollen.json"), admins: admins,
		eintraege: map[string]rolleneintrag{}, wartend: map[string]string{}}
	if err := raeumeHalbes(daten); err != nil {
		return nil, err
	}
	roh, err := os.ReadFile(l.pfad)
	if errors.Is(err, fs.ErrNotExist) {
		return l, nil
	}
	if err != nil {
		return nil, err
	}
	return l, json.Unmarshal(roh, &l.eintraege)
}

func (l *rollenliste) von(konto string) []string {
	l.mu.Lock()
	defer l.mu.Unlock()
	r := slices.Clone(l.eintraege[konto].Rollen)
	if l.admins[konto] {
		r = append(r, rolleAdmin)
	}
	return r
}

// kennt trägt den Namen nach, sobald sich jemand anmeldet: Vergeben wird eine Rolle an den
// Anmeldenamen, und der allein sagt später wenig.
func (l *rollenliste) kennt(b benutzer) error {
	l.mu.Lock()
	defer l.mu.Unlock()
	e, da := l.eintraege[b.Konto]
	switch {
	case !da && !l.admins[b.Konto]:
		l.wartend[b.Konto] = b.voll()
		return nil
	case !da || e.Name == b.voll():
		return nil
	}
	e.Name = b.voll()
	l.eintraege[b.Konto] = e
	return schreibeJSONDatei(l.pfad, l.eintraege)
}

// setze gibt oder nimmt eine einzelne Rolle. Die ganze Liste zu schicken, überschriebe, was jemand
// anders aus der Schulleitung gerade an derselben Person ändert.
func (l *rollenliste) setze(konto, id string, an bool) error {
	l.mu.Lock()
	defer l.mu.Unlock()
	vorher, da := l.eintraege[konto]
	neue := slices.DeleteFunc(slices.Clone(vorher.Rollen), func(r string) bool { return r == id })
	if an {
		neue = append(neue, id)
		slices.Sort(neue)
	}
	if len(neue) == 0 {
		delete(l.eintraege, konto)
	} else {
		l.eintraege[konto] = rolleneintrag{Name: cmp.Or(vorher.Name, l.wartend[konto]), Rollen: neue}
	}
	if err := schreibeJSONDatei(l.pfad, l.eintraege); err != nil {
		delete(l.eintraege, konto)
		if da {
			l.eintraege[konto] = vorher
		}
		return err
	}
	delete(l.wartend, konto)
	if len(neue) == 0 && vorher.Name != "" {
		// Bleibt in der Liste stehen, damit sich ein versehentlich entfernter Haken wieder setzen lässt.
		l.wartend[konto] = vorher.Name
	}
	return nil
}

type rollenzeile struct {
	Konto  string   `json:"konto"`
	Name   string   `json:"name"`
	Rollen []string `json:"rollen"`
	// Fest: aus ADMINS, in der App nicht änderbar.
	Fest bool `json:"fest"`
}

func (l *rollenliste) zeilen() (vergeben, wartend []rollenzeile) {
	l.mu.Lock()
	defer l.mu.Unlock()
	vergeben, wartend = []rollenzeile{}, []rollenzeile{}
	for _, konto := range slices.Sorted(maps.Keys(l.eintraege)) {
		e := l.eintraege[konto]
		vergeben = append(vergeben, rollenzeile{Konto: konto, Name: e.Name, Rollen: e.Rollen, Fest: l.admins[konto]})
	}
	for _, konto := range slices.Sorted(maps.Keys(l.admins)) {
		if _, da := l.eintraege[konto]; !da {
			vergeben = append(vergeben, rollenzeile{Konto: konto, Rollen: []string{rolleAdmin}, Fest: true})
		}
	}
	for _, konto := range slices.Sorted(maps.Keys(l.wartend)) {
		wartend = append(wartend, rollenzeile{Konto: konto, Name: l.wartend[konto], Rollen: []string{}})
	}
	return vergeben, wartend
}

// ── Türen ────────────────────────────────────────────────────────────────────

func (a *app) rollenLesen(w http.ResponseWriter, _ *http.Request, _ benutzer) {
	vergeben, wartend := a.rollen.zeilen()
	waehlbar := slices.DeleteFunc(slices.Clone(rollen), func(r rolle) bool { return r.ID == rolleAdmin })
	schreibeJSON(w, http.StatusOK, map[string]any{"rollen": waehlbar, "personen": vergeben, "wartend": wartend})
}

func (a *app) rollenSetzen(w http.ResponseWriter, r *http.Request, b benutzer) {
	var ein struct {
		Konto string `json:"konto"`
		Rolle string `json:"rolle"`
		An    bool   `json:"an"`
	}
	if !leseJSON(w, r, &ein) {
		return
	}
	konto := strings.ToLower(strings.TrimSpace(ein.Konto))
	_, bekannt := rolleMit(ein.Rolle)
	switch {
	case konto == "" || len(konto) > 254 || strings.ContainsFunc(konto, unicode.IsControl):
		fehler(w, http.StatusBadRequest, "Bitte einen Anmeldenamen eingeben.")
		return
	case !bekannt || ein.Rolle == rolleAdmin:
		fehler(w, http.StatusBadRequest, "Diese Rolle gibt es nicht.")
		return
	case konto == b.Konto:
		// Sonst nimmt sich jemand aus Versehen die eigenen Rechte.
		fehler(w, http.StatusBadRequest, "Die eigenen Rollen ändert jemand anders aus der Schulleitung.")
		return
	}
	if err := a.rollen.setze(konto, ein.Rolle, ein.An); err != nil {
		intern(w, err)
		return
	}
	betroffen := benutzer{Konto: konto, Rollen: a.rollen.von(konto)}
	for id, p := range a.plaene {
		p.aendereRechte(konto, betroffen.darfOeffnen(id), betroffen.darfEinteilen(id))
	}
	a.rollenLesen(w, r, b)
}
