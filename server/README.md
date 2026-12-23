# Klassenplaner Pro gemeinsam bearbeiten

Die Serverfassung zeigt denselben Klassenplaner, aber alle arbeiten gleichzeitig an einem Plan. Es
gibt zwei Pläne, einen je Jahrgang. Wer etwas ändert, sieht es sofort bei allen anderen, gespeichert
wird von selbst.

- Oben steht, wer gerade mitarbeitet.
- Ein Kind, das jemand zieht, trägt bei den anderen dessen Farbe und Namen. Solange kann es niemand
  sonst nehmen. Danach leuchtet es an seinem neuen Platz kurz auf.
- Rückgängig nimmt nur eigene Schritte zurück. Hat inzwischen jemand anders dasselbe Kind
  verschoben, bleibt es dort.
- Vor dem Würfeln und vor einer neuen Liste fragt das Programm nach, wenn andere dabei sind.
- Der Verlauf im Menü sagt, wer wann was geändert hat. Von dort lässt sich auch der Plan
  zurückholen, der vor einer neuen Liste galt.

Die Einzeldatei bleibt, wie sie ist. Eine Projektdatei von dort lässt sich hier laden und umgekehrt.

## Ausprobieren

Dafür brauchst du [Node.js](https://nodejs.org) und [Go](https://go.dev/dl/).

```sh
npm ci
npm run probe
```

Dann öffnest du <http://localhost:8095>. Im Probebetrieb gibt es kein Passwort, du wählst eine
erfundene Person aus. Zwei Fenster sind zwei Personen, oder du nimmst gleich „Klara Meier und Arne
Schulz nebeneinander“. Der Knopf „Mit erfundenen Kindern füllen“ legt einen Plan an.

Der Probebetrieb ist nur auf diesem Rechner zu erreichen und startet nicht, wenn eine Anmeldung
eingerichtet ist. Seine Daten liegen in `server/probedaten`; ist der Ordner gelöscht, beginnt alles
von vorn.

## Wer was darf

| Rolle | Plan 5 | Plan 7 | |
| --- | --- | --- | --- |
| Klassenlehrkraft der 6 | – | alles | |
| Unterstufenleitung | alles | – | |
| Schulleitung | alles | alles | vergibt Rollen |
| Sekretariat | Schülerliste | Schülerliste | sieht die Einteilung nur an |

Eine Person kann mehrere Rollen haben. Wer sich zum ersten Mal anmeldet, sieht noch nichts und
erscheint bei der Schulleitung unter „Personen und Rollen“. Ein Haken dort gilt sofort, auch in
Fenstern, die schon offen sind.

## Einrichten

**Erst fragen, dann einrichten:** Sobald echte Kinder darin stehen, verarbeitet die Schule deren
Daten auf einem Server. Das entscheidet die Schulleitung zusammen mit der oder dem
Datenschutzbeauftragten. Der Verlauf hält außerdem fest, wer vom Kollegium wann was geändert hat.
Auch das gehört in dieses Gespräch.

### Bauen

```sh
npm ci
npm run build:server
GOOS=linux GOARCH=amd64 go -C server build -trimpath -o klassenplaner-server .
```

Das ergibt eine einzige Datei, `server/klassenplaner-server`. Sie bringt die Oberfläche und alle
Lizenztexte mit. Auf dem Server braucht es weder Node.js noch Go noch eine Datenbank.

### Einstellungen

Alle kommen als Umgebungsvariablen. Fehlt etwas Nötiges, startet der Server nicht und sagt, was.

| Name | Bedeutung |
| --- | --- |
| `LDAP_URL` | Verzeichnisdienst der Schule: `ldaps://host:636`, oder `ldap://host:389` mit STARTTLS. Unverschlüsselt geht es nicht. |
| `LDAP_CA_DATEI` | Zertifizierungsstelle der Schule als PEM-Datei, falls das Zertifikat des Verzeichnisdienstes von ihr stammt |
| `LDAP_BIND_DN`, `LDAP_BIND_PASSWORT` | Dienstkonto, das nach dem Anmeldenamen sucht. Leserecht genügt. |
| `LDAP_BASIS_DN` | wo gesucht wird; mehrere Ordner mit `;` trennen |
| `LDAP_FILTER` | wie gesucht wird, `%s` ist der Anmeldename. Am besten gleich auf das Kollegium begrenzen: `(&(sAMAccountName=%s)(memberOf=CN=Kollegium,DC=schule,DC=example))` |
| `ADMINS` | Anmeldenamen, die immer Rollen vergeben dürfen, mit Komma getrennt. Mindestens einer, sonst kann niemand anfangen. |
| `ERLAUBTE_NETZE` | Netze und einzelne Rechner, die den Server erreichen dürfen, etwa `10.1.2.0/24, 10.1.5.17`. Leer heißt alle. |
| `HOST`, `PORT` | worauf der Server hört; ohne Angabe Port 8095 auf allen Adressen |
| `PROXY_VERTRAUEN` | `1`, wenn ein Proxy davorsteht und `X-Real-IP` setzt |
| `DATEN` | Ordner für Pläne und Rollen; ohne Angabe `daten` im Arbeitsverzeichnis |
| `SCHULNAME` | steht über der Anmeldung |

`APP_ENV=local` erlaubt die Anmeldung ohne HTTPS. Das ist nur für die Entwicklung gedacht: Sonst
gingen die Passwörter lesbar durchs Netz.

### HTTPS

Der Server selbst spricht nur HTTP. Davor gehört ein Proxy mit Zertifikat, zum Beispiel nginx auf
demselben Rechner:

```nginx
location / {
    proxy_pass http://127.0.0.1:8095;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
}
```

Dazu gehören `HOST=127.0.0.1` und `PROXY_VERTRAUEN=1`. Ohne `HOST` käme man am Proxy vorbei und
könnte sich als erlaubter Rechner ausgeben. Ohne `PROXY_VERTRAUEN` hielte der Server alle für ein und
denselben Rechner.

### Betrieb

- **Daten:** Im Ordner `DATEN` liegen `rollen.json` und je Jahrgang der Plan, sein Verlauf und bis zu
  drei Pläne von vor einer neuen Liste. Lesen darf ihn nur das Konto, unter dem der Server läuft.
- **Sichern:** den Ordner kopieren. Das geht im laufenden Betrieb. Zurückspielen: Server anhalten,
  Ordner ersetzen, Server starten.
- **Löschen:** „Plan für alle löschen“ im Menü entfernt den Plan, seinen Verlauf und die früheren
  Stände von der Platte. In euren Sicherungen steht er dann noch.
- **Neustart:** Der Plan ist danach wieder da, aber alle melden sich neu an. Sonst gilt eine
  Anmeldung zwölf Stunden.
- **Neue Fassung:** die Datei ersetzen und neu starten. Mit der nächsten Anmeldung haben sie alle.
- **Protokoll:** Der Server meldet Störungen auf der Konsole. Namen von Kindern und Anmeldenamen
  schreibt er nicht dazu.
