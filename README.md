# PeopleFlow

React 19 and Next.js App Router application with Next.js API handlers and Neon PostgreSQL persistence.

## Run locally

Use Node 22.13 or later within the 22.x major, matching package.json's engines requirement. The major is bounded so hosted builds do not silently move to a different runtime. Copy .env.example to .env.local and set DATABASE_URL. Run npm ci, then npm run dev, and open http://localhost:3000. Run npm run build and npm start to preview a production build.

Windows static generation uses one worker. The build launcher serializes recursive directory creation inside Windows build workers to avoid intermittent segment-output mkdir races. File permission errors still fail the build. Linux deployments keep Next's normal filesystem behavior and build parallelism.

## Configuration

DATABASE_URL stays server-side. Microsoft Entra sign-in requires MICROSOFT_CLIENT_ID, MICROSOFT_CLIENT_SECRET, MICROSOFT_TENANT_ID, and MICROSOFT_REDIRECT_URI. A dedicated tenant is required. ENABLE_DEMO_ADMIN controls the shared evaluation account; set it to false before production.

Password accounts use salted scrypt hashes and database-backed sessions. Owners and assigned members see shared projects; viewers are read-only.

Users can register at `/signup` using their full name, email, and a password of at least 12 characters. Registration creates a member account; it does not grant project access. An administrator can change its team/role and share the appropriate projects.

When `ENABLE_DEMO_ADMIN` is enabled, initialization also creates `manager@pmp.com` (password `Manager!Demo2026`) and `employee@pmp.com` (password `Member!Demo2026`). These evaluation accounts have manager and member roles respectively and initially have no shared projects. Seed logic never resets an existing account or its permissions. Setting `ENABLE_DEMO_ADMIN=false` blocks all three shared demo logins and their existing sessions. Disable them before using real production data.

## Delivery features

See [in-app guidance](docs/user-guidance.md) for the searchable help library, contextual instructions and private first-day checklists.

See [import, reuse and favorite projects](docs/work-reuse.md) for CSV column mapping, atomic imports, task copies and personal shortcuts.

See [calendar and delivery attention](docs/scheduling.md) for monthly scheduling, timeline bars, an actionable agenda, and saved project attention filters.

See [work hierarchy](docs/work-hierarchy.md) for epics, stories, tasks, assigned subtasks, hours worked, and private assignment notifications.

See [the project delivery guide](docs/delivery-guide.md) for bulk actions, configurable workflows, modules, versioned documents, project analytics, and keyboard shortcuts.

See [backend operations](docs/backend-operations.md) for assignment notifications, quiet hours, recurring schedules, reminder jobs, CRON_SECRET setup, and Microsoft provider readiness.

See [task experience](docs/task-experience.md) for recurring schedule management, actionable notifications, dependencies, database-backed file uploads, change history, and edit-conflict recovery.

See [platform administration](docs/platform-administration.md) for executable automations, request forms and triage, project templates, goals and roadmap, weekly capacity, invitations, and account recovery.

Schema initialization is versioned in lib/db.ts. Delivery migrations use an advisory lock and transaction. PostgreSQL normalizes workflow categories and completion flags so older task controls remain compatible.

## Verification

Run `npm run test:regression`, then `npm run build`.

Set `PEOPLEFLOW_TEST_DATABASE_URL` to a disposable localhost PostgreSQL database, then run `npm run test:database`. The ten integration suites create synthetic records and exercise migrations, rollback, concurrent writes, access rules, revisions, account lifecycle, automation processing, demo login, signup, and persistence. The test driver is installed by `npm ci`; no separate runtime folder is required.

`npm run test:e2e` uses Playwright Chromium with the actual production Next server and a localhost-only SQL adapter. Build first and install the browser with `npx playwright install chromium`. This test server uses only the disposable database and disables outbound account emails. The GitHub verification workflow runs these checks and retains browser failure artifacts. A local pass does not establish that the hosted workflow or production deployment has passed.

## Deployment

The connected Vercel projects deploy GitHub main automatically. Push completed changes as one reviewed batch after approval.
