# Die Serverfassung als Image. Anleitung: server/README.md

# Gebaut wird auf der Bauart des eigenen Rechners und für die des Ziels: So entsteht auf einem Mac mit
# Apple-Chip ohne Umweg ein Image für einen gewöhnlichen Server.
FROM --platform=$BUILDPLATFORM golang:1.27.5-alpine@sha256:8a75a689dd0c842764e6df05ff6d8a06fd2c2824f3668352f747bef28e6b39fa AS go

FROM --platform=$BUILDPLATFORM node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS bau
# Schon die Oberfläche braucht Go: vite.config.ts fragt es nach den Lizenztexten der Serverpakete.
COPY --from=go /usr/local/go /usr/local/go
ENV PATH=/usr/local/go/bin:$PATH GOTOOLCHAIN=local CGO_ENABLED=0
WORKDIR /bau
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY server/go.mod server/go.sum server/
RUN go -C server mod download
COPY . .
RUN npm run build:server
ARG TARGETOS TARGETARCH
RUN GOOS=$TARGETOS GOARCH=$TARGETARCH go -C server build -trimpath -ldflags="-s -w" -o /ziel/klassenplaner-server . \
    && mkdir -m 700 /ziel/daten

# Nur das Programm, ohne Shell, unter einem Konto ohne Rechte.
FROM gcr.io/distroless/static-debian13:nonroot@sha256:8ce6dd87e9823c5b48dcfb2c8604714ccb351ce59607327bcc4957448da279b5
LABEL org.opencontainers.image.title="Klassenplaner Pro" \
      org.opencontainers.image.source="https://github.com/uuuxy/Klassenplaner-Pro" \
      org.opencontainers.image.licenses="EUPL-1.2"
# Der leere Ordner gehört ins Image: Von ihm übernimmt Docker beim ersten Start den Besitzer für das
# Volume. Sonst gehörte es root, und der Server könnte keinen Plan schreiben.
COPY --from=bau --chown=65532:65532 /ziel/ /
ENV DATEN=/daten
VOLUME /daten
EXPOSE 8095
USER 65532:65532
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 CMD ["/klassenplaner-server", "-gesund"]
ENTRYPOINT ["/klassenplaner-server"]
