# Import, duplicate and favorite work

These workflows use the current Next.js API and PostgreSQL database. They add no external service requirements. The existing calendar and delivery-attention improvements remain part of the local batch.

## CSV import

Open Projects, choose a project and select Import CSV. Select an existing Story and a default assignee. Upload a CSV or paste its contents, then match the source columns to PeopleFlow fields. The preview validates each row before the Import button becomes available. A downloadable example provides the supported format.

Imports support up to 200 Tasks or Requests under one Story. Title is required. Optional fields include exact assignee name, priority, reporting status, description, start and due dates, estimated minutes, and semicolon-separated labels. Dates use YYYY-MM-DD; estimates use nonnegative whole minutes. The story must belong to an Epic in the same project. Create Epics and Stories first, or split a CSV into one file per destination Story.

Previewing saves nothing. Importing writes the tasks, activity, normal delivery history and assignment notices in a database transaction. Any invalid assignee, parent, workflow stage or failed audit write rolls back the entire import. A stable per-request key makes an unchanged retry return the original references, including concurrent retries. Changing the CSV, mapping or destination starts a new request. Identical rows within a file are treated as deliberately separate work items.

The destination and new references appear in the success message. Existing project filters can hide imported rows; reset filters to see all work. Imports use default workflow stages for the supplied reporting categories. Managers can rename those stages without breaking imports.

## Task duplication

Open a Task or Request that belongs to a Story, then select Duplicate work item. Choose a new title and whether to copy subtasks. The new item stays under the same Story and Epic and is assigned to the person creating it. It starts in To do with no dates. It retains the description, priority, labels and estimate. Copied subtasks start incomplete and are assigned to the creator.

Comments, files, dependency links, recurring schedules, watchers, custom metadata and worked-hour entries are not copied. They remain attached to the original. A copy request is transactional and idempotent, so retrying after a lost response opens the original copy. The new work item opens after success. Save or discard existing edits before copying.

Epic and Story duplication is not exposed by this control. Use project templates for broader reusable delivery structures. Existing standalone legacy work must first be linked to a valid Story before this control appears.

## Project favorites

Use the star beside a project in the project sidebar, then choose Show favorites. Stars are stored per account in PostgreSQL and survive refreshes and sign-ins. Viewers may save their own shortcuts without gaining editing access. Favoriting never shares a project. Archived or no-longer-shared projects are excluded from favorites reads; removing a favorite retains the project and its work.

## Verification

The work-transfer integration suite exercises atomic imports, concurrent retries, request-key conflicts, audit rollback, hierarchy, workflow assignment, copying/reset behavior, and private favorites. The CSV regression suite covers quoted commas, multiline values, escaped quotes, UTF-8 BOM, invalid headers/rows, limits, dates, and numeric estimates. The complete database runner now contains nine suites.
