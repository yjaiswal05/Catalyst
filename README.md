# Catalyst

Catalyst is a CAT practice platform built with Next.js App Router, TypeScript, and Supabase. It supports authenticated question exploration, MCQ/TITA submissions, explanations, bookmarks, practice history, analytics, session timing, and admin question authoring.

## Requirements

- Node.js 22 (see `.nvmrc`) and npm.
- Docker Desktop or Docker Engine for isolated PostgreSQL integration tests.
- Chromium for the anonymous browser regression test.
- A Supabase project and public project URL/publishable key for local app development. Do not use a service-role or secret key in the browser or CI.

## Local setup

```sh
npm ci
npx playwright install chromium
```

Create `.env.local` in the repository root with the Supabase project URL and publishable key:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_YOUR_PUBLIC_KEY
```

Use the project's trusted migration workflow for Supabase setup. Never use the SQL test harness with a Supabase URL or database.

Start the app:

```sh
npm run dev
```

## Quality and test commands

Run individual checks:

```sh
npm run lint
npm run typecheck
npm run build
npm test
npm run test:node
npm run test:sql
npm run test:postgres
```

`npm test` and `npm run test:node` run the same complete Node suite, including anonymous redirect checks and Playwright coverage of the sign-in/signup forms at five viewport sizes, keyboard validation, and safe auth-error messaging. These browser tests do not authenticate student or admin accounts. The runner starts a local production server from the existing build and only permits a loopback browser-test URL. Run `npm run build` first, or use the comprehensive command:

```sh
npm run validate
```

`npm run validate` runs lint, type-check, production build, all Node/browser tests, and all PostgreSQL integration suites in sequence.

For an offline CI-style run without a configured Supabase project, provide dummy build-time values. In PowerShell:

```powershell
$env:NEXT_PUBLIC_SUPABASE_URL = "https://ci.invalid"
$env:NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_ci_dummy_not_a_credential"
npm run validate
```

In a POSIX shell:

```sh
NEXT_PUBLIC_SUPABASE_URL=https://ci.invalid \
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_ci_dummy_not_a_credential \
npm run validate
```

### PostgreSQL test isolation

`npm run test:sql` is an alias for `npm run test:postgres`. Both require Docker, not a local `psql` installation. They start a temporary PostgreSQL 17 container with networking disabled, create a new database for each SQL suite, apply the auth stub and migrations `0001`–`0008` to that disposable database, run the suite, drop the database, and remove the container. PostgreSQL's `dblink` tests still use independent local server sessions inside the container.

Every SQL suite first checks that it is running as the disposable test role in a `catalyst_test_*` database, with the test-runner application name, over a local socket, on PostgreSQL 17. The harness does not accept a database URL or connect to a configured Supabase project. Do not bypass the guard by running test SQL manually against another database. Migrations are read-only inputs to the test harness; the harness never deploys to Supabase.

## GitHub Actions

The `CI` workflow runs on pull requests and pushes to `main`. It uses Node.js 22 from `.nvmrc`, installs with `npm ci`, builds with non-secret dummy Supabase values, and runs lint, TypeScript, production build, Node/browser tests, and the isolated PostgreSQL suite. It starts no Supabase service and uses no project credentials.

CI intentionally excludes live Supabase tests: signup/confirmation email delivery, authenticated student/admin flows against real accounts, production migration deployment, and remote RLS/provider configuration checks require a separately approved Supabase test environment. The SQL integration suites use only the disposable PostgreSQL auth stub.
