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

// Rollen: Wer welchen Plan öffnet und was er darin darf. Jede Person hat genau eine, vergeben wird sie
// in der App. Ohne Rolle sieht niemand etwas.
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
	ID     string `json:"id"`
	Name   string `json:"name"`
	Rechte string `json:"rechte"`
	plaene map[string]recht
	// vergibt Rollen an andere.
	vergibt bool
}

var rollen = []rolle{
	{ID: rolleKlasse6, Name: "Klassenleitung der 6", Rechte: "Jahrgang 7 einteilen",
		plaene: map[string]recht{"j7": alles}},
	{ID: rolleUnterstufe, Name: "Unterstufenleitung", Rechte: "Jahrgang 5 einteilen",
		plaene: map[string]recht{"j5": alles}},
	{ID: rolleLeitung, Name: "Schulleitung", Rechte: "Beide Jahrgänge einteilen, Rollen vergeben",
		plaene: map[string]recht{"j5": alles, "j7": alles}, vergibt: true},
	{ID: rolleSekretariat, Name: "Sekretariat", Rechte: "Schülerlisten pflegen, Einteilung ansehen",
		plaene: map[string]recht{"j5": nurListe, "j7": nurListe}},
	{ID: rolleAdmin, Name: "Admin", Rechte: "Beide Jahrgänge einteilen, Rollen vergeben",
		plaene: map[string]recht{"j5": alles, "j7": alles}, vergibt: true},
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
	Rolle                    string
	// sitzung endet mit der Anmeldung.
	sitzung context.Context
}

func (b benutzer) recht(plan string) recht {
	r, _ := rolleMit(b.Rolle)
	return r.plaene[plan]
}

func (b benutzer) darfOeffnen(plan string) bool   { return b.recht(plan) > keins }
func (b benutzer) darfEinteilen(plan string) bool { return b.recht(plan) == alles }

func (b benutzer) darfRollenVergeben() bool {
	r, _ := rolleMit(b.Rolle)
	return r.vergibt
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
	// wartend hat sich angemeldet und noch keine Rolle. Nur bis zum Neustart:
	// Wer nie eine bekommt, soll hier nicht gespeichert bleiben.
	wartend map[string]string
}

type rolleneintrag struct {
	Name  string `json:"name"`
	Rolle string `json:"rolle"`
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

func (l *rollenliste) von(konto string) string {
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.admins[konto] {
		return rolleAdmin
	}
	return l.eintraege[konto].Rolle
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

// setze gibt jemandem eine Rolle. Mit einer leeren verschwindet die Person ganz.
func (l *rollenliste) setze(konto, id string) error {
	l.mu.Lock()
	defer l.mu.Unlock()
	vorher, da := l.eintraege[konto]
	if id == "" {
		delete(l.eintraege, konto)
	} else {
		l.eintraege[konto] = rolleneintrag{Name: cmp.Or(vorher.Name, l.wartend[konto]), Rolle: id}
	}
	if err := schreibeJSONDatei(l.pfad, l.eintraege); err != nil {
		delete(l.eintraege, konto)
		if da {
			l.eintraege[konto] = vorher
		}
		return err
	}
	delete(l.wartend, konto)
	return nil
}

type rollenzeile struct {
	Konto string `json:"konto"`
	Name  string `json:"name"`
	// Rolle fehlt denen, die sich angemeldet haben und noch keine bekommen haben.
	Rolle string `json:"rolle"`
}

// zeilen: Wer wartet, steht oben, und wer hier nicht zu ändern ist, unten.
func (l *rollenliste) zeilen() []rollenzeile {
	l.mu.Lock()
	defer l.mu.Unlock()
	zeilen := []rollenzeile{}
	for _, konto := range slices.Sorted(maps.Keys(l.wartend)) {
		zeilen = append(zeilen, rollenzeile{Konto: konto, Name: l.wartend[konto]})
	}
	for _, konto := range slices.Sorted(maps.Keys(l.eintraege)) {
		if e := l.eintraege[konto]; !l.admins[konto] {
			zeilen = append(zeilen, rollenzeile{Konto: konto, Name: e.Name, Rolle: e.Rolle})
		}
	}
	for _, konto := range slices.Sorted(maps.Keys(l.admins)) {
		zeilen = append(zeilen, rollenzeile{Konto: konto, Rolle: rolleAdmin})
	}
	return zeilen
}

// ── Türen ────────────────────────────────────────────────────────────────────

func (a *app) rollenLesen(w http.ResponseWriter, _ *http.Request, _ benutzer) {
	schreibeJSON(w, http.StatusOK, map[string]any{"rollen": rollen, "personen": a.rollen.zeilen()})
}

func (a *app) rollenSetzen(w http.ResponseWriter, r *http.Request, b benutzer) {
	var ein struct {
		Konto string `json:"konto"`
		Rolle string `json:"rolle"`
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
	case ein.Rolle != "" && !bekannt, ein.Rolle == rolleAdmin:
		fehler(w, http.StatusBadRequest, "Diese Rolle gibt es nicht.")
		return
	case konto == b.Konto:
		// Sonst nimmt sich jemand aus Versehen die eigenen Rechte.
		fehler(w, http.StatusBadRequest, "Die eigene Rolle ändert jemand anders aus der Schulleitung.")
		return
	case a.konf.Admins[konto]:
		fehler(w, http.StatusBadRequest, "Dieses Konto ist schon Admin und darf alles.")
		return
	}
	if err := a.rollen.setze(konto, ein.Rolle); err != nil {
		intern(w, err)
		return
	}
	betroffen := benutzer{Konto: konto, Rolle: a.rollen.von(konto)}
	for id, p := range a.plaene {
		p.aendereRechte(konto, betroffen.darfOeffnen(id), betroffen.darfEinteilen(id))
	}
	a.rollenLesen(w, r, b)
}
