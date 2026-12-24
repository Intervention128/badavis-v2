# BADAVIS

See the [description](docs/description.md) and the [architecture decision records](docs/architecture.md) for further details.

## Development setup

Requirements: Node 26, pnpm 12, Docker.

```sh
cp .env.development.example .env
docker compose -f compose.dev.yaml up -d   # PostgreSQL + Dex (local identity provider)
pnpm install
pnpm db:migrate
pnpm dev                                   # http://localhost:3000
```

Sign in as `dev@badavis.local` / `password`. That account only exists in the local Dex.

| Command | What it does |
|---|---|
| `pnpm dev` | Dev server with hot reload |
| `pnpm lint` / `pnpm typecheck` | ESLint / TypeScript |
| `pnpm test` | Tests, including the row-level security tests. Uses the separate `badavis_test` database, which is wiped first |
| `pnpm db:generate` | Write a SQL migration after changing `server/db/schema.ts` |
| `pnpm db:migrate` | Apply migrations as the database owner |

## Releases

Pull requests are squashed on merge, so their **title** decides the version and the changelog:

| Title | Effect |
|---|---|
| `feat: ...` | New feature: `0.1.0` → `0.2.0` |
| `fix: ...`, `perf: ...`, `revert: ...`, `deps: ...` | Smaller change: `0.1.0` → `0.1.1` |
| `docs: ...`, `refactor: ...`, `test: ...`, `ci: ...`, `chore: ...` | No release, not in the changelog |
| `feat!: ...` | Breaking change: `0.1.0` → `0.2.0`, from `1.0.0` on `1.0.0` → `2.0.0` |

After every merge, a release PR with the next version and its changelog is created or updated.
Its checks have to be started by hand (*Approve workflows to run*). Merging it creates the GitHub release and publishes the Docker image
`ghcr.io/intervention128/badavis-v2`. `CHANGELOG.md` and the version in `package.json` and
`compose.yaml` are maintained this way; don't edit them by hand.

To list several changes for one PR, put them into its description (before or after merging):

```
BEGIN_COMMIT_OVERRIDE
feat: import CSV files
fix: month boundary
END_COMMIT_OVERRIDE
```

Set up once on GitHub:

- *Settings → General → Pull Requests*: allow only squash merging, with the default commit
  message "Pull request title". Otherwise, GitHub uses the commit's own title for a pull request
  with a single commit, and the release misses it.
- *Settings → Actions → General → Allow GitHub Actions to create and approve pull requests*
- After the first release: the image starts out private, even if the repository is public. Open
  the package and choose *Package settings → Change visibility → Public*. Until then, servers
  need `docker login ghcr.io` with a personal access token (classic) that only has the
  `read:packages` scope.

## Production setup

1. At your identity provider (e.g. Authentik), create an OAuth2/OpenID client with
   redirect URI `https://<your-host>/auth/callback` and scopes `openid profile email offline_access`.
   BADAVIS uses `offline_access` to ask every five minutes whether the user may still sign in. In
   Authentik, add it to the provider's selected scopes, it is not there by default. Without it,
   nobody can sign in.
   If the provider's certificate comes from a private CA, put that CA's certificate (PEM text) into
   `EXTRA_CA_CERTS`; in Coolify, mark the variable as multi-line.
2. Get the whole folder (the database needs `db/init/` on its first start), configure and start:

   ```sh
   git clone https://github.com/Intervention128/badavis-v2.git && cd badavis-v2
   cp .env.example .env   # then replace every CHANGE_ME
   docker compose up -d
   ```

If the very first start was interrupted or `db/init/` was missing, `migrate` cannot sign in to the
database. Start over with `docker compose down --volumes`, which **deletes the database**, so only do
this while there is no data yet.

To build the image yourself instead:
`docker compose -f compose.yaml -f compose.build.yaml up -d --build`

### Database roles

| Role | Used by | Can |
|---|---|---|
| `postgres` | only inside the `db` container, on the very first start | everything (superuser) |
| `badavis_owner` | the `migrate` service | own the tables, run migrations, manage `badavis_app` |
| `badavis_app` | the app | read and write rows, filtered by row-level security |

On the first start of an empty volume, `db/init/01-owner-role.sh` creates `badavis_owner`.
After that, the passwords of `postgres` and `badavis_owner` are stored in the database:
changing them in `.env` alone has no effect. `DB_APP_PASSWORD` is reapplied on every start.

To change a password later:

| Password | How |
|---|---|
| `DB_APP_PASSWORD` | Change it in `.env`, then `docker compose up -d`. |
| `DB_OWNER_PASSWORD`, `POSTGRES_PASSWORD` | Open `docker compose exec db psql -U postgres` (no password needed inside the container), run `\password badavis_owner` or `\password postgres` and type the new one. Then update `.env` to match and run `docker compose up -d`. |

On every start, the `migrate` service applies migrations, then exits; the app only starts
after it succeeded. Backups of the `db-data` volume are not part of this setup.

## License

[AGPL-3.0](LICENSE)
