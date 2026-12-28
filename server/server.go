package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io"
	"io/fs"
	"log/slog"
	"net"
	"net/http"
	"path"
	"strings"
	"time"
)

type app struct {
	konf         konfiguration
	rollen       *rollenliste
	plaene       map[string]*plan
	sitzungen    *sitzungen
	kontoBremse  *bremse
	ipBremse     *bremse
	pruefeZugang func(ctx context.Context, kennung, passwort string) (benutzer, error)
	statisch     fs.FS
	// programm ist die Fassung der Oberfläche. Kommt ein Fenster nach einem Update mit einer alten
	// zurück, lädt es sich neu.
	programm string
	jetzt    func() time.Time
	// laeuft endet mit dem Server und mit ihm jede offene Leitung.
	laeuft context.Context
}

func neueApp(laeuft context.Context, konf konfiguration, statisch fs.FS) (*app, error) {
	a := &app{
		konf: konf, plaene: map[string]*plan{}, sitzungen: neueSitzungen(),
		kontoBremse: neueBremse(5, 15*time.Minute),
		// Im Schulnetz teilen sich oft alle eine Adresse. Den einzelnen Zugang schützt die kontoBremse.
		ipBremse:     neueBremse(60, 15*time.Minute),
		pruefeZugang: konf.LDAP.frage, statisch: statisch, jetzt: time.Now, laeuft: laeuft,
	}
	if start, err := fs.ReadFile(statisch, startseite); err == nil {
		summe := sha256.Sum256(start)
		a.programm = hex.EncodeToString(summe[:8])
	}
	for _, id := range planIDs {
		ablage, err := neueAblage(konf.Daten, id, konf.Tagesstaende)
		if err != nil {
			return nil, err
		}
		if a.plaene[id], err = oeffnePlan(id, ablage, a.jetzt); err != nil {
			return nil, err
		}
		a.plaene[id].raeumeTage()
	}
	if konf.Tagesstaende > 0 {
		go a.raeumeTage()
	}
	var err error
	if a.rollen, err = ladeRollen(konf.Daten, konf.Admins); err != nil {
		return nil, err
	}
	if konf.Probe {
		a.pruefeZugang = probeZugang
		err = a.rollen.besetzeProbe()
	}
	return a, err
}

// raeumeTage löscht abgelaufene Tagesstände auch dann, wenn niemand mehr am Plan arbeitet.
func (a *app) raeumeTage() {
	takt := time.NewTicker(time.Hour)
	defer takt.Stop()
	for {
		select {
		case <-a.laeuft.Done():
			return
		case <-takt.C:
			for _, p := range a.plaene {
				p.raeumeTage()
			}
		}
	}
}

type (
	benutzertuer func(http.ResponseWriter, *http.Request, benutzer)
	plantuer     func(http.ResponseWriter, *http.Request, benutzer, *plan)
)

func (a *app) routen() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/start", a.start)
	mux.HandleFunc("POST /api/anmelden", a.anmelden)
	mux.HandleFunc("POST /api/abmelden", a.abmelden)
	mux.HandleFunc("GET /api/ich", a.mitBenutzer(a.ich))
	mux.HandleFunc("GET /api/rollen", a.mitBenutzer(a.nurVergebende(a.rollenLesen)))
	mux.HandleFunc("POST /api/rollen", a.mitBenutzer(a.nurVergebende(a.rollenSetzen)))
	mux.HandleFunc("GET /api/plan/{plan}/verbindung", a.mitPlan(a.verbindung))
	mux.HandleFunc("GET /api/plan/{plan}/verlauf", a.mitPlan(a.verlaufLesen))
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) { _, _ = io.WriteString(w, "ok") })
	mux.HandleFunc("/", a.oberflaeche)
	return a.sicherheit(mux)
}

func (a *app) mitBenutzer(tuer benutzertuer) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		b, ok := a.angemeldet(r)
		if !ok {
			fehler(w, http.StatusUnauthorized, "Bitte zuerst anmelden.")
			return
		}
		tuer(w, r, b)
	}
}

func (a *app) nurVergebende(tuer benutzertuer) benutzertuer {
	return func(w http.ResponseWriter, r *http.Request, b benutzer) {
		if !b.darfRollenVergeben() {
			fehler(w, http.StatusForbidden, "Rollen vergibt die Schulleitung.")
			return
		}
		tuer(w, r, b)
	}
}

// mitPlan öffnet nur, was die Rolle hergibt. Ob es den Plan gibt, erfährt sonst niemand.
func (a *app) mitPlan(tuer plantuer) http.HandlerFunc {
	return a.mitBenutzer(func(w http.ResponseWriter, r *http.Request, b benutzer) {
		id := r.PathValue("plan")
		p := a.plaene[id]
		if p == nil || !b.darfOeffnen(id) {
			fehler(w, http.StatusForbidden, "Diesen Plan darfst du nicht öffnen.")
			return
		}
		tuer(w, r, b, p)
	})
}

// sicherheit setzt die Schutzköpfe und verlangt bei schreibenden Anfragen den Kopf X-Klassenplaner. Den
// kann eine fremde Seite nicht ohne Vorabfrage setzen; zusammen mit dem SameSite-Cookie bleiben
// Formulare anderer Seiten damit draußen.
func (a *app) sicherheit(weiter http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("Content-Security-Policy", "default-src 'self'; img-src 'self' data: blob:; font-src 'self' data:; "+
			"style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'")
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Referrer-Policy", "same-origin")
		h.Set("X-Frame-Options", "DENY")
		h.Set("Cache-Control", "no-store")
		ip := a.clientIP(r)
		switch {
		// Docker fragt aus dem Container heraus und steht in keiner Liste erlaubter Rechner. Mehr als „ok“
		// erfährt hier niemand.
		case r.URL.Path == "/healthz":
		case !a.konf.netzErlaubt(ip):
			// Mit der Adresse, damit jemand sagen kann, welcher Rechner in die Liste gehört.
			absage := "Von diesem Rechner aus (" + ip + ") ist der Klassenplaner nicht freigegeben."
			if strings.HasPrefix(r.URL.Path, "/api/") {
				fehler(w, http.StatusForbidden, absage)
			} else {
				http.Error(w, absage, http.StatusForbidden)
			}
			return
		// Das Passwort der Probe kennt jeder. Ohne diese Prüfung könnte eine fremde Webseite ihren
		// eigenen Namen auf diesen Rechner zeigen lassen und sich hier anmelden.
		case a.konf.Probe && !istDieserRechner(r.Host):
			fehler(w, http.StatusForbidden, "Der Probebetrieb antwortet nur unter localhost.")
			return
		case r.Method != http.MethodGet && r.Method != http.MethodHead && r.Header.Get("X-Klassenplaner") != "1":
			fehler(w, http.StatusForbidden, "Anfrage abgelehnt.")
			return
		}
		weiter.ServeHTTP(w, r)
	})
}

func istDieserRechner(host string) bool {
	if h, _, err := net.SplitHostPort(host); err == nil {
		host = h
	}
	return host == "localhost" || host == "127.0.0.1"
}

// ── Oberfläche ───────────────────────────────────────────────────────────────

const startseite = "gemeinsam.html"

func (a *app) oberflaeche(w http.ResponseWriter, r *http.Request) {
	name := strings.TrimPrefix(path.Clean(r.URL.Path), "/")
	if name == "" {
		name = startseite
	}
	if s, err := fs.Stat(a.statisch, name); err != nil || s.IsDir() {
		if name == startseite {
			http.Error(w, "Die Oberfläche fehlt. Bitte zuerst „npm run build:server“ ausführen.", http.StatusInternalServerError)
			return
		}
		http.NotFound(w, r)
		return
	}
	// Vite schreibt eine Prüfsumme in den Namen: Ändert sich der Inhalt, heißt die Datei anders.
	if strings.HasPrefix(name, "assets/") {
		w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
	}
	http.ServeFileFS(w, r, a.statisch, name)
}

// ── Antworten ────────────────────────────────────────────────────────────────

func schreibeJSON(w http.ResponseWriter, code int, inhalt any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(code)
	if err := json.NewEncoder(w).Encode(inhalt); err != nil {
		slog.Info("Antwort nicht zugestellt", "fehler", err)
	}
}

func fehler(w http.ResponseWriter, code int, meldung string) {
	schreibeJSON(w, code, map[string]string{"fehler": meldung})
}

func intern(w http.ResponseWriter, err error) {
	slog.Error("Anfrage gescheitert", "fehler", err)
	fehler(w, http.StatusInternalServerError, "Da ist etwas schiefgegangen. Bitte noch einmal versuchen.")
}

func leseJSON(w http.ResponseWriter, r *http.Request, ziel any) bool {
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 64<<10)).Decode(ziel); err != nil {
		fehler(w, http.StatusBadRequest, "Die Anfrage ist unvollständig.")
		return false
	}
	return true
}
