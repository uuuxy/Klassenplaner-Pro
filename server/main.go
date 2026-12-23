// Klassenplaner Pro als Serverfassung: Mehrere Lehrkräfte teilen gleichzeitig denselben Jahrgang ein.
// Anleitung: README.md in diesem Ordner.
package main

import (
	"context"
	"embed"
	"errors"
	"flag"
	"io/fs"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"
)

// Die gebaute Oberfläche steckt im Programm; auf dem Server liegt damit nur eine Datei.
//
//go:embed all:oberflaeche
var gebaut embed.FS

func main() {
	probe := flag.Bool("probe", false, "zum Ausprobieren: nur dieser Rechner, erfundene Leute, kein Passwort")
	flag.Parse()
	if err := starte(*probe); err != nil {
		slog.Error("Start abgebrochen", "fehler", err)
		os.Exit(1)
	}
}

func starte(probe bool) error {
	konf, err := ladeKonfiguration(probe)
	if err != nil {
		return err
	}
	laeuft, stopp := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stopp()
	statisch, err := fs.Sub(gebaut, "oberflaeche/bau")
	if err != nil {
		return err
	}
	a, err := neueApp(laeuft, konf, statisch)
	if err != nil {
		return err
	}
	srv := &http.Server{
		Handler: a.routen(), ReadHeaderTimeout: 10 * time.Second, ReadTimeout: time.Minute,
		WriteTimeout: time.Minute, IdleTimeout: 2 * time.Minute,
	}
	// Erst den Anschluss belegen, dann melden: Sonst stünde „läuft“ da, obwohl ein zweiter Server schon
	// auf demselben sitzt.
	anschluss, err := net.Listen("tcp", konf.Adresse)
	if err != nil {
		return err
	}
	if probe {
		slog.Info("Probebetrieb: im Browser http://localhost:" + wert("PORT", "8095") + " öffnen, in zwei Fenstern als zwei Personen")
	} else {
		slog.Info("Klassenplaner läuft", "adresse", konf.Adresse)
		if len(konf.Admins) == 0 {
			slog.Warn("ADMINS ist leer: Solange niemand Schulleitung ist, kann keiner Rollen vergeben.")
		}
		if len(konf.Netze) == 0 {
			slog.Warn("ERLAUBTE_NETZE ist leer: Jeder Rechner, der diesen Server erreicht, sieht die Anmeldung.")
		}
	}
	go func() {
		<-laeuft.Done()
		frist, fertig := context.WithTimeout(context.Background(), 10*time.Second)
		defer fertig()
		_ = srv.Shutdown(frist)
	}()
	if err := srv.Serve(anschluss); !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	return nil
}
