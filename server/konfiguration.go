package main

import (
	"errors"
	"fmt"
	"net"
	"net/netip"
	"os"
	"strconv"
	"strings"
)

// konfiguration hält alles, was der Betrieb über Umgebungsvariablen einstellt.
type konfiguration struct {
	// Adresse, auf der der Server hört. Hinter einem Proxy auf demselben Rechner gehört HOST=127.0.0.1
	// dazu, sonst käme man an ihm vorbei und könnte X-Real-IP selbst setzen.
	Adresse string
	// Daten ist der Ordner mit Plänen und Rollen.
	Daten string
	// Probe: nachgestellte Schulkonten, siehe probe.go.
	Probe bool
	// Lokal: ohne HTTPS. Nur für die Entwicklung.
	Lokal          bool
	Schulname      string
	Admins         map[string]bool
	ProxyVertrauen bool
	// Tagesstaende: So viele Tage bleibt der Plan liegen, wie er vor der ersten Änderung eines Tages aussah. Ab Werk
	// keinen: Das Datenschutzblatt der Schule sagt sonst zu wenig.
	Tagesstaende int
	// Netze, aus denen der Server Anfragen annimmt. Leer, also aus allen, sind sie nur im Probebetrieb.
	Netze []netip.Prefix
	LDAP  ldapKonfig
}

func ladeKonfiguration(probe bool) (konfiguration, error) {
	port, ordner := wert("PORT", "8095"), "daten"
	if probe {
		// Erfundenes und Echtes sollen nie im selben Ordner landen.
		ordner = "probedaten"
	}
	k := konfiguration{
		Adresse: net.JoinHostPort(wert("HOST", ""), port), Daten: wert("DATEN", ordner), Probe: probe, Lokal: probe || os.Getenv("APP_ENV") == "local",
		Schulname: wert("SCHULNAME", ""), Admins: map[string]bool{}, ProxyVertrauen: os.Getenv("PROXY_VERTRAUEN") == "1",
		LDAP: leseLDAPKonfig(),
	}
	tage, err := strconv.Atoi(wert("TAGESSTAENDE", "0"))
	if err != nil || tage < 0 || tage > 366 {
		return k, fmt.Errorf("TAGESSTAENDE: %q ist keine Zahl von Tagen zwischen 0 und 366", os.Getenv("TAGESSTAENDE"))
	}
	k.Tagesstaende = tage
	for _, konto := range liste(os.Getenv("ADMINS")) {
		k.Admins[strings.ToLower(konto)] = true
	}
	for _, angabe := range liste(os.Getenv("ERLAUBTE_NETZE")) {
		netz, err := netip.ParsePrefix(angabe)
		if err != nil {
			// Ein einzelner Rechner steht ohne Netzmaske da.
			adresse, fehler := netip.ParseAddr(angabe)
			if fehler != nil {
				return k, fmt.Errorf("ERLAUBTE_NETZE: %q ist weder Netz (10.1.2.0/24) noch Adresse (10.1.2.3)", angabe)
			}
			netz = netip.PrefixFrom(adresse, adresse.BitLen())
		}
		k.Netze = append(k.Netze, netz)
	}
	switch {
	case probe && k.LDAP.istEingerichtet():
		return k, errors.New("-probe nimmt jeden Anmeldenamen an und läuft nicht zusammen mit LDAP_URL")
	case probe:
		// Nur dieser Rechner: Das Passwort kennt jeder. Im Container gehört HOST=0.0.0.0
		// dazu, sonst käme auch Docker nicht heran; dort hält docker-compose.local.yml andere draußen.
		k.Adresse = net.JoinHostPort(wert("HOST", "127.0.0.1"), port)
		k.Admins[probeAdmin] = true
		return k, nil
	case !k.LDAP.istEingerichtet():
		return k, errors.New("LDAP_URL fehlt, ohne Verzeichnisdienst kann sich niemand anmelden (zum Ausprobieren: -probe)")
	case len(k.Netze) == 0:
		// Ein vergessener Eintrag soll niemanden hereinlassen. Wer wirklich alle meint, schreibt es hin.
		return k, errors.New("ERLAUBTE_NETZE fehlt: Welche Rechner dürfen den Klassenplaner öffnen? Zum Beispiel " +
			"10.1.2.0/24, 10.1.5.17 (wirklich alle: 0.0.0.0/0, ::/0)")
	}
	return k, k.LDAP.pruefe()
}

// netzErlaubt: Die Pläne sollen nur dort zu öffnen sein, wo sie gebraucht werden.
func (k konfiguration) netzErlaubt(ip string) bool {
	if len(k.Netze) == 0 {
		return true
	}
	adresse, err := netip.ParseAddr(ip)
	if err != nil {
		return false
	}
	for _, netz := range k.Netze {
		if netz.Contains(adresse.Unmap()) {
			return true
		}
	}
	return false
}

func wert(name, vorgabe string) string {
	if v := strings.TrimSpace(os.Getenv(name)); v != "" {
		return v
	}
	return vorgabe
}

func liste(roh string) []string {
	return strings.FieldsFunc(roh, func(r rune) bool { return r == ',' || r == ' ' })
}
