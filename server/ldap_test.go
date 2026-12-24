package main

import (
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/pem"
	"errors"
	"math/big"
	"net"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	ber "github.com/go-asn1-ber/asn1-ber"
	"github.com/go-ldap/ldap/v3"
)

// Die Tests sprechen über TLS mit einem kleinen Verzeichnisdienst (Bind, Suche, StartTLS), nicht mit
// einer Attrappe der eigenen Logik.

const (
	testDienstDN       = "cn=leser,dc=schule,dc=test"
	testDienstPasswort = "dienst-geheim"
	testKontoDN        = "cn=Meier\\, Klara,ou=lehrkraefte,dc=schule,dc=test"
	testKontoPasswort  = "richtig"
)

type miniVerzeichnis struct {
	// treffer liefert zu Suchordner und Filter, wie sie ankamen, die DNs der Einträge.
	treffer func(basis, filter string) []string
	// fehlendeBasen sind Suchordner, die es nicht gibt: Der Server antwortet mit Code 32.
	fehlendeBasen map[string]bool
	// angaben stehen an jedem Eintrag.
	angaben map[string]string
	// mitStartTLS: Der Server spricht zuerst ohne TLS (ldap://) und nimmt StartTLS an;
	// ohneStartTLS: ohne TLS, und StartTLS lehnt er ab. schweigt: Er beantwortet kein Bind.
	mitStartTLS, ohneStartTLS, schweigt bool

	mu       sync.Mutex
	binds    []string
	filter   []string
	basen    []string
	klartext bool
}

func (v *miniVerzeichnis) starte(t *testing.T) ldapKonfig {
	t.Helper()
	zertifikat, pemDaten := testZertifikat(t)
	caDatei := filepath.Join(t.TempDir(), "ca.pem")
	if err := os.WriteFile(caDatei, pemDaten, 0o600); err != nil {
		t.Fatal(err)
	}
	tlsKonfig := &tls.Config{Certificates: []tls.Certificate{zertifikat}, MinVersion: tls.VersionTLS12}
	schema := "ldaps"
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	if v.mitStartTLS || v.ohneStartTLS {
		schema = "ldap"
	} else {
		l = tls.NewListener(l, tlsKonfig)
	}
	t.Cleanup(func() { _ = l.Close() })
	go func() {
		for {
			c, err := l.Accept()
			if err != nil {
				return
			}
			go v.bediene(c, tlsKonfig, schema == "ldaps")
		}
	}()
	return ldapKonfig{url: schema + "://" + l.Addr().String(), caDatei: caDatei, bindDN: testDienstDN,
		bindPasswort: testDienstPasswort, basisDN: "dc=schule,dc=test", filter: "(sAMAccountName=%s)"}
}

// bediene beantwortet die Anfragen einer Verbindung, bis der Client geht.
func (v *miniVerzeichnis) bediene(c net.Conn, tlsKonfig *tls.Config, istTLS bool) {
	defer func() { _ = c.Close() }()
	schicke := func(p *ber.Packet) { _, _ = c.Write(p.Bytes()) }
	for {
		paket, err := ber.ReadPacket(c)
		if err != nil || len(paket.Children) < 2 {
			return
		}
		id, ok := paket.Children[0].Value.(int64)
		if !ok {
			return
		}
		switch op := paket.Children[1]; op.Tag {
		case ldap.ApplicationBindRequest:
			dn, passwort := op.Children[1].Data.String(), op.Children[2].Data.String()
			v.mu.Lock()
			v.binds = append(v.binds, dn)
			v.klartext = v.klartext || !istTLS
			v.mu.Unlock()
			if v.schweigt {
				continue
			}
			code := ldap.LDAPResultInvalidCredentials
			if dn == testDienstDN && passwort == testDienstPasswort || dn == testKontoDN && passwort == testKontoPasswort {
				code = ldap.LDAPResultSuccess
			}
			schicke(ldapErgebnis(id, ldap.ApplicationBindResponse, code))
		case ldap.ApplicationSearchRequest:
			basis := op.Children[0].Data.String()
			filter, err := ldap.DecompileFilter(op.Children[6])
			if err != nil {
				return
			}
			v.mu.Lock()
			v.filter, v.basen = append(v.filter, filter), append(v.basen, basis)
			v.mu.Unlock()
			if v.fehlendeBasen[basis] {
				schicke(ldapErgebnis(id, ldap.ApplicationSearchResultDone, ldap.LDAPResultNoSuchObject))
				continue
			}
			for _, dn := range v.treffer(basis, filter) {
				schicke(ldapEintrag(id, dn, v.angaben))
			}
			schicke(ldapErgebnis(id, ldap.ApplicationSearchResultDone, ldap.LDAPResultSuccess))
		case ldap.ApplicationExtendedRequest:
			if istTLS || v.ohneStartTLS {
				schicke(ldapErgebnis(id, ldap.ApplicationExtendedResponse, ldap.LDAPResultProtocolError))
				continue
			}
			schicke(ldapErgebnis(id, ldap.ApplicationExtendedResponse, ldap.LDAPResultSuccess))
			sicher := tls.Server(c, tlsKonfig)
			if err := sicher.Handshake(); err != nil {
				return
			}
			c, istTLS = sicher, true
		default:
			return
		}
	}
}

func ldapHuelle(id int64, inhalt *ber.Packet) *ber.Packet {
	p := ber.Encode(ber.ClassUniversal, ber.TypeConstructed, ber.TagSequence, nil, "")
	p.AppendChild(ber.NewInteger(ber.ClassUniversal, ber.TypePrimitive, ber.TagInteger, id, ""))
	p.AppendChild(inhalt)
	return p
}

func ldapText(s string) *ber.Packet {
	return ber.NewString(ber.ClassUniversal, ber.TypePrimitive, ber.TagOctetString, s, "")
}

func ldapErgebnis(id int64, tag ber.Tag, code int) *ber.Packet {
	op := ber.Encode(ber.ClassApplication, ber.TypeConstructed, tag, nil, "")
	op.AppendChild(ber.NewInteger(ber.ClassUniversal, ber.TypePrimitive, ber.TagEnumerated, int64(code), ""))
	op.AppendChild(ldapText(""))
	op.AppendChild(ldapText(""))
	return ldapHuelle(id, op)
}

func ldapEintrag(id int64, dn string, angaben map[string]string) *ber.Packet {
	op := ber.Encode(ber.ClassApplication, ber.TypeConstructed, ldap.ApplicationSearchResultEntry, nil, "")
	op.AppendChild(ldapText(dn))
	alle := ber.Encode(ber.ClassUniversal, ber.TypeConstructed, ber.TagSequence, nil, "")
	for name, wert := range angaben {
		werte := ber.Encode(ber.ClassUniversal, ber.TypeConstructed, ber.TagSet, nil, "")
		werte.AppendChild(ldapText(wert))
		angabe := ber.Encode(ber.ClassUniversal, ber.TypeConstructed, ber.TagSequence, nil, "")
		angabe.AppendChild(ldapText(name))
		angabe.AppendChild(werte)
		alle.AppendChild(angabe)
	}
	op.AppendChild(alle)
	return ldapHuelle(id, op)
}

// testZertifikat erzeugt ein selbst signiertes Zertifikat für 127.0.0.1.
func testZertifikat(t *testing.T) (tls.Certificate, []byte) {
	t.Helper()
	schluessel, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	vorlage := &x509.Certificate{
		SerialNumber: big.NewInt(1), Subject: pkix.Name{CommonName: "127.0.0.1"},
		NotBefore: time.Now().Add(-time.Hour), NotAfter: time.Now().Add(time.Hour),
		IPAddresses: []net.IP{net.ParseIP("127.0.0.1")},
		IsCA:        true, BasicConstraintsValid: true,
		KeyUsage: x509.KeyUsageDigitalSignature | x509.KeyUsageCertSign,
	}
	der, err := x509.CreateCertificate(rand.Reader, vorlage, vorlage, &schluessel.PublicKey, schluessel)
	if err != nil {
		t.Fatal(err)
	}
	return tls.Certificate{Certificate: [][]byte{der}, PrivateKey: schluessel},
		pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: der})
}

// einEintrag trifft genau das Testkonto, wenn der Filter den Anmeldenamen k.meier nennt.
func einEintrag(_, filter string) []string {
	if strings.EqualFold(filter, "(sAMAccountName=k.meier)") {
		return []string{testKontoDN}
	}
	return nil
}

func TestLDAPRichtigesPasswort(t *testing.T) {
	v := &miniVerzeichnis{treffer: einEintrag, angaben: map[string]string{"sAMAccountName": "K.Meier", "givenName": "Klara", "sn": "Meier"}}
	b, err := v.starte(t).frage(context.Background(), "k.meier", testKontoPasswort)
	if err != nil || b.Konto != "k.meier" || b.voll() != "Klara Meier" || b.kurz() != "K. Meier" || b.kuerzel() != "KM" {
		t.Fatalf("%+v %v", b, err)
	}
	if !slices.Equal(v.binds, []string{testDienstDN, testKontoDN}) || v.klartext {
		t.Errorf("Anmeldungen: %q, Klartext: %t", v.binds, v.klartext)
	}
}

// Nicht jedes Verzeichnis führt Vor- und Nachnamen getrennt.
func TestLDAPNamen(t *testing.T) {
	for was, x := range map[string]struct {
		angaben   map[string]string
		konto     string
		kurz, kzl string
	}{
		"Meier, Klara":   {map[string]string{"displayName": "Meier, Klara", "uid": "Meier"}, "meier", "K. Meier", "KM"},
		"Klara Meier":    {map[string]string{"cn": "Klara Meier", "samaccountname": "kmeier"}, "kmeier", "K. Meier", "KM"},
		"nur ein Name":   {map[string]string{"cn": "Lehrerzimmer"}, "k.meier", "Lehrerzimmer", "L"},
		"gar keine":      {nil, "k.meier", "k.meier", "K"},
		"mit Doppelname": {map[string]string{"givenName": "Örs Can", "sn": "von der Au"}, "k.meier", "Ö. von der Au", "ÖV"},
	} {
		v := &miniVerzeichnis{treffer: einEintrag, angaben: x.angaben}
		b, err := v.starte(t).frage(context.Background(), "k.meier", testKontoPasswort)
		if err != nil || b.Konto != x.konto || b.kurz() != x.kurz || b.kuerzel() != x.kzl {
			t.Errorf("%s: %+v, %q, %q, %v", was, b, b.kurz(), b.kuerzel(), err)
		}
	}
}

func TestLDAPAbgelehnt(t *testing.T) {
	zwei := func(_, _ string) []string { return []string{testKontoDN, "cn=Zweiter,dc=schule,dc=test"} }
	for was, x := range map[string]struct {
		kennung, passwort string
		treffer           func(string, string) []string
	}{
		"falsches Passwort":  {"k.meier", "falsch", einEintrag},
		"Name ohne Eintrag":  {"unbekannt", testKontoPasswort, einEintrag},
		"Name trifft zwei":   {"k.meier", testKontoPasswort, zwei},
		"Eingabe mit Filter": {"*)(sAMAccountName=*", testKontoPasswort, einEintrag},
		"leeres Passwort":    {"k.meier", "", einEintrag},
	} {
		v := &miniVerzeichnis{treffer: x.treffer}
		if _, err := v.starte(t).frage(context.Background(), x.kennung, x.passwort); !errors.Is(err, errAbgelehnt) {
			t.Errorf("%s: %v", was, err)
		}
		if was == "Eingabe mit Filter" && v.filter[0] != `(sAMAccountName=\2a\29\28sAMAccountName=\2a)` {
			t.Errorf("Filter: %q", v.filter)
		}
		// Ein leeres Passwort wäre eine anonyme Anmeldung, und die gelingt.
		if x.passwort == "" && len(v.binds) != 0 {
			t.Errorf("leeres Passwort kam an: %q", v.binds)
		}
	}
}

// Ein Ausfall ist kein falsches Passwort und zählt keinen Fehlversuch.
func TestLDAPAusfall(t *testing.T) {
	pruefe := func(was string, v *miniVerzeichnis, aendere func(*ldapKonfig), binds int) {
		t.Helper()
		k := v.starte(t)
		aendere(&k)
		ctx, fertig := context.WithTimeout(context.Background(), time.Second)
		defer fertig()
		beginn := time.Now()
		if _, err := k.frage(ctx, "k.meier", testKontoPasswort); !errors.Is(err, errVerzeichnisWeg) {
			t.Errorf("%s: %v", was, err)
		}
		if dauer := time.Since(beginn); dauer > 3*time.Second {
			t.Errorf("%s: %v gewartet", was, dauer)
		}
		v.mu.Lock()
		defer v.mu.Unlock()
		if len(v.binds) != binds {
			t.Errorf("%s: Anmeldungen %q", was, v.binds)
		}
	}
	nichts := func(*ldapKonfig) {}
	pruefe("Server tot", &miniVerzeichnis{treffer: einEintrag}, func(k *ldapKonfig) { k.url = "ldaps://127.0.0.1:1" }, 0)
	pruefe("Dienstkonto veraltet", &miniVerzeichnis{treffer: einEintrag}, func(k *ldapKonfig) { k.bindPasswort = "alt" }, 1)
	pruefe("Zertifikat nicht vertraut", &miniVerzeichnis{treffer: einEintrag}, func(k *ldapKonfig) { k.caDatei = "" }, 0)
	pruefe("Server schweigt", &miniVerzeichnis{treffer: einEintrag, schweigt: true}, nichts, 1)
	// Lehnt der Server StartTLS ab, geht es nicht im Klartext weiter.
	pruefe("kein TLS", &miniVerzeichnis{treffer: einEintrag, ohneStartTLS: true}, nichts, 0)
}

func TestLDAPStartTLS(t *testing.T) {
	v := &miniVerzeichnis{treffer: einEintrag, mitStartTLS: true}
	if _, err := v.starte(t).frage(context.Background(), "k.meier", testKontoPasswort); err != nil || v.klartext {
		t.Errorf("%v, Klartext: %t", err, v.klartext)
	}
}

func TestLDAPMehrereSuchordner(t *testing.T) {
	const lehrkraefte, extern, fehlt = "ou=lehrkraefte,dc=schule,dc=test", "ou=extern,dc=test", "ou=vertippt,dc=test"
	nurExtern := func(basis, filter string) []string {
		if basis == extern {
			return einEintrag(basis, filter)
		}
		return nil
	}
	for was, x := range map[string]struct {
		basen   string
		treffer func(string, string) []string
		erfolg  bool
	}{
		"im zweiten Ordner":     {lehrkraefte + "; " + extern, nurExtern, true},
		"Ordner ineinander":     {"dc=schule,dc=test;" + lehrkraefte, einEintrag, true},
		"ein Ordner vertippt":   {fehlt + ";" + extern, nurExtern, true},
		"je Ordner ein anderer": {lehrkraefte + ";" + extern, func(basis, _ string) []string { return []string{"cn=Meier," + basis} }, false},
	} {
		v := &miniVerzeichnis{treffer: x.treffer, fehlendeBasen: map[string]bool{fehlt: true}}
		k := v.starte(t)
		k.basisDN = x.basen
		_, err := k.frage(context.Background(), "k.meier", testKontoPasswort)
		if x.erfolg != (err == nil) || !x.erfolg && !errors.Is(err, errAbgelehnt) || len(v.basen) != 2 {
			t.Errorf("%s: %v, gesucht in %q", was, err, v.basen)
		}
	}
}

func TestSuchbasen(t *testing.T) {
	for basisDN, soll := range map[string][]string{
		" OU=A,DC=x ; OU=B,DC=x;": {"OU=A,DC=x", "OU=B,DC=x"},
		`OU=A\;B,DC=x;OU=C,DC=x`:  {`OU=A\;B,DC=x`, "OU=C,DC=x"},
		" ; ":                     nil,
	} {
		if ist := (ldapKonfig{basisDN: basisDN}).suchbasen(); !slices.Equal(ist, soll) {
			t.Errorf("%q: %q, erwartet %q", basisDN, ist, soll)
		}
	}
}

// Ein unvollständiger Zugang fällt beim Start auf, nicht bei der ersten Anmeldung.
func TestLDAPEinstellungen(t *testing.T) {
	voll := ldapKonfig{url: "ldaps://verzeichnis.example", bindDN: testDienstDN, bindPasswort: "x", basisDN: "dc=test",
		filter: "(|(sAMAccountName=%s)(userPrincipalName=%s))"}
	if err := voll.pruefe(); err != nil {
		t.Fatal(err)
	}
	for soll, aendere := range map[string]func(*ldapKonfig){
		"ldaps://":             func(k *ldapKonfig) { k.url = "http://verzeichnis.example" },
		"keine Adresse":        func(k *ldapKonfig) { k.url = "verzeichnis" },
		"LDAP_BIND_DN":         func(k *ldapKonfig) { k.bindDN = "" },
		"LDAP_BIND_PASSWORT":   func(k *ldapKonfig) { k.bindPasswort = "" },
		"LDAP_BASIS_DN":        func(k *ldapKonfig) { k.basisDN = "" },
		"keinen Suchordner":    func(k *ldapKonfig) { k.basisDN = ";" },
		"kein %s":              func(k *ldapKonfig) { k.filter = "(sAMAccountName=x)" },
		"kein gültiger Filter": func(k *ldapKonfig) { k.filter = "(sAMAccountName=%s" },
		"LDAP_CA_DATEI":        func(k *ldapKonfig) { k.caDatei = "/gibt/es/nicht.pem" },
	} {
		k := voll
		aendere(&k)
		if err := k.pruefe(); err == nil || !strings.Contains(err.Error(), soll) {
			t.Errorf("%s: %v", soll, err)
		}
	}
}
