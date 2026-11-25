# Platform administration

All features below use Next route handlers and the configured PostgreSQL database. Project access is checked on the server. Unavailable persistence returns an error instead of reporting a successful save.

## Automations

Open Admin & automations > Automations. Choose a shared project, name the rule, select its trigger, add optional status/priority/owner conditions, and choose actions. Actions can notify the current owner, change status, assign an eligible member, or add a label. Task changes dispatch matching rules immediately; the daily worker handles overdue checks and recovery. Automated changes do not recursively trigger more rules.

Execution history records results and individual attempts. Failed action writes roll back before retry. Automatic retry allows three attempts, at least five minutes apart when processing runs. Managers can retry failed rules for a selected project. Existing rules without a project must be configured before they run.

## Request intake

Managers can create forms for shared projects, with an owner, priority, and short text, long text, number, date, or dropdown fields. Members see enabled forms for their accessible projects. Submission creates both the stored answers and a linked task atomically. Repeating an identical submission key returns the same result instead of creating another task.

Managers inspect answers and triage requests through New, Accepted, In progress, Closed, or Rejected. Closing or rejecting finishes the linked work item. Other states reopen or progress it. Disabling a form stops new submissions while retaining history.

## Project templates

Build a reusable task list or capture an accessible project's workflow and tasks. Definitions support priorities, estimates, labels, relative due dates, and subtasks. Templates can stay private or be shared through a project. Launching creates the project and work atomically, using the selected owner and starting tasks in To do. Existing projects retain their data when a template is edited or archived. Files and discussion are not copied.

## Goals and roadmap

Create a goal with a deadline and optional linked projects. Linked progress derives from visible work; an unlinked goal uses manually entered progress. Add project milestones with owners and dates, and risks with impact, likelihood, mitigation, owner, and status. Edit controls use record versions so stale changes cannot silently replace newer changes. Archiving a planning record retains its related project work.

## Capacity planning

Add estimates and start/due dates in task details. Capacity planning distributes estimates across weekdays and compares them with saved weekly availability. Work without dates or estimates is listed separately. Open tasks directly from the plan or reassign them to an eligible member of that project. Only shared work is counted, so a person's private commitments may not be included.

Dates stay calendar dates through the database driver, including on servers in Asia/Kolkata; they are not converted from local midnight to a different UTC day.

## Teams, products, and accounts

Administrators edit teams and products in Admin & automations. Renames update references together. Archiving is blocked while active records still refer to the catalog item.

Accounts & invitations supports invitations, role and team changes, activation, deactivation, and reset links. A link is shown once and only its hash is stored. Invitations expire after 48 hours; password reset links expire after 30 minutes. Consuming a link is atomic and single use. Deactivation revokes sessions. The last active administrator cannot be removed or demoted.

Optional account email delivery requires `RESEND_API_KEY` and `EMAIL_FROM`. Without a sender, an administrator can copy a generated link for delivery through an approved channel. These account emails are separate from notification email/digests, which remain unavailable. Public recovery responses do not reveal whether an account exists.

## Release configuration and verification

Microsoft SSO is deferred until tenant credentials are supplied. Set `CRON_SECRET` before relying on hosted scheduled work. A sender configuration and a live delivery check are required before relying on account emails. Disable the shared demo administrator before using real production data.

Run `npm run test:regression`, the eight disposable PostgreSQL integration suites with `npm run test:database`, and `npm run build`. Playwright scenarios are available through `npm run test:e2e`; they require the built app, a disposable localhost database, and Chromium. Hosted CI and production behavior must be verified after an approved push. The verification workflow itself does not configure branch protection or delay Vercel's automatic deployments.
