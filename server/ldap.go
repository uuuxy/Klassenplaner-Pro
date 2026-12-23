package main

import (
	"cmp"
	"context"
	"crypto/tls"
	"crypto/x509"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/go-ldap/ldap/v3"
)

// Anmeldung am Verzeichnisdienst der Schule (LDAP, Active Directory). Von dort kommt auch der Name der
// Person: Er steht bei den anderen am Kind, das sie gerade verschiebt.

// ldapPlatzhalter steht in LDAP_FILTER für das, was jemand als Anmeldename eintippt.
const ldapPlatzhalter = "%s"

const (
	// ldapFrist ist die eine Frist für Verbinden, Dienstkonto, Suche und Anmeldung.
	ldapFrist = 15 * time.Second
	// ldapBefehlsfrist gilt je Anfrage; go-ldap wartet sonst ohne Ende auf eine Antwort.
	ldapBefehlsfrist = 5 * time.Second
)

var (
	// errAbgelehnt heißt: Der Verzeichnisdienst hat geantwortet und die Zugangsdaten abgelehnt. Nur
	// das zählt als Fehlversuch.
	errAbgelehnt = errors.New("zugangsdaten abgelehnt")
	// errVerzeichnisWeg trennt den Ausfall vom falschen Passwort. Sonst sperrte ein Ausfall nach ein
	// paar Versuchen das ganze Kollegium aus.
	errVerzeichnisWeg = errors.New("verzeichnisdienst nicht erreichbar")
)

type ldapKonfig struct {
	url, caDatei, bindDN, bindPasswort, basisDN, filter string
}

// leseLDAPKonfig liest die Einstellungen aus der Umgebung. Das Passwort des Dienstkontos bleibt, wie
// es ist: Leerzeichen können dazugehören.
func leseLDAPKonfig() ldapKonfig {
	lies := func(name string) string { return strings.TrimSpace(os.Getenv(name)) }
	return ldapKonfig{
		url: lies("LDAP_URL"), caDatei: lies("LDAP_CA_DATEI"), bindDN: lies("LDAP_BIND_DN"),
		bindPasswort: os.Getenv("LDAP_BIND_PASSWORT"), basisDN: lies("LDAP_BASIS_DN"), filter: lies("LDAP_FILTER"),
	}
}

func (k ldapKonfig) istEingerichtet() bool { return k.url != "" }

// pruefe prüft die Einstellungen, ohne den Verzeichnisdienst zu fragen: Ein unvollständiger Zugang
// soll beim Start auffallen, nicht bei der ersten Anmeldung.
func (k ldapKonfig) pruefe() error {
	u, err := url.Parse(k.url)
	if err != nil || u.Hostname() == "" {
		return fmt.Errorf("LDAP_URL %q ist keine Adresse eines Verzeichnisdienstes (ldaps://host:636 oder ldap://host:389)", k.url)
	}
	if u.Scheme != "ldaps" && u.Scheme != "ldap" {
		return fmt.Errorf("LDAP_URL beginnt mit ldaps:// oder ldap://, nicht mit %q", u.Scheme+"://")
	}
	for _, pflicht := range []struct{ name, wert string }{
		{"LDAP_BIND_DN", k.bindDN}, {"LDAP_BIND_PASSWORT", k.bindPasswort},
		{"LDAP_BASIS_DN", k.basisDN}, {"LDAP_FILTER", k.filter},
	} {
		if pflicht.wert == "" {
			return fmt.Errorf("%s ist nicht gesetzt: LDAP_URL verlangt Dienstkonto, Suchbasis und Filter", pflicht.name)
		}
	}
	if len(k.suchbasen()) == 0 {
		return fmt.Errorf("LDAP_BASIS_DN %q nennt keinen Suchordner", k.basisDN)
	}
	if !strings.Contains(k.filter, ldapPlatzhalter) {
		return errors.New("LDAP_FILTER enthält kein %s für den Anmeldenamen, etwa (sAMAccountName=%s)")
	}
	if _, err := ldap.CompileFilter(k.baueFilter("kennung")); err != nil {
		return fmt.Errorf("LDAP_FILTER ist kein gültiger Filter: %w", err)
	}
	_, err = k.tlsKonfig(u.Hostname())
	return err
}

// baueFilter setzt den Anmeldenamen ein. Maskiert, sonst änderte eine Eingabe wie „*)(uid=*“ den
// Filter selbst und träfe einen fremden Eintrag (RFC 4515, 3).
func (k ldapKonfig) baueFilter(kennung string) string {
	return strings.ReplaceAll(k.filter, ldapPlatzhalter, ldap.EscapeFilter(kennung))
}

// tlsKonfig ergänzt mit LDAP_CA_DATEI die Zertifikate des Systems um die Zertifizierungsstelle der
// Schule; ein Active Directory weist sich oft mit einem Zertifikat aus, das nur sie bestätigt. Eine
// Prüfung abzuschalten gibt es nicht.
func (k ldapKonfig) tlsKonfig(host string) (*tls.Config, error) {
	konfig := &tls.Config{ServerName: host, MinVersion: tls.VersionTLS12}
	if k.caDatei == "" {
		return konfig, nil
	}
	pem, err := os.ReadFile(filepath.Clean(k.caDatei))
	if err != nil {
		return nil, fmt.Errorf("LDAP_CA_DATEI lässt sich nicht lesen: %w", err)
	}
	zertifikate, err := x509.SystemCertPool()
	if err != nil {
		zertifikate = x509.NewCertPool()
	}
	if !zertifikate.AppendCertsFromPEM(pem) {
		return nil, fmt.Errorf("LDAP_CA_DATEI %q enthält kein Zertifikat im PEM-Format", k.caDatei)
	}
	konfig.RootCAs = zertifikate
	return konfig, nil
}

// frage prüft das Passwort des Eintrags, den der Anmeldename trifft: Das Dienstkonto sucht ihn mit
// LDAP_FILTER, dann meldet sich der Eintrag selbst mit dem Passwort an.
//
// Nur die Antwort „Zugangsdaten falsch“ (Code 49) heißt falsches Passwort, dazu ein Name ohne Eintrag.
// Alles andere ist ein Ausfall und zählt keinen Fehlversuch.
func (k ldapKonfig) frage(ctx context.Context, kennung, passwort string) (benutzer, error) {
	// Ein leeres Passwort wäre eine anonyme Anmeldung, und die gelingt am Verzeichnisdienst (RFC 4513,
	// 5.1.2).
	if passwort == "" {
		return benutzer{}, errAbgelehnt
	}
	ctx, fertig := context.WithTimeout(ctx, ldapFrist)
	defer fertig()

	verbindung, err := k.verbinde(ctx)
	if err != nil {
		slog.Warn("LDAP: keine Verbindung zum Verzeichnisdienst", "fehler", err)
		return benutzer{}, errVerzeichnisWeg
	}
	defer verbindung.Close() //nolint:errcheck // die Antwort ist da, mehr kommt nicht
	// Endet die Frist, bricht das Schließen die wartende Anfrage ab.
	stopp := context.AfterFunc(ctx, func() { _ = verbindung.Close() })
	defer stopp()

	if err := verbindung.Bind(k.bindDN, k.bindPasswort); err != nil {
		slog.Error("LDAP: Dienstkonto abgelehnt", "fehler", err)
		return benutzer{}, errVerzeichnisWeg
	}
	eintrag, err := k.finde(verbindung, kennung)
	if err != nil {
		return benutzer{}, err
	}
	if err := verbindung.Bind(eintrag.DN, passwort); err != nil {
		if ldap.IsErrorWithCode(err, ldap.LDAPResultInvalidCredentials) {
			return benutzer{}, errAbgelehnt
		}
		slog.Warn("LDAP: Anmeldung ohne Entscheidung", "fehler", err)
		return benutzer{}, errVerzeichnisWeg
	}
	return ausEintrag(eintrag, kennung), nil
}

// ausEintrag: Das Konto heißt, wie der Verzeichnisdienst es nennt, nicht wie es jemand eintippt. Sonst
// hätte dieselbe Person mit Name und mit Mailadresse zwei Konten und nur eines davon eine Rolle.
func ausEintrag(e *ldap.Entry, kennung string) benutzer {
	konto := cmp.Or(e.GetEqualFoldAttributeValue("sAMAccountName"), e.GetEqualFoldAttributeValue("uid"), kennung)
	b := benutzer{
		Konto: strings.ToLower(konto), Vorname: e.GetEqualFoldAttributeValue("givenName"), Nachname: e.GetEqualFoldAttributeValue("sn"),
	}
	if b.Vorname == "" || b.Nachname == "" {
		b.Vorname, b.Nachname = teileNamen(cmp.Or(e.GetEqualFoldAttributeValue("displayName"), e.GetEqualFoldAttributeValue("cn"), konto))
	}
	return b
}

// teileNamen versteht „Klara Meier“ und „Meier, Klara“.
func teileNamen(voll string) (vor, nach string) {
	voll = strings.TrimSpace(voll)
	if nach, vor, ok := strings.Cut(voll, ","); ok {
		return strings.TrimSpace(vor), strings.TrimSpace(nach)
	}
	if i := strings.LastIndex(voll, " "); i > 0 {
		return strings.TrimSpace(voll[:i]), voll[i+1:]
	}
	return "", voll
}

// verbinde öffnet die Verbindung über TLS. Bei ldap:// ist StartTLS Pflicht; ohne TLS ginge das
// Passwort offen durchs Schulnetz.
func (k ldapKonfig) verbinde(ctx context.Context) (*ldap.Conn, error) {
	u, err := url.Parse(k.url)
	if err != nil {
		return nil, err
	}
	tlsKonfig, err := k.tlsKonfig(u.Hostname())
	if err != nil {
		return nil, err
	}
	waehler := &net.Dialer{Timeout: ldapBefehlsfrist}
	if frist, ok := ctx.Deadline(); ok {
		waehler.Deadline = frist
	}
	verbindung, err := ldap.DialURL(k.url, ldap.DialWithDialer(waehler), ldap.DialWithTLSConfig(tlsKonfig))
	if err != nil {
		return nil, err
	}
	verbindung.SetTimeout(ldapBefehlsfrist)
	if u.Scheme == "ldap" {
		if err := verbindung.StartTLS(tlsKonfig); err != nil {
			return nil, errors.Join(fmt.Errorf("starttls: %w", err), verbindung.Close())
		}
	}
	return verbindung, nil
}

// suchbasen zerlegt LDAP_BASIS_DN an jedem Semikolon in die Ordner, in denen gesucht wird. Ein mit \
// maskiertes Semikolon gehört zum DN (RFC 4514, 2.4).
func (k ldapKonfig) suchbasen() []string {
	var basen []string
	var teil strings.Builder
	nimm := func() {
		if basis := strings.TrimSpace(teil.String()); basis != "" {
			basen = append(basen, basis)
		}
		teil.Reset()
	}
	maskiert := false
	for _, z := range k.basisDN {
		switch {
		case maskiert:
			maskiert = false
		case z == '\\':
			maskiert = true
		case z == ';':
			nimm()
			continue
		}
		teil.WriteRune(z)
	}
	nimm()
	return basen
}

// finde sucht den Eintrag in jedem Suchordner. Liegen die Ordner ineinander, zählt ein Eintrag, den
// zwei finden, einmal. Trifft der Name mehr als einen Eintrag, ist das ein Fehler der Einrichtung:
// Welcher gemeint ist, lässt sich nicht entscheiden, und angemeldet wird keiner.
func (k ldapKonfig) finde(verbindung *ldap.Conn, kennung string) (*ldap.Entry, error) {
	gefunden := map[string]*ldap.Entry{}
	for _, basis := range k.suchbasen() {
		eintraege, err := sucheIn(verbindung, basis, k.baueFilter(kennung))
		if err != nil && !errors.Is(err, errMehrereEintraege) {
			return nil, err
		}
		for _, e := range eintraege {
			gefunden[strings.ToLower(e.DN)] = e
		}
		if err != nil || len(gefunden) > 1 {
			slog.Error("LDAP: Ein Anmeldename trifft mehrere Einträge, LDAP_FILTER prüfen")
			return nil, errAbgelehnt
		}
	}
	for _, e := range gefunden {
		return e, nil
	}
	return nil, errAbgelehnt
}

var errMehrereEintraege = errors.New("ldap: mehr als ein eintrag im suchordner")

// sucheIn sucht in einem Ordner. Gibt es ihn nicht (Code 32), steht das im Log, und gesucht wird in den
// übrigen weiter: Ein vertippter Ordner soll nicht alle anderen aussperren.
func sucheIn(verbindung *ldap.Conn, basis, filter string) ([]*ldap.Entry, error) {
	ergebnis, err := verbindung.Search(ldap.NewSearchRequest(basis, ldap.ScopeWholeSubtree, ldap.NeverDerefAliases,
		2, int(ldapBefehlsfrist/time.Second), false, filter,
		[]string{"sAMAccountName", "uid", "givenName", "sn", "displayName", "cn"}, nil))
	switch {
	case ldap.IsErrorWithCode(err, ldap.LDAPResultSizeLimitExceeded):
		return nil, errMehrereEintraege
	case ldap.IsErrorWithCode(err, ldap.LDAPResultNoSuchObject):
		slog.Error("LDAP: Einen Suchordner aus LDAP_BASIS_DN gibt es nicht", "fehler", err)
		return nil, nil
	case err != nil:
		slog.Warn("LDAP: Suche gescheitert", "fehler", err)
		return nil, errVerzeichnisWeg
	}
	return ergebnis.Entries, nil
}
