# In-app guidance

Open **Help & getting started** in the workspace sidebar. **? Help** in the top toolbar opens the guide for the current screen. A compact disclosure inside work-item details explains hierarchy, saved edits, subtasks and effort without leaving a draft.

The searchable library includes 48 guides covering every navigation section and its exposed workflows: account access, daily work, project views and planning, hierarchy, task collaboration, CSV imports, duplication, favorites, calendar, requests, attendance, capacity, goals, ideas, administration, notifications and reports. Each guide states its purpose, permissions, prerequisites, steps, expected result, visibility and common questions, with related topics and an Open feature action.

The first-day path changes for viewers, members, managers and administrators. **Mark guide reviewed** saves personal learning progress to PostgreSQL through `/api/help-progress`; it does not complete real work or grant permissions. Read-only viewers can save this personal preference. Account isolation and origin checks apply. Reload progress retries a failed request; the UI never claims a failed save succeeded.

Guidance describes limitations too: Microsoft requires configuration, focus mode is not a task timer, attendance differs from effort logs, anonymous ideas retain an internal account association, task-hour edits belong to their author, archived projects have no self-service restore, and project membership currently requires the administration API rather than a self-service sharing screen. Notification email/digests remain deferred.

Maintain `lib/help-content.ts` alongside feature changes. Regression checks enforce unique identifiers, complete article fields, valid related links, role paths, contextual lookup, search, and coverage of every workspace navigation screen. PostgreSQL integration checks verify personal persistence, viewer access, idempotency, input/origin protection and account isolation. Browser coverage exercises contextual help, search, saved review progress and feature navigation.
