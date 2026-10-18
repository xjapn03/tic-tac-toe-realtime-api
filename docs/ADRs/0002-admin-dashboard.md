# ADR 0002: Admin dashboard access and metrics

## Status
Accepted

## Context
Optional requirement #13 ([T-18]) asks for an in-app, real-time administrator
dashboard: connected users, active games, connection statistics and recent
errors. The backend already keeps the needed state in memory
(`users.service` presence registry, `game.service` active games, the internal
`eventBus`) and logs every request/error through winston, which feeds an
external Prometheus/Loki/Grafana stack.

Two questions had to be answered:
1. How to identify an admin (the issue offered a `User.isAdmin` DB flag **or** an
   `ADMIN_USERNAMES` env allowlist).
2. How to deliver live data to the panel without duplicating in-memory state.

## Decision
1. **Admin identity = `ADMIN_USERNAMES` allowlist (env), not a DB flag.**
   A username is an admin when it appears in the comma-separated list. The same
   check guards REST (`requireAdmin`) and WebSocket (`admin:subscribe`). The
   derived `isAdmin` is exposed on auth responses so the UI can hide/guard the
   route, but the server always re-validates.
2. **In-memory metrics service, single source of truth.** `admin.service.js`
   reads `users.service`/`game.service` (overridable for tests) instead of
   keeping a second copy of presence or game state. Connection counters, a
   sliding event-rate window and a bounded recent-errors ring buffer live in the
   service; the REST endpoint returns a snapshot and `admin:metrics` streams it.
3. **The panel complements, never replaces, the external stack.** Counters are
   process-local and reset on restart; long-term history stays in Loki/Prometheus.

## Consequences
- No schema change or migration, and admin access can be changed with an env
  update + restart (no data migration to grant/revoke).
- A mistaken/empty `ADMIN_USERNAMES` simply means nobody is an admin (fail-closed).
- Multi-instance deployments would each show only their own process metrics; this
  is acceptable for the capstone (single backend instance) and is documented.
- Metrics are best-effort: a failure to build a snapshot is logged, never thrown,
  so the admin panel can never break gameplay.
