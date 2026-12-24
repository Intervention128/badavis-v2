---
name: deep-cleanup
description: Deep-clean BADAVIS in two rounds, tests first, then code. Each round reviews, reports findings ranked by value, waits for the go, then fixes in the agreed order. Use when the user asks for a cleanup, a code-smell review, or to run "the cleanup procedure" again.
---

# Deep cleanup

Two rounds, always in this order: **tests**, then **code**. Each round has two phases:

1. **Review.** Read and report; change nothing.
2. **Fix.** Only after the user says go, in the order they agree to.

Never start fixing in the same turn as the report. Never commit, branch, or stage on your own: leave every change uncommitted until the user asks for a commit.

Read `CLAUDE.md`, `docs/description.md`, and `docs/architecture.md` first. The ADRs are the yardstick: code that contradicts one is a finding. If the ADR looks wrong instead, report that. `docs/` belongs to the user, so never edit it.

## Round 1: tests (`test/`)

### Review

Read every test file and the helpers (`helpers.ts`, `postbank-file.ts`, `identity-provider.ts`, `global-setup.ts`). For each area, judge:

- **Gaps.** Features, handlers, or security rules with no test, or a test that only checks the happy path. To see what is untested, compare `server/api`, `server/routes`, `server/middleware`, `server/plugins`, `server/utils`, `server/import`, `server/tags`, `server/graphs`, and `shared/` against the tests. Weight highest:
  - **Tenant isolation (ADR-002).** Every table with account data needs tests that other users can neither read nor write it, and that rows of two accounts can't be linked. Also the `SECURITY DEFINER` functions, login, and the session check on `/api`.
  - **Correct numbers (requirement 2.4, ADR-003, ADR-004, ADR-007).** Parsing amounts, balance checks, duplicates, gaps, and sums per month and tag.
- **Useless or redundant tests.** Tests that repeat another test, test the framework, or would pass even if the code were broken.
- **Bloat.** Long hand-written lists that could be derived from the code, such as tables from `server/db/schema.ts`. Also duplicated setup.
- **Structure.**
  - Users, accounts, and wrappers around `withUser` defined per file instead of the shared ones in `test/helpers.ts`.
  - Bank files written by hand instead of with `postbankFile` in `test/postbank-file.ts`.
  - Oversized files.
  - Titles that don't say which rule is tested.
- **Real data.** Test data must be invented. Nothing may come from `docs/CSV-Example.csv`.
- **Bugs a test locks in.** For example, a test that expects a wrong sum or a date shifted by the time zone.

Report the findings grouped like this, with file:line references and a suggested order: gaps → trimming → structure → bug fixes, each bug fix as its own step.

### Fix

- When a new test guards a rule, break the rule briefly, see the test fail, then restore the code. To break a database rule, change it inside the test database only, never in an existing migration.
- After each step, run the affected tests. When moving tests between files, compare the test titles before and after so none get lost.
- Never run two `vitest` processes at once: they share the `badavis_test` database, which every run wipes first.

## Round 2: code

### Review

Start **three reviewers in parallel** (Agent tool, general-purpose, read-only). Each reads its whole area:

1. **Frontend:** `app/` (pages, components, composables, utils, middleware, config, styles).
2. **Server:** `server/api`, `server/routes`, `server/middleware`, `server/plugins`, `server/utils`, `server/import`, `server/tags`, `server/graphs`, and the files directly in `server/`.
3. **Database, shared, and operations:** `server/db` (schema, RLS and query helpers, migrate script; migrations only as needed), `shared/`, plus `db/`, `dev/`, `Dockerfile`, the compose files, and `.github/`.

Point each reviewer to `CLAUDE.md` and the ADRs, and give them these focus points:

1. **Duplicate code.** Pieces used several times that should be a component, composable, util, or helper. They list every occurrence, what differs, and what the shared piece would look like.
2. **Definitions reused beyond their scope.** Things defined for one consumer (a page, a feature folder, a translator) that others use. Nuxt auto-imports `app/components`, `app/composables`, `app/utils`, `server/utils`, and `shared/utils`, so the reviewers grep usages by name, not by import line. Also flag files whose location doesn't match who uses them, and code in `shared/` that only one side uses.
3. **Other smells.** Dead or unused exports (confirmed by grep), inconsistent error handling, conventions, or naming, magic strings, long functions, and untyped strings.
4. **Deviations from the project rules.** In particular:
   - database access outside `useUserTx`, or tables without `account_id`, RLS policies, or tests
   - money that touches a float, or sums that aren't integers
   - bank-specific code outside `server/import/translators`
   - text from users or bank files that ends up in HTML unescaped, such as in chart tooltips
   - h3 helpers instead of `nuxt/server`
   - dependencies that break ADR-000

They must give file:line for every claim, write no speculative findings, and say what they checked and found fine.

Before reporting, check the reviewers' important claims yourself. They miss things and sometimes overstate. Also look for layer violations: the app importing from the server, shared code importing from the app or the server, files importing pages or routes.

Report in this shape:

- **First, findings that change behaviour**, not just code: wrong or unchecked numbers, holes in tenant isolation, inconsistent rules, double submits, errors shown in the wrong place.
- Then the categories above, ranked by value.
- A suggested order: behaviour fixes → big duplicates → structure → polish.

### Fix

Work through the agreed order. After each step, run the affected tests.

- Behaviour changes get a test, and the test must fail without the fix.
- A schema change needs a new migration (`pnpm db:generate`). Never edit one that is already on `main`.
- At the end, run `pnpm lint`, `pnpm typecheck`, and `pnpm test`. If the frontend changed, also check it in a browser.

## Both rounds

- **Changelog.** Never edit `CHANGELOG.md` or a version number: both come from PR titles (`README.md`, "Releases"). Instead, end the final report with a suggested PR title. If the round fixed bugs users could notice, add a `BEGIN_COMMIT_OVERRIDE` block with one `fix: ...` line each.
- **Docs.** Keep `README.md` and `CLAUDE.md` in step when behaviour or structure they describe changes. For `docs/`, only tell the user what no longer matches.
- **Final report.** Summarize what changed, what was verified (tests, lint, typecheck, mutation checks), and anything skipped, with the reason.
