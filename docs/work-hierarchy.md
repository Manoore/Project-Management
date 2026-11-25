# Work hierarchy and assignment notifications

Work types describe what an item represents. Workflow columns describe its progress. Keep To do, In progress, Review, and Done as columns, and choose a type when creating work.

| Type | Purpose | Example |
| --- | --- | --- |
| Epic | Groups a larger initiative | Improve employee onboarding |
| Story | Describes an outcome to deliver | A new employee can finish the first-day checklist |
| Task | Describes a piece of work | Prepare the onboarding guide |
| Subtask | An assigned step inside a story or task | Verify the welcome screen |

The project hierarchy is Epic → Story → Task → Subtask. A story chooses its parent epic; a task chooses its parent story. Direct task-to-epic links and cross-project links are rejected. Personal tasks remain standalone.

## Create and find work

In Projects, select Hierarchy next to Board and List. Expand an epic to see its stories, expand a story to see its tasks, and expand a task to see its subtasks. Add story under this epic and Add task under this story fill in the correct parent automatically. The board form also requires the corresponding parent for new stories and tasks.

Use Work type, Epic, and Story filters to focus the board. Saved views retain these filters. Opening work item details shows the parent story/epic links and immediate children. Each level retains its own assignee, priority, and workflow status.

The expandable definition guide appears beside the board controls and in work item details. It defines each level with a complete onboarding example. Types describe the work; To do, In progress, Review, and Done describe progress.

Older standalone work remains visible in Unplanned work so it can be organized deliberately. Existing tasks previously linked directly to an epic receive a containing delivery story. Older checklists under epics or stories move into containing tasks; their IDs, assignments, logged time, and notification targets are preserved. Migration is idempotent.

## Create and assign subtasks

Choose + Subtask on a task card, or expand the task in Hierarchy and select Add subtask. Enter a title and choose an active project member. Subtasks can be edited, reassigned, completed, or reopened. They belong inside tasks rather than directly inside stories or epics. Completing subtasks does not automatically mark the parent Done.

## In-app notifications

New task and subtask assignments notify the assignee in their personal inbox. Reassigning to the same person again does not create another assignment notice. Reassigning to a different person suppresses the previous unread assignment. Project sharing and current ownership determine visibility.

Open subtask takes the recipient to its parent work item and highlights the exact subtask. Subtask assignment notices never offer a shortcut that completes the entire parent. Notification preferences and quiet hours apply. Delivery polls in the app; it is not a live push connection.

Assignment and notification writes commit together. A notification-write failure rolls back the associated assignment instead of leaving an unnotified change. All records are stored in PostgreSQL. Email notifications remain deferred.

## Verification

`scripts/hierarchy-postgres-integration.cjs` exercises type and parent validation, cross-project isolation, concurrent epic conversion/child creation, subtask assignment and counts, private notifications, deduplication, reassignment, viewer restrictions, and rollback. It requires the same disposable localhost PostgreSQL setup as the other database suites.

## Hours worked

Work item details includes Hours worked. Select the item itself or a subtask, enter a work date, hours and additional minutes, and an optional note. A subtask also has a Log time action. Entries record the signed-in person rather than accepting an author from the form.

Cards show total worked time. Task and story totals include their own subtasks once. Story totals include their tasks and subtasks once. Epic totals include their stories, tasks, and subtasks once, together with any direct time entries at each level. Estimated effort, actual worked time, and attendance are separate records.

Only an entry's author can edit or remove it, subject to current project access and viewer restrictions. Changes require the current revision. Removal stops counting the entry while retaining its audit history. Repeated saves use a unique key to prevent duplicate entries. Concurrent writes cannot exceed 24 hours for a person on one work date; future dates and cross-task subtask links are rejected.

The UI shows current-task entries; a parent's child-work total can be inspected by opening the individual linked work item. All time entries, edits, and retained removal records persist in PostgreSQL.

`scripts/work-logs-postgres-integration.cjs` checks time-entry ownership, date and duration validation, duplicate saves, rollups, revision conflicts, removal history, and concurrent daily limits.
