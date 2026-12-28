package main

import (
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"
)

// Der Verlauf sagt, wer wann was geändert hat. Er liegt beim Plan und wird mit ihm gelöscht.
type verlaufseintrag struct {
	Nr    int64     `json:"nr"`
	Zeit  time.Time `json:"zeit"`
	P     int       `json:"p"`
	Art   string    `json:"art,omitempty"`
	Zweig string    `json:"zweig,omitempty"`
	Teile []teil    `json:"teile,omitempty"`
	// Namen der betroffenen Kinder, wie sie damals hießen: Nach einer neuen Liste tragen dieselben
	// Nummern andere Kinder.
	Namen map[string]string `json:"namen,omitempty"`
	// Kinder: nach einer neuen Liste, wie viele darauf standen.
	Kinder int `json:"kinder,omitempty"`
	// Davor: Der Plan vor dieser Liste liegt noch da und lässt sich zurückholen.
	Davor bool `json:"davor,omitempty"`
	// ErsteAmTag: ebenso, weil es die erste Änderung eines Tages war und die Schule Tagesstände aufhebt.
	ErsteAmTag bool `json:"ersteAmTag,omitempty"`
}

const (
	artLoeschen = "loeschen"
	// verlaufSeite: So viele Einträge holt das Fenster auf einmal.
	verlaufSeite = 60
	// einzelnBis: Darüber nennt der Verlauf nur noch die Zahl der Kinder, etwa nach dem Würfeln.
	einzelnBis = 12
)

// ohneWuerfe lässt die gemerkten Würfe weg: Sie wiederholen nur, was an den Kindern schon steht.
func ohneWuerfe(teile []teil) []teil {
	return slices.DeleteFunc(slices.Clone(teile), func(t teil) bool {
		return t.Bereich == bereichWurf || (t.Bereich == bereichPlan && strings.HasPrefix(t.Feld, vorAktiverWurf))
	})
}

// verlaufszeile ist ein Eintrag, wie ihn das Fenster zeigt: mit Namen statt Nummern.
type verlaufszeile struct {
	verlaufseintrag
	Person person `json:"person"`
	// Anzahl der Kinder, die der Eintrag betrifft; Teile fehlen, wenn es zu viele sind.
	Anzahl int `json:"anzahl"`
}

// liesVerlauf blättert vom neuesten Eintrag zurück; vor ist die Nummer des letzten schon gezeigten.
// Mit suche kommen nur Einträge zu Kindern dieses Namens und zu Personen dieses Namens.
func (p *plan) liesVerlauf(vor int64, suche string) (zeilen []verlaufszeile, mehr bool) {
	p.mu.Lock()
	defer p.mu.Unlock()
	suche = strings.ToLower(strings.TrimSpace(suche))
	davor, tage := p.ablage.beiseite(), p.ablage.tagesstaende()
	zeilen = []verlaufszeile{}
	for _, e := range slices.Backward(p.verlauf) {
		if vor > 0 && e.Nr >= vor {
			continue
		}
		z := verlaufszeile{verlaufseintrag: e, Person: p.personNr(e.P)}
		z.Davor = e.Davor && slices.Contains(davor, e.Nr)
		z.ErsteAmTag = e.ErsteAmTag && slices.ContainsFunc(tage, func(t tagesstand) bool { return t.nr == e.Nr })
		if suche != "" && !strings.Contains(strings.ToLower(z.Person.Name), suche) {
			z.Teile = slices.DeleteFunc(slices.Clone(e.Teile), func(t teil) bool {
				return t.Bereich != bereichKind || !strings.Contains(strings.ToLower(e.Namen[t.ID]), suche)
			})
			if len(z.Teile) == 0 {
				continue
			}
		}
		if len(zeilen) == verlaufSeite {
			return zeilen, true
		}
		z.Namen = map[string]string{}
		for _, t := range z.Teile {
			if t.Bereich == bereichKind {
				z.Namen[t.ID] = e.Namen[t.ID]
			}
		}
		z.Anzahl = len(z.Namen)
		if z.Anzahl > einzelnBis {
			z.Teile, z.Namen = zaehlteile(z.Teile), nil
		}
		zeilen = append(zeilen, z)
	}
	return zeilen, false
}

// zaehlteile behält von einer großen Änderung nur, was zum Zählen reicht: wer dazukam, wer wegfiel und
// welche Felder sich änderten, ohne die Inhalte.
func zaehlteile(teile []teil) []teil {
	kurz := make([]teil, 0, len(teile))
	for _, t := range teile {
		switch {
		case t.Bereich != bereichKind:
			kurz = append(kurz, t)
		case t.Feld == "":
			kurz = append(kurz, teil{Bereich: t.Bereich, ID: t.ID, Alt: t.Alt != nil, Neu: t.Neu != nil})
		default:
			kurz = append(kurz, teil{Bereich: t.Bereich, ID: t.ID, Feld: t.Feld})
		}
	}
	return kurz
}

// ── Türen ────────────────────────────────────────────────────────────────────

func (a *app) verlaufLesen(w http.ResponseWriter, r *http.Request, _ benutzer, p *plan) {
	vor, _ := strconv.ParseInt(r.URL.Query().Get("vor"), 10, 64)
	zeilen, mehr := p.liesVerlauf(vor, r.URL.Query().Get("suche"))
	schreibeJSON(w, http.StatusOK, map[string]any{"zeilen": zeilen, "mehr": mehr})
}
