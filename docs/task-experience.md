# Recurring work, inbox actions, and task context

## Recurring work

Open Projects, choose a project, then select Recurring work. Create a daily, weekly, or monthly schedule with an owner, first due date, optional end date, priority, module, description, and labels. Dates use the UTC calendar. Monthly occurrences retain the original day where possible and use the last available day in shorter months.

Edit, pause, resume, and archive controls appear for the schedule creator, project owner, and managers with project access. Viewers can inspect schedules and generated work. After generation starts, changing the frequency or first date requires a new schedule; pause the old schedule first. Archiving retains generated tasks. Unsaved schedule drafts warn before a project switch.

Administrators can run due work manually after an in-app confirmation. Automatic generation requires Vercel CRON_SECRET and the daily job described in backend-operations.md. A configured secret indicates readiness, not proof of successful future cron execution. Schedule checks and generated occurrences are shown in the project.

## Notification inbox

The workspace header has an inbox with unread counts, All/Unread filters, pagination, read/unread controls, and bulk marking of delivered notifications. Open work item retrieves the current task, including subsequent title changes. Open project respects project membership and unsaved-project-content warnings.

Complete work item changes its current status to Done, using the same task API and role restrictions as the board. Snooze offers 15 minutes, 1 hour, or 1 day. The notification is stored with a future delivery time, leaves the delivered inbox, and becomes unread when due. Quiet hours can postpone that delivery further. Email delivery is not enabled by this feature.

## Task details

Open a work item from a board, list, generated occurrence, My work, or notification.

- Dependencies show unfinished prerequisites and the work depending on this item. Links stay within a project; circular chains, including simultaneous inverse links, are rejected. Dependencies are advisory and do not prohibit status changes.
- Files up to 2 MiB are stored as bytes in PostgreSQL. Download checks task access and forces attachment delivery. Larger files should use a reference link. Reference URLs must use HTTPS without embedded credentials; the server does not fetch those links.
- Change history records task fields, prerequisite links, and attachment additions/removals from the point tracking is enabled. Earlier actions are not reconstructed. It shows the actor where available and field values before and after edits.
- Task edits carry the revision loaded by the dialog. A stale save is rejected instead of overwriting another edit. Draft text remains available to copy; Reload latest task asks before discarding it.

Viewers have read-only task context. An unrelated account cannot retrieve dependencies, files, history, or generated occurrences. Personal General tasks retain owner-only access. Database migrations preserve existing attachment links and work.

## Verification

Run npm run build and the regression scripts. The PostgreSQL integration suites use synthetic data in a disposable localhost database:

```powershell
$env:PEOPLEFLOW_TEST_DATABASE_URL='postgresql://peopleflow_test@127.0.0.1:55439/postgres'
node scripts/planning-postgres-integration.cjs
node scripts/operations-postgres-integration.cjs
node scripts/task-experience-postgres-integration.cjs
```

Install pg in ../qa-runtime or point PEOPLEFLOW_TEST_PG_MODULE at an existing pg package, as described in README.md. Never target a production database with these test scripts.
