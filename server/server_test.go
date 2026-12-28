package main

import (
	"context"
	"encoding/json"
	"errors"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"github.com/coder/websocket"
	"github.com/coder/websocket/wsjson"
)

var testseite = fstest.MapFS{
	startseite:         {Data: []byte("<!doctype html><title>Klassenplaner</title>")},
	"assets/app-1a.js": {Data: []byte("1")},
}

func neueTestApp(t *testing.T, konf konfiguration) *app {
	t.Helper()
	konf.Daten = t.TempDir()
	laeuft, ende := context.WithCancel(context.Background())
	t.Cleanup(ende)
	a, err := neueApp(laeuft, konf, testseite)
	if err != nil {
		t.Fatal(err)
	}
	// Statt des Verzeichnisdienstes: Jedes Konto hat das Passwort „geheim“.
	a.pruefeZugang = func(_ context.Context, kennung, passwort string) (benutzer, error) {
		switch {
		case kennung == "ausfall":
			return benutzer{}, errVerzeichnisWeg
		case passwort != "geheim":
			return benutzer{}, errAbgelehnt
		}
		vor, nach, _ := strings.Cut(strings.ToLower(kennung), ".")
		return benutzer{Konto: strings.ToLower(kennung), Vorname: vor, Nachname: nach}, nil
	}
	return a
}

func frage(a *app, r *http.Request) *httptest.ResponseRecorder {
	w := httptest.NewRecorder()
	a.routen().ServeHTTP(w, r)
	return w
}

func melde(t *testing.T, a *app, kennung, passwort string) (*httptest.ResponseRecorder, *http.Cookie) {
	t.Helper()
	w := frage(a, anfrage("POST", "http://localhost/api/anmelden", strings.NewReader(`{"kennung":"`+kennung+`","passwort":"`+passwort+`"}`)))
	for _, c := range w.Result().Cookies() {
		if c.Name == cookieName {
			return w, c
		}
	}
	return w, nil
}

// alsPerson meldet jemanden an und gibt die Köpfe zurück, mit denen dessen Browser fragt.
func alsPerson(t *testing.T, a *app, konto string) http.Header {
	t.Helper()
	_, c := melde(t, a, konto, "geheim")
	return http.Header{"Cookie": {c.String()}}
}

func mitCookie(r *http.Request, c *http.Cookie) *http.Request {
	r.AddCookie(c)
	return r
}

func TestAnmeldung(t *testing.T) {
	a := neueTestApp(t, konfiguration{Admins: map[string]bool{"tilo.vogel": true}})
	if w := frage(a, anfrage("GET", "/api/ich", nil)); w.Code != http.StatusUnauthorized {
		t.Errorf("ohne Anmeldung: %d", w.Code)
	}
	w, c := melde(t, a, "Tilo.Vogel", "geheim")
	if w.Code != http.StatusOK || c == nil {
		t.Fatalf("%d %s", w.Code, w.Body)
	}
	if !c.HttpOnly || !c.Secure || c.SameSite != http.SameSiteStrictMode || c.MaxAge != 0 {
		t.Errorf("Cookie: %+v", c)
	}
	w = frage(a, mitCookie(anfrage("GET", "/api/ich", nil), c))
	for _, soll := range []string{`"vergibtRollen":true`, `{"id":"j5","einteilen":true}`, `{"id":"j7","einteilen":true}`} {
		if !strings.Contains(w.Body.String(), soll) {
			t.Errorf("%s fehlt in %s", soll, w.Body)
		}
	}
	frage(a, mitCookie(anfrage("POST", "/api/abmelden", nil), c))
	if w := frage(a, mitCookie(anfrage("GET", "/api/ich", nil), c)); w.Code != http.StatusUnauthorized {
		t.Errorf("nach dem Abmelden: %d", w.Code)
	}
}

// In der Probe ist nur das Schulkonto nachgestellt, angemeldet wird wie sonst.
func TestProbeZugang(t *testing.T) {
	for kennung, soll := range map[string]string{"K.Meier": "Klara Meier", "admin": "Admin", "m.neu": "M Neu"} {
		if b, err := probeZugang(context.Background(), kennung, probePasswort); err != nil || b.voll() != soll || b.Konto != strings.ToLower(kennung) {
			t.Errorf("%s: %+v %v", kennung, b, err)
		}
	}
	if _, err := probeZugang(context.Background(), probeAdmin, "falsch"); !errors.Is(err, errAbgelehnt) {
		t.Errorf("falsches Passwort: %v", err)
	}
	if k, err := ladeKonfiguration(true); err != nil || !k.Admins[probeAdmin] {
		t.Errorf("niemand könnte Leute eintragen: %v %v", k.Admins, err)
	}
}

func TestAnmeldungLaeuftAb(t *testing.T) {
	a := neueTestApp(t, konfiguration{})
	a.sitzungen.dauer = 30 * time.Millisecond
	_, c := melde(t, a, "klara.meier", "geheim")
	time.Sleep(60 * time.Millisecond)
	if w := frage(a, mitCookie(anfrage("GET", "/api/ich", nil), c)); w.Code != http.StatusUnauthorized {
		t.Errorf("%d", w.Code)
	}
}

func TestPasswoerterDurchprobieren(t *testing.T) {
	a := neueTestApp(t, konfiguration{})
	for range 5 {
		if w, _ := melde(t, a, "klara.meier", "falsch"); w.Code != http.StatusUnauthorized {
			t.Fatalf("%d", w.Code)
		}
	}
	// Gesperrt ist auch das richtige Passwort, sonst verriete die Sperre es.
	if w, _ := melde(t, a, "klara.meier", "geheim"); w.Code != http.StatusTooManyRequests || !strings.Contains(w.Body.String(), "in 15 Minuten erneut") {
		t.Errorf("%d %s", w.Code, w.Body)
	}
	for _, v := range a.kontoBremse.eintraege {
		v.gesperrtBis = time.Now().Add(30 * time.Second)
	}
	if w, _ := melde(t, a, "klara.meier", "geheim"); !strings.Contains(w.Body.String(), "in einer Minute erneut") {
		t.Errorf("%d %s", w.Code, w.Body)
	}
	if w, _ := melde(t, a, "arne.schulz", "geheim"); w.Code != http.StatusOK {
		t.Errorf("eine Sperre trifft andere: %d", w.Code)
	}
	// Fällt der Verzeichnisdienst aus, darf das niemanden sperren.
	for range 8 {
		if w, _ := melde(t, a, "ausfall", "geheim"); w.Code != http.StatusServiceUnavailable {
			t.Fatalf("%d", w.Code)
		}
	}
}

func TestOhneRolleKeinPlan(t *testing.T) {
	a := neueTestApp(t, konfiguration{Admins: map[string]bool{"tilo.vogel": true, "rosa.winter": true}})
	_, meier := melde(t, a, "klara.meier", "geheim")
	_, vogel := melde(t, a, "tilo.vogel", "geheim")
	hole := func(c *http.Cookie, pfad string) int {
		return frage(a, mitCookie(anfrage("GET", pfad, nil), c)).Code
	}
	if code := hole(meier, "/api/plan/j7/verlauf"); code != http.StatusForbidden {
		t.Errorf("Plan ohne Rolle: %d", code)
	}
	if code := hole(meier, "/api/rollen"); code != http.StatusForbidden {
		t.Errorf("Rollenliste ohne Rolle: %d", code)
	}
	// Wer sich angemeldet hat, steht zum Freischalten bereit.
	w := frage(a, mitCookie(anfrage("GET", "/api/rollen", nil), vogel))
	if !strings.Contains(w.Body.String(), `"personen":[{"konto":"klara.meier","name":"klara meier","rolle":""}`) {
		t.Errorf("%s", w.Body)
	}
	setze := func(c *http.Cookie, rumpf string) int {
		return frage(a, mitCookie(anfrage("POST", "/api/rollen", strings.NewReader(rumpf)), c)).Code
	}
	if code := setze(meier, `{"konto":"klara.meier","rolle":"leitung"}`); code != http.StatusForbidden {
		t.Errorf("sich selbst eine Rolle gegeben: %d", code)
	}
	if code := setze(vogel, `{"konto":"Klara.Meier","rolle":"klasse6"}`); code != http.StatusOK {
		t.Fatalf("%d", code)
	}
	if j7, j5 := hole(meier, "/api/plan/j7/verlauf"), hole(meier, "/api/plan/j5/verlauf"); j7 != 200 || j5 != 403 {
		t.Errorf("Klassenleitung der 6: J7 %d, J5 %d", j7, j5)
	}
	for _, falsch := range []string{`{"konto":"x","rolle":"admin"}`, `{"konto":"x","rolle":"chef"}`,
		`{"konto":" ","rolle":"klasse6"}`, `{"konto":"tilo.vogel","rolle":"klasse6"}`, `{"konto":"rosa.winter","rolle":"klasse6"}`} {
		if code := setze(vogel, falsch); code != http.StatusBadRequest {
			t.Errorf("%s: %d", falsch, code)
		}
	}
	// Den Namen kennt die Liste von der Anmeldung, auch wenn die Rolle erst danach kam.
	w = frage(a, mitCookie(anfrage("GET", "/api/rollen", nil), vogel))
	if !strings.Contains(w.Body.String(), `{"konto":"klara.meier","name":"klara meier","rolle":"klasse6"}`) {
		t.Errorf("%s", w.Body)
	}
	// Die Schulleitung nimmt sich nicht aus Versehen selbst die Rechte.
	setze(vogel, `{"konto":"jule.brandt","rolle":"leitung"}`)
	_, brandt := melde(t, a, "jule.brandt", "geheim")
	if code := setze(brandt, `{"konto":"jule.brandt","rolle":""}`); code != http.StatusBadRequest || !(benutzer{Rolle: a.rollen.von("jule.brandt")}).darfRollenVergeben() {
		t.Errorf("eigene Rolle geändert: %d", code)
	}
	// Die Rolle übersteht einen Neustart.
	neu, err := ladeRollen(a.konf.Daten, nil)
	if err != nil || neu.von("klara.meier") != rolleKlasse6 {
		t.Errorf("%v %v", neu.von("klara.meier"), err)
	}
	// Jede Person hat genau eine Rolle: Die neue ersetzt die alte.
	setze(vogel, `{"konto":"klara.meier","rolle":"unterstufe"}`)
	if r := a.rollen.von("klara.meier"); r != rolleUnterstufe {
		t.Errorf("%v", r)
	}
	// Wer entfernt ist, steht nirgends mehr, weder in der App noch auf der Platte. Beim zweiten Mal
	// hat sie sich danach wieder angemeldet und wartet.
	for range 2 {
		setze(vogel, `{"konto":"klara.meier","rolle":""}`)
		w = frage(a, mitCookie(anfrage("GET", "/api/rollen", nil), vogel))
		if strings.Contains(w.Body.String(), "klara.meier") {
			t.Errorf("%s", w.Body)
		}
		if roh, err := os.ReadFile(filepath.Join(a.konf.Daten, "rollen.json")); err != nil || strings.Contains(string(roh), "meier") {
			t.Errorf("%s %v", roh, err)
		}
		melde(t, a, "klara.meier", "geheim")
	}
}

func TestRechteDerRollen(t *testing.T) {
	for rolle, soll := range map[string]string{
		rolleKlasse6: "j5:0 j7:2", rolleUnterstufe: "j5:2 j7:0", rolleLeitung: "j5:2 j7:2",
		rolleSekretariat: "j5:1 j7:1", rolleAdmin: "j5:2 j7:2", "": "j5:0 j7:0",
	} {
		b := benutzer{Rolle: rolle}
		ist := ""
		for _, id := range planIDs {
			ist += " " + id + ":" + string('0'+rune(b.recht(id)))
		}
		if strings.TrimSpace(ist) != soll {
			t.Errorf("%s: %s, erwartet %s", rolle, ist, soll)
		}
	}
}

func TestFremdeSeitenBleibenDraussen(t *testing.T) {
	a := neueTestApp(t, konfiguration{Probe: true, Lokal: true})
	post := httptest.NewRequest("POST", "http://localhost/api/abmelden", nil)
	if w := frage(a, post); w.Code != http.StatusForbidden {
		t.Errorf("schreiben ohne Kopf: %d", w.Code)
	}
	// Eine Webseite lässt ihren eigenen Namen auf diesen Rechner zeigen.
	_, meier := melde(t, a, "k.meier", "geheim")
	if w := frage(a, mitCookie(httptest.NewRequest("GET", "http://boese.example/api/plan/j7/verlauf", nil), meier)); w.Code != http.StatusForbidden {
		t.Errorf("Probebetrieb unter fremdem Namen: %d", w.Code)
	}
	if w := frage(a, mitCookie(httptest.NewRequest("GET", "http://localhost:8095/api/plan/j7/verlauf", nil), meier)); w.Code != http.StatusOK {
		t.Errorf("Probebetrieb unter localhost: %d", w.Code)
	}
	if csp := frage(a, httptest.NewRequest("GET", "http://localhost/", nil)).Header().Get("Content-Security-Policy"); !strings.Contains(csp, "frame-ancestors 'none'") {
		t.Errorf("eine andere Seite könnte diese einrahmen: %s", csp)
	}
}

func TestNurErlaubteRechner(t *testing.T) {
	t.Setenv("ERLAUBTE_NETZE", "10.1.2.0/24, 192.168.7.9")
	t.Setenv("APP_ENV", "local")
	konf, err := ladeKonfiguration(true)
	if err != nil {
		t.Fatal(err)
	}
	for ip, soll := range map[string]bool{"10.1.2.77": true, "10.1.3.1": false, "192.168.7.9": true, "192.168.7.8": false,
		"::ffff:10.1.2.77": true, "unsinn": false} {
		if konf.netzErlaubt(ip) != soll {
			t.Errorf("%s: %t", ip, !soll)
		}
	}
	a := neueTestApp(t, konfiguration{Netze: konf.Netze})
	r := anfrage("GET", "/", nil)
	r.RemoteAddr, r.Header["X-Real-Ip"] = "172.16.0.1:9", []string{"10.1.2.77"}
	// Die Absage nennt die Adresse, die in der Liste fehlt: auf der Seite als Text, sonst als JSON.
	if w := frage(a, r); w.Code != http.StatusForbidden || !strings.HasPrefix(w.Body.String(), "Von diesem Rechner aus (172.16.0.1)") {
		t.Errorf("der gefälschte Kopf half: %d %s", w.Code, w.Body)
	}
	api := anfrage("GET", "/api/start", nil)
	api.RemoteAddr = "172.16.0.1:9"
	if w := frage(a, api); w.Code != http.StatusForbidden || !strings.HasPrefix(w.Body.String(), `{"fehler":"Von diesem Rechner aus (172.16.0.1)`) {
		t.Errorf("Absage an das Programm: %d %s", w.Code, w.Body)
	}
	a.konf.ProxyVertrauen = true
	if w := frage(a, r); w.Code != http.StatusOK {
		t.Errorf("hinter dem Proxy: %d", w.Code)
	}
	// Der Gesundheitscheck von Docker kommt aus dem Container, nicht von einem Schulrechner. Mit einem
	// 403 hier gälte ein Server als krank, sobald jemand ERLAUBTE_NETZE setzt.
	krank := false
	dienst := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if krank {
			w.WriteHeader(http.StatusServiceUnavailable)
			return
		}
		a.routen().ServeHTTP(w, r)
	}))
	defer dienst.Close()
	host, port, _ := net.SplitHostPort(dienst.Listener.Addr().String())
	t.Setenv("HOST", host)
	t.Setenv("PORT", port)
	if err := gesund(); err != nil {
		t.Errorf("Gesundheitscheck: %v", err)
	}
	krank = true
	if gesund() == nil {
		t.Error("ein Server, der nur Fehler liefert, gilt als gesund")
	}
	dienst.Close()
	if gesund() == nil {
		t.Error("ein Server, der nicht läuft, gilt als gesund")
	}
}

func TestOberflaeche(t *testing.T) {
	a := neueTestApp(t, konfiguration{})
	w := frage(a, anfrage("GET", "/", nil))
	if !strings.Contains(w.Body.String(), "Klassenplaner") || w.Header().Get("Cache-Control") != "no-store" ||
		!strings.Contains(w.Header().Get("Content-Security-Policy"), "default-src 'self'") {
		t.Errorf("%d %v", w.Code, w.Header())
	}
	if w := frage(a, anfrage("GET", "/assets/app-1a.js", nil)); w.Code != 200 || !strings.Contains(w.Header().Get("Cache-Control"), "immutable") {
		t.Errorf("%d %v", w.Code, w.Header())
	}
	for _, weg := range []string{"/assets", "/gibtsnicht", "/api/gibtsnicht"} {
		if w := frage(a, anfrage("GET", weg, nil)); w.Code != http.StatusNotFound {
			t.Errorf("%s: %d", weg, w.Code)
		}
	}
}

func TestEinstellungen(t *testing.T) {
	leere := func() {
		for _, name := range []string{"HOST", "PORT", "DATEN", "ADMINS", "ERLAUBTE_NETZE", "APP_ENV", "LDAP_URL", "LDAP_BIND_DN", "LDAP_BIND_PASSWORT",
			"LDAP_BASIS_DN", "LDAP_FILTER", "LDAP_CA_DATEI", "TAGESSTAENDE"} {
			t.Setenv(name, "")
		}
	}
	leere()
	if _, err := ladeKonfiguration(false); err == nil {
		t.Error("ohne Verzeichnisdienst gestartet")
	}
	if k, err := ladeKonfiguration(true); err != nil || k.Adresse != "127.0.0.1:8095" || k.Daten != "probedaten" {
		t.Errorf("Probebetrieb: %q %v", k.Adresse, err)
	}
	t.Setenv("HOST", "0.0.0.0")
	if k, err := ladeKonfiguration(true); err != nil || k.Adresse != "0.0.0.0:8095" {
		t.Errorf("Probebetrieb im Container: %q %v", k.Adresse, err)
	}
	t.Setenv("ERLAUBTE_NETZE", "10.1.2.0/24,keller")
	if _, err := ladeKonfiguration(true); err == nil {
		t.Error("eine Netzliste mit Tippfehler ließe jemanden stillschweigend draußen")
	}
	leere()
	if k, err := ladeKonfiguration(true); err != nil || k.Tagesstaende != 0 {
		t.Errorf("ab Werk hebt der Server keinen Tagesstand auf: %d %v", k.Tagesstaende, err)
	}
	for angabe, erlaubt := range map[string]bool{"14": true, "0": true, "zwei Wochen": false, "-1": false, "3650": false} {
		t.Setenv("TAGESSTAENDE", angabe)
		if _, err := ladeKonfiguration(true); (err == nil) != erlaubt {
			t.Errorf("TAGESSTAENDE=%s: %v", angabe, err)
		}
	}
	leere()
	t.Setenv("LDAP_URL", "ldaps://verzeichnis.example")
	if _, err := ladeKonfiguration(true); err == nil {
		t.Error("Probebetrieb neben echten Konten")
	}
	if _, err := ladeKonfiguration(false); err == nil {
		t.Error("halb eingerichteter Verzeichnisdienst")
	}
	t.Setenv("LDAP_BIND_DN", "cn=dienst")
	t.Setenv("LDAP_BIND_PASSWORT", "geheim")
	t.Setenv("LDAP_BASIS_DN", "dc=example")
	t.Setenv("LDAP_FILTER", "(sAMAccountName=%s)")
	t.Setenv("ADMINS", "Tilo.Vogel")
	if _, err := ladeKonfiguration(false); err == nil || !strings.Contains(err.Error(), "ERLAUBTE_NETZE") {
		t.Errorf("ohne Liste der erlaubten Rechner stünde der Server allen offen: %v", err)
	}
	t.Setenv("ERLAUBTE_NETZE", "0.0.0.0/0, ::/0")
	if k, err := ladeKonfiguration(false); err != nil || !k.netzErlaubt("10.1.2.3") || !k.netzErlaubt("2001:db8::7") {
		t.Errorf("ausdrücklich alle: %+v %v", k.Netze, err)
	}
	if k, err := ladeKonfiguration(false); err != nil || !k.Admins["tilo.vogel"] || k.Adresse != ":8095" {
		t.Errorf("%+v %v", k, err)
	}
	t.Setenv("HOST", "127.0.0.1")
	if k, err := ladeKonfiguration(false); err != nil || k.Adresse != "127.0.0.1:8095" {
		t.Errorf("nur für den Proxy: %q %v", k.Adresse, err)
	}
}

// ── Echte Leitungen ──────────────────────────────────────────────────────────

type draht struct {
	*websocket.Conn
	t *testing.T
}

func waehle(t *testing.T, srv *httptest.Server, pfad string, kopf http.Header) (*draht, *http.Response, error) {
	t.Helper()
	ctx, fertig := context.WithTimeout(context.Background(), 5*time.Second)
	defer fertig()
	c, antwort, err := websocket.Dial(ctx, srv.URL+pfad, &websocket.DialOptions{HTTPHeader: kopf})
	if err != nil {
		return nil, antwort, err
	}
	c.SetReadLimit(maxNachricht)
	t.Cleanup(func() { _ = c.CloseNow() })
	return &draht{c, t}, antwort, nil
}

func (d *draht) warteAuf(typ string) map[string]any {
	d.t.Helper()
	ctx, fertig := context.WithTimeout(context.Background(), 5*time.Second)
	defer fertig()
	for {
		var n map[string]any
		if err := wsjson.Read(ctx, d.Conn, &n); err != nil {
			d.t.Fatalf("warte auf „%s“: %v", typ, err)
		}
		if n["typ"] == typ {
			return n
		}
	}
}

func (d *draht) schicke(n any) {
	d.t.Helper()
	ctx, fertig := context.WithTimeout(context.Background(), 5*time.Second)
	defer fertig()
	if err := wsjson.Write(ctx, d.Conn, n); err != nil {
		d.t.Fatal(err)
	}
}

// grundDesEndes liest, bis die Leitung schließt.
func (d *draht) grundDesEndes() string {
	d.t.Helper()
	ctx, fertig := context.WithTimeout(context.Background(), 5*time.Second)
	defer fertig()
	for {
		if _, _, err := d.Read(ctx); err != nil {
			var zu websocket.CloseError
			if !errors.As(err, &zu) {
				d.t.Fatalf("ohne Grund zu: %v", err)
			}
			return zu.Reason
		}
	}
}

func TestZweiFensterArbeitenZusammen(t *testing.T) {
	a := neueTestApp(t, konfiguration{Probe: true, Lokal: true})
	srv := httptest.NewServer(a.routen())
	defer srv.Close()
	oeffne := func(konto string) *draht {
		d, _, err := waehle(t, srv, "/api/plan/j7/verbindung?fenster="+neueKennung(), alsPerson(t, a, konto))
		if err != nil {
			t.Fatal(err)
		}
		return d
	}
	meier, schulz := oeffne("k.meier"), oeffne("a.schulz")
	meier.warteAuf("stand")
	schulz.warteAuf("stand")

	bestand := neueKennung()
	meier.schicke(eingang{Typ: "ersetzen", Kennung: neueKennung(), Art: "neue-liste", Bestand: bestand, NurLeer: true, Dokument: klein()})
	if n := schulz.warteAuf("ersetzt"); n["bestand"] != bestand {
		t.Fatalf("%v", n)
	}
	schulz.schicke(eingang{Typ: "marke", Art: markeZieht, Kind: "1"})
	meier.warteAuf("marken")
	schulz.schicke(eingang{Typ: "aenderung", Kennung: neueKennung(), Bestand: bestand, Teile: []teil{feld("1", feldKlasse, "R1", "R2")}})
	n := meier.warteAuf("aenderung")
	var teile []teil
	roh, _ := json.Marshal(n["teile"])
	if err := json.Unmarshal(roh, &teile); err != nil || len(teile) != 1 || teile[0].Neu != "R2" {
		t.Errorf("%s %v", roh, err)
	}
	// Schließt ein Fenster, verschwindet die Person bei den anderen.
	_ = schulz.CloseNow()
	for {
		if n := meier.warteAuf("anwesend"); len(n["personen"].([]any)) == 1 {
			break
		}
	}
}

func TestLeitungBrauchtPlanrechtUndEigeneSeite(t *testing.T) {
	a := neueTestApp(t, konfiguration{Probe: true, Lokal: true})
	srv := httptest.NewServer(a.routen())
	defer srv.Close()
	boese := alsPerson(t, a, "k.meier")
	boese.Set("Origin", "https://boese.example")
	for was, x := range map[string]struct {
		pfad string
		kopf http.Header
		code int
	}{
		"fremder Jahrgang":        {"/api/plan/j7/verbindung?fenster=" + neueKennung(), alsPerson(t, a, "j.brandt"), 403},
		"niemand":                 {"/api/plan/j7/verbindung?fenster=" + neueKennung(), nil, 401},
		"fremde Webseite":         {"/api/plan/j7/verbindung?fenster=" + neueKennung(), boese, 403},
		"ohne Fensterkennung":     {"/api/plan/j7/verbindung", alsPerson(t, a, "k.meier"), 400},
		"Plan, den es nicht gibt": {"/api/plan/j9/verbindung?fenster=" + neueKennung(), alsPerson(t, a, "t.vogel"), 403},
	} {
		_, antwort, err := waehle(t, srv, x.pfad, x.kopf)
		if err == nil || antwort == nil || antwort.StatusCode != x.code {
			t.Errorf("%s: %v %v", was, antwort, err)
		}
	}
}

func TestNeueRolleGiltInOffenenFenstern(t *testing.T) {
	a := neueTestApp(t, konfiguration{Probe: true, Lokal: true})
	srv := httptest.NewServer(a.routen())
	defer srv.Close()
	d, _, err := waehle(t, srv, "/api/plan/j7/verbindung?fenster="+neueKennung(), alsPerson(t, a, "k.meier"))
	if err != nil {
		t.Fatal(err)
	}
	d.warteAuf("stand")
	_, vogel := melde(t, a, "t.vogel", "geheim")
	gib := func(rolle string) {
		rumpf := strings.NewReader(`{"konto":"k.meier","rolle":"` + rolle + `"}`)
		if w := frage(a, mitCookie(anfrage("POST", "http://localhost/api/rollen", rumpf), vogel)); w.Code != http.StatusOK {
			t.Fatalf("%d %s", w.Code, w.Body)
		}
	}
	gib(rolleSekretariat)
	if n := d.warteAuf("rechte"); n["einteilen"] != false {
		t.Errorf("%v", n)
	}
	gib("")
	if grund := d.grundDesEndes(); !strings.Contains(grund, "keine Rolle mehr") {
		t.Errorf("%q", grund)
	}
}

func TestAbmeldenSchliesstAlleFenster(t *testing.T) {
	a := neueTestApp(t, konfiguration{Lokal: true})
	if err := a.rollen.setze("klara.meier", rolleKlasse6); err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(a.routen())
	defer srv.Close()
	_, c := melde(t, a, "klara.meier", "geheim")
	oeffne := func() *draht {
		d, _, err := waehle(t, srv, "/api/plan/j7/verbindung?fenster="+neueKennung(), http.Header{"Cookie": {c.String()}})
		if err != nil {
			t.Fatal(err)
		}
		d.warteAuf("stand")
		return d
	}
	eins, zwei := oeffne(), oeffne()
	frage(a, mitCookie(anfrage("POST", "/api/abmelden", nil), c))
	for _, d := range []*draht{eins, zwei} {
		if grund := d.grundDesEndes(); grund != "Du hast dich abgemeldet." {
			t.Errorf("%q", grund)
		}
	}
	// Rolle entzogen: auch das mit einem Satz statt einer toten Leitung.
	_, c = melde(t, a, "klara.meier", "geheim")
	drei := oeffne()
	a.plaene["j7"].aendereRechte("klara.meier", false, false)
	if grund := drei.grundDesEndes(); grund != "Du hast für diesen Plan keine Rolle mehr." {
		t.Errorf("%q", grund)
	}
}
