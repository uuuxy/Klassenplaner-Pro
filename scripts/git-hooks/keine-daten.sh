#!/bin/sh
# Liest Dateipfade von stdin und bricht ab, wenn eine Datei Schülerdaten tragen könnte; das
# Repository ist öffentlich. Erlaubt ist nur, was das Programm selbst führt. Eine Liste verbotener
# Formate hätte immer Lücken: Ein Abzug kann auch HTML, JSON, PDF oder ein Bild sein.
#
#   keine-daten.sh           die vorgemerkten Dateien (pre-commit)
#   keine-daten.sh COMMIT    die Dateien dieses Commits (pre-push und GitHub)

stand=${1:-}
groesste=524288 # Bytes; die größte geführte Datei ist eine Anleitung mit rund 270 KB
hoechstens=60   # Zeilen mit fünf oder mehr Semikolons; die Tests kommen auf 31

bekannte_datei() {
	case "$1" in
	*.ts | *.mjs | *.js | *.svelte | *.css | *.go | *.md | *.yml | *.yaml) return 0 ;;
	# Bei diesen Formaten zählt jeder Name einzeln: Eine gesicherte Planung ist JSON, ein Ausdruck
	# ist HTML oder PDF, und ein Bildschirmfoto zeigt Namen.
	package.json | package-lock.json | tsconfig.json | tsconfig.app.json | tsconfig.node.json) return 0 ;;
	.vscode/extensions.json | index.html | gemeinsam.html) return 0 ;;
	server/go.mod | server/go.sum | server/oberflaeche/.gitkeep) return 0 ;;
	src/assets/material-symbols-subset.woff2) return 0 ;;
	docs/bedienungsanleitung_icons.pdf | docs/datenschutz.pdf | 'docs/prinzipien der klasseneinteilung.pdf') return 0 ;;
	scripts/git-hooks/pre-commit | scripts/git-hooks/pre-push | scripts/git-hooks/commit-msg) return 0 ;;
	scripts/git-hooks/keine-daten.sh | scripts/git-hooks/nie-oeffentlich.pl) return 0 ;;
	.gitignore | license | dockerfile | .dockerignore | .env.example) return 0 ;;
	esac
	return 1
}

fund=0
melde() {
	[ "$fund" = 0 ] && echo "✗ Schülerdaten gehören nicht ins Repository (öffentlich auf GitHub):" >&2
	fund=1
	echo "    $1: $2" >&2
}

while IFS= read -r pfad; do
	[ -n "$pfad" ] || continue
	klein=$(printf '%s' "$pfad" | LC_ALL=C tr '[:upper:]' '[:lower:]')
	if ! bekannte_datei "$klein"; then
		melde "$pfad" "diese Datei führt das Programm nicht; ist sie harmlos, in keine-daten.sh aufnehmen"
	elif ! bytes=$(git cat-file -s "$stand:$pfad" 2>/dev/null); then
		melde "$pfad" "Inhalt nicht lesbar"
	elif [ "$bytes" -gt "$groesste" ]; then
		melde "$pfad" "$bytes Bytes, erlaubt sind $groesste"
	elif [ "$(git cat-file blob "$stand:$pfad" | LC_ALL=C grep -acE '(;[^;]*){5}')" -gt "$hoechstens" ]; then
		melde "$pfad" "sieht nach einer eingefügten Schülerliste aus"
	fi
done
exit "$fund"
