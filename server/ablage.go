package main

import (
	"bufio"
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"log/slog"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strconv"
	"strings"
)

// Die Pläne liegen als Dateien in einem Ordner, ohne Datenbank: Es sind zwei Pläne mit je ein paar
// hundert Kindern. Sichern heißt den Ordner kopieren, löschen heißt die Dateien löschen.
//
//	<daten>/rollen.json            wer welche Rolle hat
//	<daten>/j7/plan.json           der Plan, nach jeder Änderung neu geschrieben
//	<daten>/j7/verlauf.jsonl       eine Zeile je Änderung
//	<daten>/j7/davor-<nr>.json     der Plan vor einer neuen Liste
type planablage struct{ ordner string }

// beiseiteGelegte: So viele Stände vor einer neuen Liste bleiben liegen.
const beiseiteGelegte = 3

func neueAblage(daten, plan string) (planablage, error) {
	a := planablage{ordner: filepath.Join(daten, plan)}
	// Nur für das Konto, unter dem der Server läuft: Hier stehen Daten von Kindern.
	return a, errors.Join(os.MkdirAll(a.ordner, 0o700), raeumeHalbes(a.ordner))
}

// halbGeschrieben trennt den Namen einer Datei von der Nummer, unter der sie entsteht.
const halbGeschrieben = ".neu-"

// raeumeHalbes löscht, was ein Stromausfall mitten im Schreiben zurückließ. Auch darin stehen Namen, und
// „Plan für alle löschen“ kennt diese Dateien nicht.
func raeumeHalbes(ordner string) error {
	dateien, err := os.ReadDir(ordner)
	for _, d := range dateien {
		if strings.Contains(d.Name(), halbGeschrieben) {
			err = errors.Join(err, os.Remove(filepath.Join(ordner, d.Name())))
		}
	}
	return err
}

func (a planablage) pfad(name string) string { return filepath.Join(a.ordner, name) }

// lies liefert keinen Stand, wenn es den Plan noch nicht gibt. Ein unlesbarer Plan ist ein Fehler:
// Mit einem leeren weiterzumachen, überschriebe ihn. Ebenso, wenn nur plan.json fehlt: Vielleicht liegt
// in den anderen Dateien, was davon noch zu retten ist.
func (a planablage) lies() (*planstand, []verlaufseintrag, error) {
	roh, err := os.ReadFile(a.pfad("plan.json"))
	if errors.Is(err, fs.ErrNotExist) {
		if _, fehlt := os.Stat(a.pfad("verlauf.jsonl")); fehlt == nil || len(a.beiseite()) > 0 {
			return nil, nil, fmt.Errorf("%s fehlt: aus der Sicherung zurücklegen oder den ganzen Ordner %s löschen",
				a.pfad("plan.json"), a.ordner)
		}
		return nil, nil, nil
	}
	if err != nil {
		return nil, nil, err
	}
	var stand planstand
	if err := json.Unmarshal(roh, &stand); err != nil {
		return nil, nil, fmt.Errorf("%s ist beschädigt: %w", a.pfad("plan.json"), err)
	}
	verlauf, err := a.liesVerlauf()
	return &stand, verlauf, err
}

func (a planablage) liesVerlauf() ([]verlaufseintrag, error) {
	roh, err := os.ReadFile(a.pfad("verlauf.jsonl"))
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	var verlauf []verlaufseintrag
	zeilen := bufio.NewReader(bytes.NewReader(roh))
	for {
		zeile, err := zeilen.ReadBytes('\n')
		var e verlaufseintrag
		if len(bytes.TrimSpace(zeile)) > 0 {
			// Eine halbe Zeile bleibt zurück, wenn der Strom beim Schreiben ausfällt.
			if json.Unmarshal(zeile, &e) != nil {
				slog.Warn("Eine Zeile des Verlaufs ist unlesbar und bleibt weg", "ordner", a.ordner)
			} else {
				verlauf = append(verlauf, e)
			}
		}
		if err != nil {
			return verlauf, nil
		}
	}
}

func (a planablage) schreibe(stand planstand) error {
	return schreibeJSONDatei(a.pfad("plan.json"), stand)
}

func (a planablage) schreibeVerlauf(verlauf []verlaufseintrag) error {
	var roh bytes.Buffer
	zeilen := json.NewEncoder(&roh)
	for _, e := range verlauf {
		if err := zeilen.Encode(e); err != nil {
			return err
		}
	}
	return schreibeDatei(a.pfad("verlauf.jsonl"), roh.Bytes())
}

func (a planablage) haengeAn(e verlaufseintrag) error {
	roh, err := json.Marshal(e)
	if err != nil {
		return err
	}
	f, err := os.OpenFile(a.pfad("verlauf.jsonl"), os.O_APPEND|os.O_CREATE|os.O_RDWR, 0o600)
	if err != nil {
		return err
	}
	// Endet die Datei mitten in einer Zeile, hängte sich die neue sonst daran und wäre mit verloren.
	if groesse, err := f.Seek(0, 2); err == nil && groesse > 0 {
		letztes := make([]byte, 1)
		if _, err := f.ReadAt(letztes, groesse-1); err == nil && letztes[0] != '\n' {
			roh = append([]byte{'\n'}, roh...)
		}
	}
	_, err = f.Write(append(roh, '\n'))
	return errors.Join(err, f.Sync(), f.Close())
}

func (a planablage) legeBeiseite(nr int64, stand planstand) error {
	if err := schreibeJSONDatei(a.pfad(fmt.Sprintf("davor-%d.json", nr)), stand); err != nil {
		return err
	}
	alle := a.beiseite()
	// Ein Stand mit höherer Nummer stammt aus der Zeit, bevor jemand eine ältere Sicherung zurückspielte.
	bisHier := slices.Index(alle, nr) + 1
	for _, zuviel := range slices.Concat(alle[:max(0, bisHier-beiseiteGelegte)], alle[bisHier:]) {
		if err := a.loesche(fmt.Sprintf("davor-%d.json", zuviel)); err != nil {
			slog.Warn("Alter Stand nicht gelöscht", "fehler", err)
		}
	}
	return nil
}

// beiseite nennt die Nummern der beiseitegelegten Stände, die älteste zuerst.
func (a planablage) beiseite() []int64 {
	dateien, err := os.ReadDir(a.ordner)
	if err != nil {
		return nil
	}
	var nummern []int64
	for _, d := range dateien {
		name, ok := strings.CutPrefix(strings.TrimSuffix(d.Name(), ".json"), "davor-")
		if nr, err := strconv.ParseInt(name, 10, 64); ok && err == nil {
			nummern = append(nummern, nr)
		}
	}
	slices.Sort(nummern)
	return nummern
}

func (a planablage) holeBeiseite(nr int64) (planstand, error) {
	var stand planstand
	roh, err := os.ReadFile(a.pfad(fmt.Sprintf("davor-%d.json", nr)))
	if errors.Is(err, fs.ErrNotExist) {
		return stand, ablehnung("Dieser Stand ist nicht mehr gespeichert.")
	}
	if err != nil {
		return stand, err
	}
	return stand, json.Unmarshal(roh, &stand)
}

// leere löscht alles, was von den Kindern auf der Platte liegt. Es bleibt ein leerer Plan.
func (a planablage) leere(stand planstand) error {
	if err := a.schreibe(stand); err != nil {
		return err
	}
	fehler := a.loesche("verlauf.jsonl")
	for _, nr := range a.beiseite() {
		fehler = errors.Join(fehler, a.loesche(fmt.Sprintf("davor-%d.json", nr)))
	}
	return fehler
}

func (a planablage) loesche(name string) error {
	if err := os.Remove(a.pfad(name)); err != nil && !errors.Is(err, fs.ErrNotExist) {
		return err
	}
	return nil
}

func schreibeJSONDatei(pfad string, inhalt any) error {
	roh, err := json.Marshal(inhalt)
	if err != nil {
		return err
	}
	return schreibeDatei(pfad, roh)
}

// schreibeDatei ersetzt die Datei in einem Zug: erst vollständig daneben schreiben, dann umbenennen. So
// liegt auch nach einem Stromausfall entweder der alte oder der neue Stand da, nie ein halber.
func schreibeDatei(pfad string, roh []byte) error {
	f, err := os.CreateTemp(filepath.Dir(pfad), filepath.Base(pfad)+halbGeschrieben+"*")
	if err != nil {
		return err
	}
	_, err = f.Write(roh)
	if err = errors.Join(err, f.Sync(), f.Close()); err != nil {
		return errors.Join(err, os.Remove(f.Name()))
	}
	if err := os.Rename(f.Name(), pfad); err != nil {
		return err
	}
	sichereNamen(filepath.Dir(pfad))
	return nil
}

// sichereNamen bringt auch das Umbenennen auf die Platte. Der Inhalt steht da schon, aber manches Dateisystem
// nähme nach einem Stromausfall noch den alten, obwohl alle Fenster „Gespeichert“ zeigten. Gelingt es nicht,
// gilt die Änderung trotzdem: Der neue Stand ist geschrieben. Windows kennt das für Ordner nicht.
func sichereNamen(ordner string) {
	if runtime.GOOS == "windows" {
		return
	}
	d, err := os.Open(ordner)
	if err == nil {
		err = errors.Join(d.Sync(), d.Close())
	}
	if err != nil {
		slog.Warn("Ordner nicht gesichert", "fehler", err)
	}
}
