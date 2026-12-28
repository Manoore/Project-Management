# PlanAscend

A board-based work management platform: workspaces, boards with groups and item rows,
typed columns, four views, an item panel with updates, dashboards and simple automations.

## Features

- **Workspaces and boards.** Each workspace holds boards and dashboards. New installs get a sample "Product launch" board and a "Launch overview" dashboard.
- **Groups and items.** Color-coded, collapsible groups. Add, rename, drag to reorder or move items between groups, select several to move or delete them in bulk, export CSV.
- **Column types.** Status and Priority (editable colored labels), Person (multiple people), Date, Timeline (start and end), Text, Numbers (with a unit), Checkbox. Add, rename, reorder, resize, sort and delete columns. Each group footer summarizes its columns (status mix, number sums, date ranges, people).
- **Views.** Table, Kanban (lanes by any status or priority column, drag cards to change it), Calendar (month grid, drag to reschedule, add on a day), Timeline (Gantt bars, drag to move, drag ends to resize, color by group or status).
- **Item panel.** Updates thread, every field editable, and an activity log of all changes.
- **Automations.** "When … then …" recipes: when an item is created, a status changes (to a label or to anything), or a person is assigned; then set a status, move to a group, notify people, assign someone, or set a date to today.
- **Notifications and My tasks.** People are notified when assigned, when an update is posted on their items, and by automations. My tasks shows your week, and every task and subtask assigned to you, past, current and future. My team gives managers the same for the people who report to them.
- **Dashboards.** Numbers, bar and pie charts, a progress battery, team workload, and overdue or upcoming item lists, across any set of boards.
- **Filters.** Search, person filter and status filter on every view.

## Run locally

Node 22.13 or later within 22.x.

```bash
cp .env.example .env.local   # set DATABASE_URL to a PostgreSQL database
npm ci
npm run dev                  # http://localhost:3000, then create an account
```

Tables are created automatically on first request. They all use a `wm_` prefix, so the app can share a database with older data without touching it.

## Tests

`npm run typecheck`, then `npm run build`, then with a disposable database in `DATABASE_URL`:

```bash
npx playwright install chromium
npm run test:e2e
```

The browser tests sign up two users and cover the table, automations, the item panel, columns, all four views, kanban drag, assignment notifications and dashboards. CI runs the same steps against a Postgres service.

## Stack

Next.js 16 (App Router, route handlers), React 19, TypeScript, PostgreSQL through `pg`, plain CSS. Accounts use email and password with scrypt hashes and database sessions in an httpOnly cookie. Every signed-in user can see every workspace; there are no per-board permissions yet.
