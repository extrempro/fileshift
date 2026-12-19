# --- Bauen ---
FROM node:26.15.1-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

# --- Laufen (Anwendung und Worker aus demselben Image) ---
FROM node:26.15.1-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33
LABEL org.opencontainers.image.source=https://github.com/extrempro/fileshift \
	org.opencontainers.image.description="fileshift" \
	org.opencontainers.image.licenses=MIT
ENV NODE_ENV=production
# Berichte von Migration Manager werden hochgeladen; die Anwendung prüft selbst auf 10 MB je Datei
ENV BODY_SIZE_LIMIT=24M
WORKDIR /app
# samba-client: smbcacls/smbclient zum Auslesen der Berechtigungen (Scanner)
# openldap-clients: ldapsearch für Gruppen aus dem lokalen AD
# apk upgrade: Sicherheitskorrekturen von Alpine, auch wenn das Basis-Image älter ist.
# npm wird zur Laufzeit nicht gebraucht: entfernen (weniger Angriffsfläche).
RUN apk upgrade --no-cache && apk add --no-cache samba-client openldap-clients \
	&& rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx
COPY --from=build --chown=node:node /app/build ./build
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/package.json ./package.json
# Migrationen, werden beim Start eingespielt
COPY --from=build --chown=node:node /app/drizzle ./drizzle
# Worker läuft direkt aus dem Quelltext (Node Type Stripping)
COPY --from=build --chown=node:node /app/src/lib ./src/lib
COPY --from=build --chown=node:node /app/src/worker ./src/worker
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
	CMD wget -qO- http://127.0.0.1:3000/health || exit 1
CMD ["node", "build"]
