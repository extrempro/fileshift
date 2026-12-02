# Sicherheit – Nachweis nach OWASP ASVS 5.0 Level 2

Stand: Etappe 1. Der Nachweis wird mit jeder Etappe erweitert.

| Bereich               | Umsetzung                                                                                                                                                                                                   | Fundstelle                                                                        |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Anmeldung (V6, V10)   | Nur Entra ID (OIDC, Authorization Code mit PKCE, state, nonce); Client-Anmeldung per Zertifikat (private_key_jwt), kein Client-Secret                                                                       | `src/lib/server/auth/entra.ts`, `src/routes/anmelden`, `src/routes/auth/callback` |
| Tenant-Prüfung        | `tid` im ID-Token muss dem konfigurierten Tenant entsprechen                                                                                                                                                | `identityFromClaims`                                                              |
| Sitzungen (V7)        | Zufälliges Token (256 Bit) im Cookie `__Host-…` (HttpOnly, Secure, SameSite=Lax); in der Datenbank nur SHA-256; Abmelden nach 8 h Inaktivität, Höchstdauer 7 Tage; Abmelden löscht die Sitzung serverseitig | `src/lib/server/auth/session.ts`                                                  |
| Rechte (V8)           | Serverseitig je Route: IT-Rollen aus Entra-App-Rollen, Bereichsrollen aus der Datenbank; Freigabe nur durch die verantwortliche Person                                                                      | `src/lib/server/auth/access.ts`, `+layout.server.ts`                              |
| Weiterleitungen       | Nur relative Ziele (`safeReturnTo`), externes Ziel nur Entra                                                                                                                                                | `entra.ts`                                                                        |
| CSRF                  | SvelteKit-Prüfung der Herkunft bei Formularen; Abmelden nur per POST                                                                                                                                        | SvelteKit                                                                         |
| HTTP-Header (V3)      | CSP mit Nonce, `frame-ancestors 'none'`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, COOP; `Cache-Control: no-store` für angemeldete Seiten                                          | `vite.config.ts`, `src/hooks.server.ts`                                           |
| Protokollierung (V16) | Anmeldungen, abgelehnte Anmeldungen, Abmeldungen im Verlauf                                                                                                                                                 | `src/lib/server/audit.ts`                                                         |
| Secrets (V13)         | Zertifikat und Schlüssel als Docker-Secrets, Zugangsdaten nur in `.env`; gitleaks und Trivy in der CI                                                                                                       | `docker-compose.yml`, `.github/workflows/security.yml`                            |
| Container             | Nicht als root, Dateisystem schreibgeschützt, `no-new-privileges`, Port standardmäßig nur auf 127.0.0.1                                                                                                     | `Dockerfile`, `docker-compose.yml`                                                |
| Abhängigkeiten (V15)  | `npm audit`, Trivy (Image und Repo), CodeQL, Semgrep; neue Pakete erst nach 7 Tagen                                                                                                                         | `.github/workflows/`                                                              |

## Offen für spätere Etappen

- Row-Level-Security in PostgreSQL für Bereichsdaten (Etappe 3/4)
- Rechte der Graph-App auf das Minimum reduzieren (Etappe 5)
- Begrenzung von Anfragen (Rate Limiting) für die Anmeldung
