package main

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"net/netip"
	"strings"
	"sync"
	"time"
)

const (
	cookieName = "klassenplaner_sitzung"
	// sitzungsDauer reicht für einen Schultag. Am Rechner im Lehrerzimmer endet die Anmeldung
	// außerdem mit dem Browser, denn das Cookie hat kein Ablaufdatum.
	sitzungsDauer = 12 * time.Hour
)

// sitzungen stehen nur im Speicher: Nach einem Neustart meldet man sich neu an, dafür liegt nichts
// davon auf der Platte.
type sitzungen struct {
	mu     sync.Mutex
	dauer  time.Duration
	offene map[[sha256.Size]byte]sitzung
}

// sitzung endet durch Abmelden oder Ablauf, und mit ihr jedes Fenster, das unter ihr offen ist: Am
// Rechner im Lehrerzimmer soll niemand unter fremdem Namen weiterarbeiten.
type sitzung struct {
	benutzer
	ende context.CancelCauseFunc
}

func neueSitzungen() *sitzungen {
	return &sitzungen{dauer: sitzungsDauer, offene: map[[sha256.Size]byte]sitzung{}}
}

func (s *sitzungen) beginne(laeuft context.Context, b benutzer) (token string) {
	roh := make([]byte, 32)
	_, _ = rand.Read(roh)
	token = base64.RawURLEncoding.EncodeToString(roh)
	var ende context.CancelCauseFunc
	b.sitzung, ende = context.WithCancelCause(laeuft)
	time.AfterFunc(s.dauer, func() { ende(grundZuGehen("Deine Anmeldung ist abgelaufen.")) })
	s.mu.Lock()
	defer s.mu.Unlock()
	for hash, alte := range s.offene {
		if alte.sitzung.Err() != nil {
			delete(s.offene, hash)
		}
	}
	s.offene[sha256.Sum256([]byte(token))] = sitzung{benutzer: b, ende: ende}
	return token
}

func (s *sitzungen) finde(token string) (benutzer, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	b, da := s.offene[sha256.Sum256([]byte(token))]
	return b.benutzer, da && b.sitzung.Err() == nil
}

func (s *sitzungen) beende(token string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	hash := sha256.Sum256([]byte(token))
	if b, da := s.offene[hash]; da {
		b.ende(grundZuGehen("Du hast dich abgemeldet."))
		delete(s.offene, hash)
	}
}

// angemeldet sagt, wer fragt. Die Rollen kommen jedes Mal frisch aus der Liste.
func (a *app) angemeldet(r *http.Request) (benutzer, bool) {
	b, ok := benutzer{}, false
	if a.konf.Probe {
		b, ok = probeperson(r)
	} else if c, err := r.Cookie(cookieName); err == nil {
		b, ok = a.sitzungen.finde(c.Value)
	}
	b.Rollen = a.rollen.von(b.Konto)
	return b, ok
}

func (a *app) cookie(wert string, dauer int) *http.Cookie {
	return &http.Cookie{Name: cookieName, Value: wert, Path: "/", MaxAge: dauer,
		HttpOnly: true, Secure: !a.konf.Lokal, SameSite: http.SameSiteStrictMode}
}

func (a *app) anmelden(w http.ResponseWriter, r *http.Request) {
	var ein struct {
		Kennung  string `json:"kennung"`
		Passwort string `json:"passwort"`
	}
	if !leseJSON(w, r, &ein) {
		return
	}
	kennung := strings.TrimSpace(ein.Kennung)
	switch {
	case a.konf.Probe:
		fehler(w, http.StatusBadRequest, "Im Probebetrieb wählst du eine Person aus.")
		return
	case kennung == "" || ein.Passwort == "":
		fehler(w, http.StatusBadRequest, "Bitte Anmeldename und Passwort eingeben.")
		return
	case len(kennung) > 254 || len(ein.Passwort) > 512:
		fehler(w, http.StatusBadRequest, "Anmeldename oder Passwort ist zu lang.")
		return
	}
	ip, konto, jetzt := netzVon(a.clientIP(r)), strings.ToLower(kennung), a.jetzt()
	if !a.bremseLaesstDurch(w, konto, ip, jetzt) {
		return
	}
	b, err := a.pruefeZugang(r.Context(), kennung, ein.Passwort)
	switch {
	case errors.Is(err, errAbgelehnt):
		// Beide Versuche bleiben verbucht. Ins Log kommt kein Name.
		slog.Info("Anmeldung abgelehnt", "grund", "Zugangsdaten")
		fehler(w, http.StatusUnauthorized, "Anmeldename oder Passwort stimmt nicht.")
		return
	case err != nil:
		// Ein Ausfall ist kein Fehlversuch, sonst sperrte er nach ein paar Versuchen alle aus.
		a.kontoBremse.zuruecknehmen(konto, jetzt)
		a.ipBremse.zuruecknehmen(ip, jetzt)
		fehler(w, http.StatusServiceUnavailable, "Die Anmeldung der Schule ist gerade nicht erreichbar. Bitte später noch einmal versuchen.")
		return
	}
	a.kontoBremse.erfolg(konto)
	// Nur den eigenen Versuch streichen: Im Schulnetz teilen sich oft viele eine Adresse.
	a.ipBremse.zuruecknehmen(ip, jetzt)
	if err := a.rollen.kennt(b); err != nil {
		slog.Warn("Name nicht nachgetragen", "fehler", err)
	}
	http.SetCookie(w, a.cookie(a.sitzungen.beginne(a.laeuft, b), 0))
	b.Rollen = a.rollen.von(b.Konto)
	a.ich(w, r, b)
}

func (a *app) abmelden(w http.ResponseWriter, r *http.Request) {
	if c, err := r.Cookie(cookieName); err == nil {
		a.sitzungen.beende(c.Value)
	}
	http.SetCookie(w, a.cookie("", -1))
	w.WriteHeader(http.StatusNoContent)
}

// ich sagt dem Fenster, wer angemeldet ist und welche Pläne dieser Person offenstehen.
func (a *app) ich(w http.ResponseWriter, _ *http.Request, b benutzer) {
	type planrecht struct {
		ID        string `json:"id"`
		Einteilen bool   `json:"einteilen"`
	}
	plaene, namen := []planrecht{}, []string{}
	for _, id := range planIDs {
		if b.darfOeffnen(id) {
			plaene = append(plaene, planrecht{ID: id, Einteilen: b.darfEinteilen(id)})
		}
	}
	for _, id := range b.Rollen {
		if r, ok := rolleMit(id); ok {
			namen = append(namen, r.Name)
		}
	}
	schreibeJSON(w, http.StatusOK, map[string]any{"konto": b.Konto, "name": b.voll(), "rollen": namen,
		"plaene": plaene, "vergibtRollen": b.darfRollenVergeben()})
}

// bremseLaesstDurch verbucht den Versuch schon vor der Frage an den Verzeichnisdienst und antwortet
// selbst, wenn er nicht durchgeht.
func (a *app) bremseLaesstDurch(w http.ResponseWriter, konto, ip string, jetzt time.Time) bool {
	rest := a.ipBremse.versuch(ip, jetzt)
	if rest == 0 {
		if rest = a.kontoBremse.versuch(konto, jetzt); rest > 0 {
			// Ein gesperrtes Konto soll nicht die Versuche des ganzen Schulnetzes aufbrauchen.
			a.ipBremse.zuruecknehmen(ip, jetzt)
		}
	}
	if rest > 0 {
		slog.Info("Anmeldung abgelehnt", "grund", "zu viele Fehlversuche")
		fehler(w, http.StatusTooManyRequests,
			fmt.Sprintf("Zu viele Fehlversuche. Bitte in %d Minuten erneut versuchen.", int(rest.Minutes())+1))
	}
	return rest == 0
}

// clientIP nimmt hinter einem Proxy die Adresse aus X-Real-IP. Ohne PROXY_VERTRAUEN gilt die
// Verbindung, weil sonst jeder den Kopf fälschen und Bremse und Netzliste ausweichen könnte.
func (a *app) clientIP(r *http.Request) string {
	if ip := strings.TrimSpace(r.Header.Get("X-Real-IP")); a.konf.ProxyVertrauen && ip != "" {
		return ip
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}

// netzVon fasst IPv6-Adressen zum /64-Netz zusammen: Ein Anschluss bekommt meist ein ganzes /64 und
// könnte der Bremse sonst mit jeder neuen Adresse ausweichen.
func netzVon(ip string) string {
	adresse, err := netip.ParseAddr(ip)
	switch {
	case err != nil:
		return ip
	case adresse.Is4() || adresse.Is4In6():
		return adresse.Unmap().String()
	}
	if netz, err := adresse.Prefix(64); err == nil {
		return netz.String()
	}
	return ip
}
