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
- Ein Klick auf die Namen oben öffnet den Verlauf. Er sagt, wer wann was geändert hat. Von dort lässt
  sich auch der Plan zurückholen, der vor einer neuen Liste galt, und mit [Tagesständen](#tagesstände)
  der von einem früheren Tag.
- Steht die Einteilung fest, schließt jemand den Plan im Menü ab. Danach ändert niemand mehr etwas, bis
  ihn jemand wieder öffnet, der einteilen darf.
- Oben rechts steht jederzeit, ob alles gespeichert ist, und daneben „Abmelden“. Das Programm wartet
  damit, bis der Server die letzte Änderung hat, und fragt nach, wenn das nicht gelingt.

Die Einzeldatei bleibt, wie sie ist. Eine Projektdatei von dort lässt sich hier laden und umgekehrt.

## Ausprobieren

Mit [Docker](https://docs.docker.com/get-started/get-docker/) genügt ein Befehl:

```sh
docker run --rm -p 127.0.0.1:8095:8095 -e HOST=0.0.0.0 ghcr.io/uuuxy/klassenplaner-pro -probe
```

Dann öffnest du <http://localhost:8095> und meldest dich mit dem Anmeldenamen `admin` und dem Passwort
`probe` an. In einem leeren Plan legt „Mit erfundenen Kindern füllen“ einen Jahrgang an.

Alles ist wie im Ernstfall, nur das Schulkonto ist nachgestellt: Jeder Anmeldename gilt, das Passwort
ist immer `probe`. Wer zu zweit ausprobieren will, meldet sich in einem anderen Browser oder einem
privaten Fenster als `k.meier` an.

Mit Strg+C hört er wieder auf, die erfundenen Daten sind dann weg. Wer sie behalten will, startet ihn aus
dem Quelltext mit `docker compose -f docker-compose.local.yml up -d --build`.

Ohne Docker geht es im Ordner des Quelltexts mit [Node.js](https://nodejs.org) und
[Go](https://go.dev/dl/): `npm ci`, dann `npm run probe`. Die Daten liegen dann in `server/probedaten`.

Der Probebetrieb ist nur auf diesem Rechner zu erreichen und startet nicht, wenn eine Anmeldung
eingerichtet ist.

## Wer was darf

| Rolle | Plan 5 | Plan 7 | |
| --- | --- | --- | --- |
| Klassenleitung der 6 | – | alles | |
| Unterstufenleitung | alles | – | |
| Schulleitung | alles | alles | vergibt Rollen |
| Sekretariat | Schülerliste | Schülerliste | sieht die Einteilung nur an |

Wer mitarbeiten darf, legt die Schulleitung auf der Seite „Rollen und Rechte“ fest. Jede Person steht
dort mit dem Anmeldenamen ihres Schulkontos und genau einer Rolle. Wechseln die Klassenleitungen,
entfernt man die alten und fügt die neuen hinzu. Das gilt sofort, auch in Fenstern, die schon offen
sind.

Wer sich anmeldet, ohne eingetragen zu sein, sieht noch nichts und erscheint auf dieser Seite ganz
oben.

## Einrichten

**Erst fragen, dann einrichten:** Sobald echte Kinder darin stehen, verarbeitet die Schule deren
Daten auf einem Server. Das entscheidet die Schulleitung zusammen mit der oder dem
Datenschutzbeauftragten. Der Verlauf hält außerdem fest, wer vom Kollegium wann was geändert hat.
Auch das gehört in dieses Gespräch. Was dafür zu wissen und festzulegen ist, steht auf einem
[eigenen Blatt](../docs/datenschutz.md), auch [als PDF zum Weitergeben](../docs/datenschutz.pdf).

### Mit Docker

Auf dem Server braucht es nur Docker, dazu einen Ordner mit drei Dateien von hier:

```sh
mkdir -p klassenplaner/zertifikate && cd klassenplaner
curl -fLO https://github.com/uuuxy/Klassenplaner-Pro/raw/main/docker-compose.yml
curl -fLO https://github.com/uuuxy/Klassenplaner-Pro/raw/main/docker-compose.proxy.yml
curl -fLo .env https://github.com/uuuxy/Klassenplaner-Pro/raw/main/.env.example
chmod 600 .env
```

In der `.env` trägst du die [Einstellungen](#einstellungen) ein. Dann holt und startet ein Befehl das
fertige Programm, und nach einem Neustart des Rechners kommt der Klassenplaner von selbst wieder:

```sh
docker compose up -d
docker compose logs
```

Er ist danach nur auf dem Server selbst zu erreichen, unter `127.0.0.1:8095`. Für alle anderen gehört
[HTTPS](#https) davor.

### Ohne Docker

Im Ordner des Quelltexts, mit [Node.js](https://nodejs.org) und [Go](https://go.dev/dl/):

```sh
npm ci
npm run build:server
GOOS=linux GOARCH=amd64 go -C server build -trimpath -o klassenplaner-server .
```

Das ergibt eine einzige Datei, `server/klassenplaner-server`. Sie bringt die Oberfläche und alle
Lizenztexte mit. Auf dem Server braucht es dann weder Node.js noch Go. Die Einstellungen kommen als
Umgebungsvariablen, und `HOST=127.0.0.1` und `PROXY_VERTRAUEN=1` gehören hier von Hand dazu. Ohne
`HOST` käme man am Proxy vorbei und könnte sich als erlaubter Rechner ausgeben. Ohne
`PROXY_VERTRAUEN` hielte der Server alle für ein und denselben Rechner.

### Einstellungen

Fehlt etwas Nötiges, startet der Server nicht und sagt, was. Mit Docker stehen sie in der `.env`; `HOST`,
`DATEN` und `PROXY_VERTRAUEN` sind dort schon richtig gesetzt.

| Name | Bedeutung |
| --- | --- |
| `LDAP_URL` | Verzeichnisdienst der Schule: `ldaps://host:636`, oder `ldap://host:389` mit STARTTLS. Unverschlüsselt geht es nicht. |
| `LDAP_CA_DATEI` | Zertifizierungsstelle der Schule als PEM-Datei, falls das Zertifikat des Verzeichnisdienstes von ihr stammt. Mit Docker kommt sie in den Ordner `zertifikate`, und hier steht `/zertifikate/schule.pem`. |
| `LDAP_BIND_DN`, `LDAP_BIND_PASSWORT` | Dienstkonto, das nach dem Anmeldenamen sucht. Leserecht genügt. |
| `LDAP_BASIS_DN` | wo gesucht wird; mehrere Ordner mit `;` trennen |
| `LDAP_FILTER` | wie gesucht wird, `%s` ist der Anmeldename. Am besten gleich auf das Kollegium begrenzen: `(&(sAMAccountName=%s)(memberOf=CN=Kollegium,DC=schule,DC=example))` |
| `ADMINS` | Anmeldenamen der Admins, mit Komma getrennt. Sie dürfen alles, auch Rollen vergeben. Mindestens einer, sonst kann niemand anfangen. |
| `ERLAUBTE_NETZE` | Netze und einzelne Rechner, die hineindürfen, etwa `10.1.2.0/24, 10.1.5.17`. Ein einzelner Rechner braucht dafür eine feste Adresse. Alle anderen sehen nur eine Absage, in der ihre Adresse steht. Ohne Angabe startet der Server nicht; wirklich alle wären `0.0.0.0/0, ::/0`. |
| `HOST`, `PORT` | worauf der Server hört; ohne Angabe Port 8095 auf allen Adressen. Mit Docker ist `PORT` der Anschluss für den Proxy. |
| `PROXY_VERTRAUEN` | `1`, wenn ein Proxy davorsteht und `X-Real-IP` setzt |
| `DATEN` | Ordner für Pläne und Rollen; ohne Angabe `daten` im Arbeitsverzeichnis |
| `TAGESSTAENDE` | wie viele Tage der Server [Tagesstände](#tagesstände) aufhebt, höchstens 366. Ohne Angabe keine. |
| `SCHULNAME` | steht über der Anmeldung |

`APP_ENV=local` erlaubt die Anmeldung ohne HTTPS. Das ist nur für die Entwicklung gedacht: Sonst
gingen die Passwörter lesbar durchs Netz.

### HTTPS

Der Server selbst spricht nur HTTP. Davor gehört ein Proxy mit Zertifikat. Am besten bekommt der
Klassenplaner dort einen eigenen Port, den die Firewall der Schule nicht weiterleitet, hier 8443. Dann
kommt von außen gar nichts an.

Mit Caddy auf demselben Rechner:

```caddyfile
planer.schule.example:8443 {
	reverse_proxy 127.0.0.1:8095 {
		header_up X-Real-IP {remote_host}
	}
}
```

Läuft Caddy selbst in einem Container, heißt das Ziel `klassenplaner:8095`. In der `.env` nimmst du dafür
bei den beiden letzten Zeilen das `#` weg, und der Container von Caddy muss den Port 8443 freigeben. Prüfe dann
von zwei Rechnern aus, welche Adresse in der Absage steht. Ist es beide Male dieselbe, meist `172.…`,
kann Caddy die Rechner nicht unterscheiden, und `ERLAUBTE_NETZE` ließe entweder alle herein oder
niemanden. Dann gehört Caddy direkt auf den Server oder bekommt `network_mode: host`.

Mit nginx:

```nginx
location / {
    proxy_pass http://127.0.0.1:8095;
    proxy_http_version 1.1;
    # Nicht $host: Dem fehlt der Port, und der Server hielte die eigene Seite für eine fremde.
    proxy_set_header Host $http_host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
}
```

### Betrieb

- **Daten:** Im Ordner `DATEN` liegen `rollen.json` und je Jahrgang der Plan, sein Verlauf, bis zu
  drei Pläne von vor einer neuen Liste und die Tagesstände, falls eingeschaltet. Lesen darf ihn nur das Konto, unter dem der Server läuft. Mit
  Docker ist es das Volume `klassenplaner-daten`. Es bleibt bei jeder neuen Fassung erhalten, erst
  `docker compose down -v` löscht es.
- **Sichern und zurückspielen:** Den Ordner zu kopieren genügt, auch im laufenden Betrieb. Die Befehle
  für Docker stehen [unten](#sichern-mit-docker). Zum Zurückspielen den Server anhalten, den Ordner
  ersetzen und den Server starten.
- **Löschen:** „Plan für alle löschen“ im Menü entfernt den Plan, seinen Verlauf und die früheren
  Stände von der Platte. In euren Sicherungen steht er dann noch.
- **Anmeldung:** Sie gilt, bis jemand auf „Abmelden“ klickt oder den Browser beendet, höchstens zwölf
  Stunden. An Rechnern, die mehrere benutzen, gehört das Abmelden dazu.
- **Neustart und Absturz:** Der Plan ist danach wieder da. Alle melden sich in ihrem offenen Fenster neu an
  und machen dort weiter. Was der Server vorher nicht mehr bestätigen konnte, reicht das Fenster dabei nach.
- **Einstellung ändern:** die `.env` anpassen und `docker compose up -d` noch einmal ausführen. Ein
  `restart` genügt nicht, es liest die `.env` nicht neu. Danach melden sich alle neu an.
- **Neue Fassung:** `docker compose pull && docker compose up -d`, ohne Docker die Datei ersetzen und neu
  starten. Mit der nächsten Anmeldung haben sie alle.
- **Protokoll:** Der Server meldet Störungen auf der Konsole, mit Docker zeigt sie `docker compose logs`.
  Namen von Kindern und Anmeldenamen schreibt er nicht dazu.

### Tagesstände

Merkt jemand erst am nächsten Tag, dass gestern etwas schiefgegangen ist, hilft Rückgängig nicht mehr. Mit
`TAGESSTAENDE=14` legt der Server deshalb vor der ersten Änderung eines Tages den Plan so beiseite, wie er am
letzten Arbeitstag war. Im Verlauf steht dann neben diesem Tag „Stand zurückholen“. Nach 14 Tagen löscht der
Server den Stand, auch wenn niemand mehr am Plan arbeitet.

Ab Werk ist das aus: Damit bleiben Daten von Kindern länger liegen, auch von solchen, die jemand aus dem
Plan entfernt hat. Ob und wie lange, entscheidet die Schule, die Frage steht auf dem
[Blatt für den Datenschutz](../docs/datenschutz.md). Wer die Zeile wieder entfernt, löscht mit dem nächsten
Start alle Tagesstände.

Eine Sicherung ersetzen sie nicht, denn sie liegen auf derselben Platte.

### Sichern mit Docker

```sh
docker compose cp klassenplaner:/daten "sicherung-$(date +%F-%H%M)"
```

Darin stehen die Namen der Kinder. Die Sicherung gehört also auf ein geschütztes Laufwerk, und ihr
braucht eine Frist, nach der sie gelöscht wird.

Zurückspielen, der Name in der ersten Zeile ist der Ordner der Sicherung:

```sh
SICHERUNG=sicherung-2027-02-01-1800
docker compose stop
docker run --rm -v klassenplaner-daten:/daten -v "$PWD/$SICHERUNG:/sicherung:ro" alpine sh -c \
  'test -f /sicherung/rollen.json && rm -rf /daten/* && cp -R /sicherung/. /daten && chown -R 65532:65532 /daten'
docker compose start
```
