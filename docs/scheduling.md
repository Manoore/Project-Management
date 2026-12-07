# Calendar and delivery attention

Calendar & timeline reads the same access-controlled task records as project boards. Dates, edits and logged time remain in PostgreSQL through the existing task and work-log APIs; the calendar does not maintain a second copy of task data.

## Calendar, timeline and agenda

Month displays work on its deadline, or on its start date when no deadline exists. Timeline shows inclusive start-to-due bars, including work that begins before or ends after the selected month. A single date is a one-day bar. Agenda lists the selected month's work by deadline. Open any task or bar to edit it using the existing work-item dialog.

Choose Previous, Next or Today to change the month. Filter by accessible project, assigned person, work type or title/identifier. Completed work is hidden by default. Undated items remain available in the expandable unscheduled section; add dates in the task dialog to place them on the calendar. Failed loading shows an error and retry action rather than a false empty state.

Attention cards open an agenda of matching work across all dates, respecting the current project, owner, search and work-type filters. Return to selected month clears that attention filter. Counts describe open Tasks and Requests; Epics and Stories are excluded so hierarchy containers are not counted as additional delivery tasks.

## Project attention filters

Projects > Work includes clickable counts for open work, overdue work, deadlines from today through seven days ahead, missing deadlines, missing effort estimates, and open work whose recorded hours exceed its estimate. These compose with the existing board/list/hierarchy filters and can be saved in a project view. Reset filters clears them.

Dates use the viewer's local calendar day. Start-only work has no deadline, and remains in No deadline. A missing or zero effort estimate appears in No estimate. Logged time equal to an estimate does not count as an overrun. Completed work is excluded even when a legacy record has an inconsistent status flag.

## Reference review

Plane Community v1.5.1 was cloned separately to inspect the current upstream product structure. Its work views, filtering, scheduling and effort concepts informed this review; PeopleFlow retains its Next.js/React application and Neon backend. This batch implements new scheduling and attention interfaces in PeopleFlow and does not embed Plane source or replace the application with a Plane deployment.

Reference: https://github.com/makeplane/plane/tree/v1.5.1 (commit cefbcbce836f3b7519d09dd147baa125647d9a86).
