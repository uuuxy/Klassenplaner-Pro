package main

import (
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"runtime/debug"
	"time"

	"github.com/coder/websocket"
)

const (
	// pulsTakt: Der Browser merkt ein gezogenes Netzkabel erst nach Minuten. Bleibt der Puls aus,
	// weiß das Fenster, dass seine Änderungen nicht mehr ankommen.
	pulsTakt     = 10 * time.Second
	schreibFrist = 10 * time.Second
	// maxNachricht reicht für eine Liste mit mehreren hundert Kindern samt allen Spalten.
	maxNachricht = 8 << 20
	// maxStau: So viele Nachrichten dürfen auf ein langsames Gerät warten.
	maxStau = 256
)

// leitung ist ein offenes Fenster. Die Felder ab p gehören dem Plan und stehen unter seinem Schloss.
type leitung struct {
	wer      benutzer
	fenster  string
	programm string
	post     chan []byte
	ende     context.CancelCauseFunc

	p             int
	darfEinteilen bool
	marken        map[string]string
	gegriffen     time.Time
}

// grundZuGehen beendet eine Leitung mit einem Satz für die Person am Bildschirm.
type grundZuGehen string

func (g grundZuGehen) Error() string { return string(g) }

func (l *leitung) beende(grund string) { l.ende(grundZuGehen(grund)) }

func (l *leitung) schicke(roh []byte) {
	select {
	case l.post <- roh:
	default:
		l.ende(context.DeadlineExceeded)
	}
}

// verbindung hält die Leitung zu einem Fenster offen: Darüber kommen seine Änderungen, und darüber
// erfährt es sofort von denen der anderen.
func (a *app) verbindung(w http.ResponseWriter, r *http.Request, b benutzer, p *plan) {
	fenster := r.URL.Query().Get("fenster")
	if !gueltigeKennung(fenster) {
		fehler(w, http.StatusBadRequest, string(fensterAlt))
		return
	}
	// Accept lehnt fremde Herkunft ab: Sonst könnte jede Webseite mit dem Cookie der Person hier
	// mitlesen.
	c, err := websocket.Accept(w, r, nil)
	if err != nil {
		slog.Info("Leitung abgelehnt", "fehler", err)
		return
	}
	defer c.CloseNow() //nolint:errcheck // nur für den Fall, dass unten kein Abschied gelang
	c.SetReadLimit(maxNachricht)

	laeuft := a.laeuft
	if b.sitzung != nil {
		laeuft = b.sitzung
	}
	ctx, ende := context.WithCancelCause(laeuft)
	defer ende(nil)
	l := &leitung{wer: b, fenster: fenster, programm: a.programm, post: make(chan []byte, maxStau), ende: ende,
		darfEinteilen: b.darfEinteilen(p.id), marken: map[string]string{}}
	p.tritBei(l)
	defer p.geh(l)

	// Lesen und Schreiben enden nicht mit ctx: Die Bibliothek schließt die Leitung dann sofort, und
	// der Grund käme nie an.
	offen, zu := context.WithCancel(context.WithoutCancel(ctx))
	defer zu()
	go l.schreibe(ctx, offen, c)
	go l.horche(ctx, offen, c, p)
	<-ctx.Done()
	if grund, ok := context.Cause(ctx).(grundZuGehen); ok {
		_ = c.Close(websocket.StatusPolicyViolation, string(grund))
	}
}

func (l *leitung) schreibe(ctx, offen context.Context, c *websocket.Conn) {
	puls := time.NewTicker(pulsTakt)
	defer puls.Stop()
	raus := func(roh []byte) bool {
		frist, fertig := context.WithTimeout(offen, schreibFrist)
		defer fertig()
		err := c.Write(frist, websocket.MessageText, roh)
		if err != nil {
			l.ende(err)
		}
		return err == nil
	}
	for {
		select {
		case <-ctx.Done():
			return
		case roh := <-l.post:
			if !raus(roh) {
				return
			}
		case <-puls.C:
			if !raus([]byte(`{"typ":"puls"}`)) {
				return
			}
			// Kommt keine Antwort, ist das Gerät fort. Sonst stünde die Person noch lange als
			// anwesend da und hielte vielleicht ein Kind fest.
			go func() {
				frist, fertig := context.WithTimeout(ctx, schreibFrist)
				defer fertig()
				if err := c.Ping(frist); err != nil {
					l.ende(err)
				}
			}()
		}
	}
}

func (l *leitung) horche(ctx, offen context.Context, c *websocket.Conn, p *plan) {
	for ctx.Err() == nil {
		_, roh, err := c.Read(offen)
		if err != nil {
			l.ende(err)
			return
		}
		l.bearbeite(p, roh)
	}
}

// bearbeite nimmt eine Nachricht an. Trifft sie auf einen Fall, an den niemand gedacht hat, kostet das nur
// dieses Fenster die Leitung. Gewöhnliche Anfragen schützt Go von selbst so, hier risse der Fehler sonst den
// ganzen Server mit und damit alle, die gerade arbeiten.
func (l *leitung) bearbeite(p *plan, roh []byte) {
	defer func() {
		if fehler := recover(); fehler != nil {
			slog.Error("Programmfehler, das Fenster wird getrennt", "plan", p.id, "fehler", fehler, "stelle", string(debug.Stack()))
			// Nicht von selbst wiederkommen lassen: Es schickte dieselbe Nachricht noch einmal.
			l.beende(string(fensterAlt))
			p.liesNeu()
		}
	}()
	var e eingang
	if err := json.Unmarshal(roh, &e); err != nil {
		l.beende(string(fensterAlt))
		return
	}
	switch e.Typ {
	case "aenderung":
		p.verbuche(l, e)
	case "ersetzen":
		p.ersetze(l, e)
	case "davor":
		p.holeDavor(l, e)
	case "marke":
		p.markiere(l, e.Art, e.Kind)
	default:
		l.beende(string(fensterAlt))
	}
}
