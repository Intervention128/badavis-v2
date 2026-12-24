# BADAVIS

Bank account analyser: Nuxt 4 (full stack), PostgreSQL, Drizzle, Nuxt UI. Read `docs/description.md` and `docs/architecture.md` first.

## Rules
- `docs/` is owned by the user: never edit it and never draft ADR text for them to paste. Point out mistakes in it instead.
- Money is integer cents (ADR-004). Parse amounts from strings, never through floats; sum in the database or on integers.
- Tenant = bank account (ADR-002). Every table with account data needs `account_id` and an RLS policy using `isMemberOf()` from `server/db/schema.ts`, plus test data for Alice in `test/rls.test.ts`, which checks every table.
- API code accesses the database only through `useUserTx(event, tx => ...)`. SECURITY DEFINER functions are exceptions: keep them tiny and explain them in the migration.
- API handlers for one bank account start with `requireAccount()` (`server/db/accounts.ts`). Mistakes the user can fix are a `UserError` (`server/errors.ts`).
- The app calls the API through `api()` and `useApi()`, not `$fetch` and `useFetch`.
- Server code uses the `nuxt/server` API (`defineHandler`, `getRequestURL`, ...) with explicit imports, not the older h3 helpers.
- Dependencies: pinned versions, well-maintained packages only (a team rather than one person where there is a choice), no install scripts unless listed in `pnpm-workspace.yaml` with a reason (ADR-000).
- Roles: `postgres` (superuser, db container only), `badavis_owner` (non-superuser, owns tables, runs migrations), `badavis_app` (the app, subject to RLS).
- PR titles follow `feat: ...` / `fix: ...` (list in README.md, "Releases"): version and changelog come from them. Never edit `CHANGELOG.md`, `.release-please-manifest.json` or the version in `package.json` and `compose.yaml`.
- Migrations: `pnpm db:generate` after schema changes; custom SQL via `pnpm drizzle-kit generate --custom --name=...`. Never `drizzle-kit push`.

## Verify before finishing
`pnpm lint && pnpm typecheck && pnpm test` (dev database from `compose.dev.yaml` must run; tests use the separate `badavis_test` database). Database tests use `test/helpers.ts`; `test/api.test.ts` builds the app and tests it over HTTP. For quick runs: `pnpm vitest run test/tags`.
`.env` may not be read: to run things with the dev values, `set -a; . ./.env.development.example; set +a` first.
