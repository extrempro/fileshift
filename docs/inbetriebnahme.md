# Inbetriebnahme

Alle Werte in dieser Anleitung sind Beispiele (`example.com`, Platzhalter-GUIDs).

## 1. App-Registrierung in Entra

1. **Neue App-Registrierung** „fileshift“, nur Konten dieses Verzeichnisses.
2. **Umleitungs-URI (Web):** `https://fileshift.example.com/auth/callback`
3. **Zertifikat** hochladen (Zertifikate & Geheimnisse → Zertifikate). Kein Client-Secret anlegen.
   Beispiel für ein selbst signiertes Zertifikat (2 Jahre):
   ```bash
   openssl req -x509 -newkey rsa:3072 -sha256 -days 730 -nodes \
     -keyout entra.key -out entra.crt -subj "/CN=fileshift"
   ```
   `entra.crt` in Entra hochladen. Beide Dateien nach `./secrets/` auf dem Docker-Host legen
   (`chmod 600`, gehören nicht ins Repo). Der Schlüssel muss PKCS#8 sein (Kopfzeile `BEGIN PRIVATE KEY`).
4. **App-Rollen** anlegen (App-Rollen → Rolle erstellen, zulässige Mitglieder: Benutzer/Gruppen):
   | Anzeigename   | Wert            |
   | ------------- | --------------- |
   | IT-Verwaltung | `IT.Verwaltung` |
   | IT-Lesen      | `IT.Lesen`      |
5. **Unternehmensanwendung** → Benutzer und Gruppen: IT-Personen bzw. eine Gruppe den Rollen zuweisen.
   „Zuweisung erforderlich“ bleibt **aus**: Verantwortliche der Bereiche haben keine App-Rolle,
   fileshift entscheidet selbst, wer etwas zu tun hat.
6. **Token-Konfiguration:** nichts nötig; die Rollen stehen automatisch im ID-Token.

Weitere Graph-Berechtigungen (Abschnitt 13 der Spezifikation) kommen mit den späteren Etappen dazu.

## 2. Docker-Host

```bash
mkdir fileshift && cd fileshift
# docker-compose.yml und .env.example aus dem Repo holen
cp .env.example .env    # Werte setzen
mkdir secrets && cp /pfad/entra.crt /pfad/entra.key secrets/ && chmod 600 secrets/*
docker compose up -d
```

- `BIND` und `PORT` legen fest, auf welcher Adresse des Hosts fileshift lauscht (Standard `127.0.0.1:3000`).
- `ORIGIN` muss die Adresse sein, unter der fileshift im Browser aufgerufen wird.
- Migrationen spielt die Anwendung beim Start ein.
- Zustand: `GET /health` antwortet `{"status":"ok"}`, wenn Anwendung und Datenbank erreichbar sind.

## 3. Freigaben der NAS (ab Etappe 2)

Mit `docker-compose.nas.yml` werden die Quellen nur lesend und die Sonderdaten-Freigabe lesend und schreibend eingebunden. Dienstkonten und Rechte: Spezifikation, Abschnitt 4.
