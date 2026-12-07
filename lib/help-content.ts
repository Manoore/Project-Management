export type HelpRole = 'viewer'|'member'|'manager'|'admin';
export type HelpGuide = {id:string;title:string;category:string;screen:string;summary:string;who:string;before:string;steps:string[];result:string;visibility:string;tips:string[];related:string[]};
const shared='Only projects shared with you or owned by you are included. A guide explains a feature; it does not grant permission to use it.';
const personal='This belongs to your account. Other people do not receive access just because you review this guide.';
function guide(id:string,title:string,category:string,screen:string,summary:string,who:string,before:string,steps:string[],result:string,tips:string[],related:string[],visibility=shared):HelpGuide{return{id,title,category,screen,summary,who,before,steps,result,visibility,tips,related};}
export const helpGuides:HelpGuide[]=[
 guide('welcome','Start here: your first day','Getting started','Today','Understand where work lives and choose a simple first-day route.','Everyone','Sign in to your own account. Ask your project owner to share the projects you need.',[
  'Open Profile & account and check your display name, job title, team and workspace role.',
  'Open My work to see your assignments. Use Projects for the shared delivery board and Calendar & timeline for scheduled work.',
  'Open a work item to read the expected outcome, owner, status, dates and discussion before making changes.',
  'Follow your checklist below. Mark a guide reviewed after reading and trying the steps that apply to your role.'
 ],'You know where to find work, who owns it, and how to get help without asking someone to explain every screen.',['An empty project list often means no project has been shared with your account.','A disabled action can mean read-only access, required information is missing, or a save is in progress.'],['accounts','profile','hierarchy','my-work','notifications']),
 guide('accounts','Sign in, sign up and recover access','Getting started','Profile & account','Get into the right account and understand the available sign-in options.','Everyone','Use the email address associated with your PeopleFlow account.',[
  'Choose Sign in on the landing page and enter your email and password.',
  'If you do not have an account, use Create your account. Registration creates a member account; it does not automatically share company projects.',
  'Use Forgot your password if needed. When email delivery is not configured, an administrator can issue a reset link.',
  'Use Microsoft only when your administrator has enabled it. Log out from the top-right control when you finish on a shared device.'
 ],'A successful sign-in opens your workspace. An administrator or project owner can then arrange the correct role and project access.',['Microsoft awaiting configuration is a setup state, not an incorrect password.','Your job title does not determine your permissions. Check the workspace role in Profile & account.'],['profile','roles','invitations'],personal),
 guide('today','Use Today to choose your next action','Daily work','Today','Start with current priorities, attention counts, project progress and attendance.','Everyone; changing work requires editing access','You need assigned work for the priority panel to show a task.',[
  'Read Your next priority and its project/assignee context. Start focus toggles the on-screen focus state; it does not record task hours.',
  'Use the task completion control only after the work is accepted. Use Your completed tasks to open your completed personal queue.',
  'Select a project in Project pulse to open its board, or Open team workload to investigate overdue or review work.',
  'Clock in or out using Time & attendance. Review upcoming deadlines and your recent recorded activity below.'
 ],'You can move from a summary to the underlying project or work list. Attendance and task-hour logs remain separate.',['Focus mode is not a Pomodoro timer or a work-log entry.','Summary counts use recorded data; create/assign work rather than expecting sample numbers.'],['my-work','attendance','time-logs','project-views']),
 guide('my-work','Manage your personal work queue','Daily work','My work','See assignments and capture a personal follow-up.','Everyone; members, managers and admins can edit','Use your own account so the queue contains your assignments.',[
  'Choose Open, All tasks or Completed to change the queue.',
  'Enter a title and choose Add task to save a personal task in General. To create shared project work, use Projects or the global Create task action.',
  'Select a task title to open its details, discussion, subtasks and time logs.',
  'Use a completion checkbox to finish or reopen work. A project task also changes its shared status.'
 ],'Personal tasks and assigned project tasks appear in the selected queue, and saved changes survive a refresh.',['General means personal work; it is not a shared project.','Completed work is hidden by the Open filter.'],['tasks','hierarchy','search'],personal),
 guide('project-create','Create and organize a project','Projects','Projects','Give a shared outcome a clear owner, team and product.','Managers and administrators','The intended owner must be an active account. Create catalog entries in Admin if needed.',[
  'Open Projects and select New project in the project sidebar.',
  'Enter a distinct project name, choose the owner, team and product, then select Create project.',
  'Select the new project in the sidebar. Create an Epic, add its Stories, then create Tasks under a Story.',
  'Ask the workspace administrator to arrange project membership before assigning work. Account invitations alone do not grant project access.'
 ],'The new project appears in your sidebar and has its own board, modules, documents, workflow and insights.',['Only managers/admins can create a project; a member sees the button disabled.','A project name already in use must be changed.'],['hierarchy','project-access','catalog','archives']),
 guide('project-access','Understand project sharing and assignment','Projects','Admin & automations','Keep project visibility and work accountability deliberate.','Project managers/administrators manage access; everyone should understand it','Workspace role and project membership are separate.',[
  'Check your role in Profile & account. A viewer can read shared work but cannot change it.',
  'In Admin & automations, use Accounts & invitations for workspace roles and team membership when you are an administrator.',
  'Ask your workspace administrator to add the intended person to the project. Project membership is supported by the administration API; a self-service sharing screen is not currently exposed. A team label alone is not an access grant.',
  'Assign tasks only to an eligible person in that project. Removing membership can hide the project and make older notifications unavailable.'
 ],'People see the projects explicitly shared with them or owned by them; assigning a workspace role alone does not expose every project.',['An empty assignee list usually means the project needs eligible active members.','Account activation, workspace role, team and project sharing solve different problems.'],['roles','invitations','tasks','notifications']),
 guide('project-views','Use boards, lists, filters and saved views','Projects','Projects','Find the work you need without changing the underlying project.','Everyone with project access','Select the correct project in the left sidebar.',[
  'Choose Board to work by stage, List for a table, or Hierarchy to browse related Epics, Stories, Tasks and Subtasks.',
  'Filter by title/PF reference, status, assignee, priority, label, cycle, module or work type. Epic and Story filters retain their related work.',
  'Select a Delivery attention count for open, overdue, upcoming, undated, unestimated or over-estimate Tasks/Requests. These compose with other filters.',
  'Enter a New saved view name and select Save view. Choose it later from Saved views. Reset filters clears the current filtering.'
 ],'You have a repeatable view of the same saved work. Filters do not delete or reassign tasks.',['If a task seems missing, check the selected project and all active filters.','Attention counts exclude Epic/Story containers to avoid counting their child work twice.'],['favorites','tasks','cycles','modules','calendar']),
 guide('hierarchy','Understand Epic, Story, Task and Subtask','Work items','Projects','Use the hierarchy to connect large outcomes to accountable steps.','Everyone; editing requires member access','Create a project before creating its hierarchy.',[
  'Epic: a large initiative, for example Launch customer onboarding. Create it with work type Epic.',
  'Story: an outcome inside that Epic, for example A customer can complete their first-day setup. Choose its Parent epic.',
  'Task: work that delivers the Story, for example Build the welcome checklist. Choose its Parent story.',
  'Subtask: a smaller assigned step inside the Task, for example Verify the welcome instructions. Add it from the Task details or its subtask action.'
 ],'The structure is Epic → Story → Task → Subtask. Status describes progress, while type describes the kind of work.',['A Task cannot link directly to an Epic.','Older standalone work appears as Unplanned work until it is linked to a valid parent.','Completing subtasks does not automatically accept or complete their parent.'],['tasks','subtasks','time-logs','csv-import']),
 guide('tasks','Create, assign and update work items','Work items','Projects','Make ownership, expected outcome and next status explicit.','Members, managers and administrators; viewers can read','Choose the project and a valid parent Story for a Task/Request.',[
  'Use New work item or a column’s plus button. Choose type, parent, assignee, priority, status and optional due date, then Add work.',
  'Select a title to open Work item details. Edit the title, description, dates, effort estimate, labels and cycle; choose Save changes.',
  'Use the owner/status controls on cards or rows, or drag a card to another board stage. Assign one accountable owner.',
  'Use subtasks, discussion, logged time, dependencies and files for the supporting detail. Check the save confirmation before leaving.'
 ],'Saved work is visible on the shared board and relevant assignee queues. Assignment changes can create in-app notifications.',['A start date cannot be after its due date.','If someone edited the item first, keep/copy your draft and reload the latest version before merging.','Changing a parent type is blocked while child work would be orphaned.'],['hierarchy','subtasks','comments','task-history','time-logs']),
 guide('subtasks','Break a task into assigned checklist steps','Work items','Projects','Give a task smaller, independently accountable actions.','Members, managers and administrators','Open a Task or Request; add Tasks under Stories before using Subtasks.',[
  'Open the task and find Subtasks, or use the card’s Add subtask action.',
  'Enter a Subtask title, choose Subtask assigned to and select Add subtask.',
  'Use Edit subtask to revise the title or its assignee control to change ownership.',
  'Check a subtask when its step is finished. Use Log time beside it to record effort against that exact step.'
 ],'The checklist count updates. New assignments create a notification linked to the relevant subtask.',['A completed checklist does not automatically change the parent task’s status.','Subtask assignees must remain eligible members of the project.'],['hierarchy','time-logs','notifications','work-copy']),
 guide('comments','Discuss work in context','Work items','Projects','Keep decisions, blockers and handover notes with the task.','Members, managers and administrators','Open the correct work item before posting.',[
  'Find Discussion in Work item details.',
  'Write what changed, the decision needed, or the reviewer’s next action in Comment.',
  'Select Post comment and check that the new entry appears.',
  'Update status/ownership separately when responsibility changes; posting a comment alone does not make those changes.'
 ],'The message is stored with the task and your account identity.',['Use specific expected outcomes rather than only saying done.','Task discussion is shared with people who can access that task; it is not an anonymous idea-board post.'],['tasks','attachments','notifications']),
 guide('time-logs','Record hours on tasks and subtasks','Work items','Projects','Separate actual delivery effort from estimates and attendance.','Members, managers and administrators','Open the work item. Know the date and duration of the actual work.',[
  'Find Hours worked. Choose This task directly or a named subtask; its Log time button selects the same target.',
  'Choose Work date and enter whole hours plus additional minutes, with a useful work note.',
  'Select Log worked time. Review the saved totals and entries.',
  'Edit or remove your own entry when correcting a mistake. Revision checks prevent silent overwrites; removed entries retain audit history.'
 ],'Actual minutes are stored once and roll up through the Task, Story and Epic. Attendance totals are not changed.',['Do not log the same work on both the parent and subtask.','You cannot edit another person’s log, including as an admin.','Future dates, zero-duration entries and daily totals over 24 hours are rejected.'],['attendance','capacity','hierarchy','project-insights']),
 guide('dependencies','Link blockers and prerequisites','Work items','Projects','Show what needs to finish before another task can move forward.','Members, managers and administrators','Open a task with related work in the same project.',[
  'Find Dependencies & blockers in Work item details.',
  'Choose the prerequisite work item and select Link prerequisite.',
  'Open a linked item to inspect the blocker and coordinate with its owner.',
  'Remove an incorrect dependency link while retaining both work items.'
 ],'Unfinished prerequisites appear with the task. The link explains sequencing; review and update the task’s status yourself.',['Self-links, circular dependencies and inaccessible/cross-project links are rejected.','A dependency is not a parent Story/Epic relationship.'],['hierarchy','tasks','calendar']),
 guide('attachments','Attach files and reference links','Work items','Projects','Keep useful evidence, specifications and handovers attached to work.','Members, managers and administrators','Use a file up to 2 MB or a valid HTTPS reference link.',[
  'Open Files & reference links in the task dialog.',
  'For a file, choose Upload file and then Upload attachment. For a link, enter a Reference name and Reference URL, then Attach reference link.',
  'Open the saved attachment/reference from the task to check it.',
  'Remove outdated references when appropriate; the change remains in history.'
 ],'Uploaded file bytes are stored with the application’s database records. Reference links point to their external destination.',['A file chooser alone does not finish the upload.','Access to an external document still depends on that document’s own sharing permissions.'],['tasks','comments','task-history']),
 guide('task-history','Resolve concurrent edits and inspect history','Work items','Projects','Understand who changed work and avoid overwriting newer edits.','Everyone with project access; editing requires write access','Open the item whose change you want to inspect.',[
  'Use Change history and Refresh history to inspect recorded actors, fields and times.',
  'Save task edits normally; the app includes the version you loaded.',
  'If a stale-edit message appears, preserve useful draft text before choosing Reload latest task.',
  'Compare the newer record, merge your intended changes and save again.'
 ],'You can explain recorded changes and make a deliberate merged edit.',['Refreshing without preserving a draft can discard your unsaved text.','Only changes recorded after history tracking was introduced are available.'],['tasks','project-docs']),
 guide('work-copy','Duplicate a task and its checklist','Work items','Projects','Reuse useful work without copying old progress or hours.','Members, managers and administrators','Save current edits first. The source must be a Task/Request linked to a Story.',[
  'Open the source item and select Duplicate work item.',
  'Enter a clear Copy title and choose whether to copy subtasks.',
  'Read the copy summary, then select Create copy.',
  'The new item opens. Add new dates and confirm the assignment before starting work.'
 ],'The copy stays under the same Story/Epic, starts in To do, is assigned to you, and has no dates or logged hours. Copied subtasks are incomplete.',['Description, priority, labels and estimate are kept. Comments, files, dependencies, recurring schedules and time entries stay on the original.','An unchanged retry reuses the saved copy instead of creating another one.'],['subtasks','tasks','templates']),
 guide('csv-import','Import existing work from CSV','Projects','Projects','Bring an existing task list into the correct project with a review step.','Members, managers and administrators','Create the destination Epic and Story. Use a CSV with a header row and at most 200 items.',[
  'Choose the project and select Import CSV. Select its Parent story and Default assigned to.',
  'Upload a CSV or paste it. Match each source column to the displayed field; a title column is required.',
  'Fix row errors and select Review work items. Confirm the destination, titles, owners, statuses, dates and estimates.',
  'Select Import work items. Wait for the saved PF references, then choose Done · view project work.'
 ],'All rows are saved together as Tasks/Requests under the selected Story. A failed row rolls back the whole import.',['Dates must be YYYY-MM-DD, effort is whole minutes, and labels use semicolons.','Assignee values must match active project members. A blank assignee uses the chosen default.','After success, reset project filters if imported items are hidden. Repeating an unchanged failed-response request does not duplicate the saved import.'],['hierarchy','project-views','tasks']),
 guide('favorites','Keep frequently used projects close','Projects','Projects','Create personal shortcuts without changing project sharing.','Everyone, including viewers','The project must already be shared with you or owned by you.',[
  'Select the star beside a project in the project sidebar.',
  'Choose Show favorites to narrow the sidebar to your saved projects.',
  'Open a favorite to use its normal board, list and other sections.',
  'Select the star again to remove the shortcut, or turn off favorites / use Show all projects to return to the full list.'
 ],'Your stars are stored under your account and survive refreshes and sign-ins.',['Removing a star does not archive the project.','Archived or no-longer-shared projects will not appear, even if you previously starred them.'],['project-views','project-access'],personal),
 guide('cycles','Plan work into delivery cycles','Projects','Projects','Group tasks into a dated delivery window or keep them in backlog.','Managers/admins manage cycles; members can assign editable work','Select a project and use Cycles & delivery planning on its Work section.',[
  'Create a cycle with a clear name, start date and end date.',
  'Open a task and choose Delivery cycle, or use bulk changes for several selected tasks.',
  'Use the Cycle filter to view scheduled work; No cycle shows backlog work.',
  'Review cycle progress and archive completed planning windows when appropriate.'
 ],'Cycle membership and dates are stored with project work and available in delivery insights.',['A cycle must belong to the same project as the task.','A cycle is a planning window, not a replacement for each task’s due date.'],['project-views','bulk','project-insights']),
 guide('bulk','Update several work items together','Projects','Projects','Apply a consistent change to up to 100 selected project items.','Members, managers and administrators','Choose one project and review the current filters before selecting rows.',[
  'Select individual cards/rows or Select visible work, up to 100 items.',
  'Choose the field to change, such as status, owner, priority, due date, labels, cycle or module.',
  'Enter the replacement value or the available clear option and apply the update.',
  'Check the saved count, then clear your selection before another operation.'
 ],'The selected changes and their activity records are committed together. Invalid selections reject the batch.',['Replacing labels replaces the selection’s existing label list.','A selected cycle/module must belong to this project, and assignees must be eligible members.'],['project-views','tasks','cycles','modules']),
 guide('modules','Organize a project into modules','Projects','Projects','Group work by release area, initiative or customer outcome.','Managers/admins manage modules; members can allocate editable work','Select the project, then Modules.',[
  'Create a module with its name, description, owner and target date.',
  'Use Work allocation to assign existing tasks to the module.',
  'Choose View module work to open its filtered board; new work created in that filtered view inherits the module.',
  'Edit module details as plans change. Archive an old module when it is no longer active.'
 ],'Progress is calculated from the module’s assigned work. Archiving keeps the tasks and clears their module assignment.',['Each task can belong to one module at a time.','Modules and Epics are different: an Epic is a hierarchy parent; a module is an optional grouping.'],['hierarchy','bulk','project-insights']),
 guide('project-docs','Write and restore project documents','Projects','Projects','Keep project context and decisions with revision history.','Members, managers and administrators; viewers can read','Select the project, then Documents.',[
  'Create a document or choose an existing one and edit its title and body.',
  'Select Save document to create a numbered revision.',
  'Open revision history to inspect older content. Restore into draft copies it for editing; save to make a new revision.',
  'Archive outdated documents when appropriate. Resolve concurrent-edit notices before saving again.'
 ],'Saved documents and their revisions persist with the project.',['Changing projects or admin sections can prompt you to keep/discard unsaved drafts.','Restoring into draft does not replace the saved document until you save.'],['comments','attachments','task-history']),
 guide('workflows','Configure board stages','Projects','Projects','Name the stages your team actually uses while keeping reporting consistent.','Managers and administrators','Select the project, then Workflow.',[
  'Add a stage name, reporting category and order.',
  'Use Edit stage to rename/reorder stages or change a custom stage’s category.',
  'Return to Work to use the resulting board columns and status controls.',
  'Remove obsolete custom stages using the in-app confirmation.'
 ],'Custom stages map to To do, In progress, Review or Done. Changing a custom category updates its work consistently.',['Default categories cannot be removed or changed.','Removing a custom stage retains its tasks in the default stage for their category.'],['tasks','automation','project-insights']),
 guide('project-insights','Read project delivery insights','Reporting','Projects','Turn project data into a clear follow-up conversation.','Everyone with project access','Select a project, then Insights.',[
  'Review total/completed/overdue work, missing dates and unscheduled backlog.',
  'Use the stage, priority, age and completion charts to locate the bottleneck.',
  'Read workload by owner and cycle delivery before deciding on reassignment or a scope change.',
  'Use Refresh insights or Export analytics CSV for the recorded snapshot and tabular values.'
 ],'You can explain the project’s current state using recorded work and delivery events.',['A count is not a staff-performance score.','The activity chart states when tracking began; earlier completion events are not invented.'],['reports','team-workload','capacity','project-views']),
 guide('calendar','Plan with calendar, timeline and agenda','Planning','Calendar & timeline','See deadlines and work durations across accessible projects.','Everyone with access; task edits require write access','Add start or due dates to work you want scheduled.',[
  'Choose Month for deadline placement, Timeline for start-to-due bars, or Agenda for a dated list.',
  'Use Previous, Next and Today to choose the month. Filter by project, owner, work type or search text.',
  'Open a task or timeline bar to edit its details. Saved changes update the schedule.',
  'Use an attention card for matching open work across all dates, or expand items without dates to schedule them.'
 ],'You can find overdue and upcoming work without maintaining another calendar copy.',['Month shows a deadline, or the start date when no deadline exists. Timeline shows the inclusive duration, clipped to the month.','Include completed reveals finished items; attention counts still describe open Tasks/Requests.'],['tasks','time-logs','capacity']),
 guide('request-forms','Build a request intake form','Requests','Request intake','Collect the information an owner needs before work starts.','Managers and administrators','Choose an accessible destination project and eligible routing owner.',[
  'Select Create request form and enter a name, description and routing project.',
  'Set the owner and priority for incoming work.',
  'Add fields with stable keys, labels and types: short/long text, number, date or dropdown. Mark required information.',
  'Save the form and review it as a submitter. Disable it when new submissions should stop.'
 ],'Enabled forms appear to users with access to the destination project, and responses are stored with their linked work.',['A required field must contain a meaningful value, not just spaces.','Disabling a form retains its submission history.'],['request-submit','request-triage','project-access']),
 guide('request-submit','Submit a request with useful context','Requests','Request intake','Ask for work through a structured, routed form.','Members, managers and administrators','A manager must publish an enabled form for a project you can access.',[
  'Choose the Request form that matches the work you need.',
  'Read its description and fill in the required fields, including a clear expected outcome.',
  'Select Submit request and wait for confirmation.',
  'Use the request’s Open PF control to follow its linked task, discussion and status.'
 ],'The response and routed work item are created together. Repeating an unchanged request key does not duplicate a saved submission.',['No form may mean no enabled form is shared with your account.','Use task discussion for follow-up rather than submitting the same request again.'],['request-forms','request-triage','comments']),
 guide('request-triage','Triage and follow up requests','Requests','Request intake','Make incoming work’s disposition visible.','Managers and administrators','Open the request desk and inspect the submitted answers.',[
  'Review the request’s form, answers, owner and linked task.',
  'Choose New, Accepted, In progress, Closed or Rejected using its Request status control.',
  'Open its PF item to add delivery detail, discussion or assignment changes.',
  'Refresh requests to confirm the shared state after another reviewer acts.'
 ],'Triage status and the linked work stay consistent. Closed/Rejected finish the linked item; active states reopen/progress it.',['Do not reject work only by leaving a comment; set its disposition too.','A stale-change error means another reviewer updated it first.'],['request-submit','tasks','task-history']),
 guide('attendance','Clock in, clock out and read attendance','Daily work','Time & attendance','Record a work session and see your recent attendance entries.','Everyone','Use your own account and the Today screen.',[
  'Choose Clock in on Today when your work session starts.',
  'Use the live session display to see recorded time. Refreshing restores the stored session.',
  'Choose Clock out to end the session.',
  'Open Time & attendance to see recent start/end times and durations. Refresh the history if needed.'
 ],'Sessions are stored under your account and summed for the day shown.',['Attendance is not automatically allocated to tasks. Use Hours worked on tasks/subtasks for delivery effort.','An active entry shows Currently clocked in until you end it.'],['time-logs','today'],personal),
 guide('team-workload','Investigate workload and review queues','Planning','Team workload','Find owners and tasks that need a next step.','Everyone with shared work access','Only accessible work can be counted.',[
  'Choose Open work, Overdue, Due next 7 days or Waiting for review.',
  'Select a person in Work by owner or use Assigned to.',
  'Open a task from the filtered list to read context, give feedback or change permitted fields.',
  'Clear the owner and compare the wider queue before redistributing work.'
 ],'You have an actionable assignment/deadline view across shared projects.',['Counts are not capacity estimates or employee-performance scores.','Private commitments are excluded, so use Capacity planning for a fuller planning conversation.'],['capacity','tasks','project-insights']),
 guide('capacity','Balance weekly effort and availability','Planning','Capacity planning','Compare planned effort with a person’s saved weekly availability.','Managers/admins manage planning and reassignment; shared plan visibility follows access','Add estimates and start/due dates to the tasks being planned.',[
  'Choose the Planning week and review available hours and planned effort.',
  'Save availability for eligible people using Available hours and Save availability.',
  'Use Capacity work filter to inspect overbooked, undated or unestimated work and open the underlying task.',
  'Use Reassign where permitted, choose an eligible member of that project, and Save new owner.'
 ],'The plan distributes estimates across weekdays and compares them with recorded availability.',['Undated or unestimated work cannot be confidently scheduled; fix it rather than treating it as zero real effort.','Task hours are actual effort; estimates drive capacity planning. Private work may be excluded.'],['time-logs','calendar','team-workload']),
 guide('goals','Connect projects to goals','Planning','Goals & roadmap','Show why projects matter and track their outcome.','Managers and administrators','Decide the outcome, target date and relevant accessible projects.',[
  'Start a new Goal in Goals & roadmap.',
  'Enter its title, description, state and target date.',
  'Select Linked projects to derive progress from their accessible work, or enter manual progress for an unlinked goal.',
  'Save and review it as delivery changes. Edit or archive the goal when plans change.'
 ],'The goal connects delivery work to a visible outcome and retains revision checks.',['A linked goal’s progress is derived rather than manually invented.','Linking does not share a private project with everyone who can read a goal.'],['milestones-risks','project-insights','project-create']),
 guide('milestones-risks','Track milestones and delivery risks','Planning','Goals & roadmap','Expose important dates and likely obstacles early.','Managers and administrators','Choose the relevant project and an accountable owner.',[
  'Create a Milestone for an important project checkpoint, with its owner and due date.',
  'Create a Risk for an uncertain delivery problem; record severity/state, mitigation and owner.',
  'Edit the entries as the situation changes instead of leaving stale warnings.',
  'Archive obsolete planning records while retaining the related project work.'
 ],'The roadmap holds dated commitments and explicit risk responses.',['A risk is a planning record, not an automatic blocker or task assignment.','A milestone does not automatically close its project.'],['goals','dependencies','calendar']),
 guide('ideas','Post ideas, support suggestions and discuss','Collaboration','Idea board','Share an improvement with your name or hide it from other members.','Signed-in users; actions follow workspace role restrictions','Read the existing ideas before creating a duplicate.',[
  'Enter an Idea title, category and description explaining the benefit.',
  'Choose Post anonymously if you want your name hidden from other members, then Post idea.',
  'Filter by category and use Support to add/remove your vote.',
  'Open Discussion to read or post comments; comments use the anonymous setting selected above.'
 ],'The idea, vote and discussion are saved and visible in the workspace idea board.',['Anonymous hides the displayed name; the system retains authorship. It is not a confidential whistleblowing channel.','Do not put a person’s private information in an idea or comment.'],['comments'], 'Ideas are workspace collaboration records. Named posts show the author; anonymous posts hide the name from other members while retaining system authorship.'),
 guide('automation','Create workflow automation rules','Administration','Admin & automations','Automate a repeated project action with a clear trigger and conditions.','Managers and administrators','Choose an accessible project and define one testable rule.',[
  'Open Admin & automations > Automations and create/edit a rule.',
  'Choose its project and When trigger, then optional status, priority or owner conditions.',
  'Choose actions such as changing status, assigning an eligible member, adding a label or notifying the current owner.',
  'Save/enable the rule, exercise its trigger with test work and inspect Execution history.'
 ],'Matching events produce stored executions and actions. Daily checks depend on the configured scheduler.',['Automated changes do not recursively trigger more rules.','A saved rule with the wrong project/conditions will not match the work you intended.'],['automation-history','workflows','setup']),
 guide('automation-history','Inspect failures and retry automations','Administration','Admin & automations','Explain what ran and recover failed work deliberately.','Managers and administrators','Select the rule/project and open Execution history.',[
  'Review run status, attempted actions and any error.',
  'Open the linked task to check current ownership, stage and project membership.',
  'Correct invalid configuration before retrying eligible failed executions.',
  'Review the recorded attempts after retry. The scheduler also recovers eligible work according to its retry limits.'
 ],'Execution attempts remain inspectable and failed action writes roll back before a retry.',['Automatic recovery permits up to three attempts with at least five minutes between processing attempts.','Saving a rule does not configure the hosted scheduler; an admin must finish that setup.'],['automation','setup','task-history']),
 guide('templates','Create and launch reusable project templates','Administration','Admin & automations','Reuse a delivery structure for repeatable projects.','Managers and administrators','Use Admin & automations > Project templates.',[
  'Create a template manually or capture work from an accessible existing project.',
  'Review task titles, descriptions, priorities, estimates, labels, relative due dates and subtasks. Keep it private or share through a project.',
  'Choose Create project from the template and enter the new name, owner, team and product.',
  'Launch once, inspect the new project, and organize/link any standalone work into your preferred hierarchy.'
 ],'Project creation and its initial work are stored atomically. Editing a template does not change already-created projects.',['Files and discussions are not copied.','A project template is broader than Duplicate work item, which reuses a single Task/Request and its optional checklist.'],['project-create','work-copy','hierarchy']),
 guide('recurring','Create recurring work without duplicates','Projects','Projects','Generate repeat work on a controlled schedule.','Members, managers and administrators','Select the project’s Recurring work section.',[
  'Enter the recurring work title and choose its owner, cadence, dates and time zone.',
  'Save the schedule and review its Next occurrence.',
  'Use pause/resume or edit controls as responsibility and timing change.',
  'Inspect generated occurrences and open the resulting tasks; use scheduler status to confirm processing.'
 ],'Schedules and generated occurrences are persistent and deduplicated. Pausing retains history.',['Generated work is created by scheduled processing, not by keeping the browser open.','Archived projects or revoked access can pause generation. Configure the scheduler before relying on deadlines.'],['setup','tasks','automation-history']),
 guide('catalog','Manage teams and products','Administration','Admin & automations','Keep organizational and product labels consistent.','Administrators manage the catalog; managers may see read-only controls','Open Admin & automations > Teams & products.',[
  'Create a Team with a name, description and lead, or a Product with a name, owner and team.',
  'Use Edit team / Edit product to update an existing record.',
  'Save a rename so linked records use the new name consistently.',
  'Before archiving, move active people/projects away from the catalog entry.'
 ],'The catalog supports project classification without replacing project membership rules.',['A team/product archive can be blocked while active records still depend on it.','Changing a team label does not automatically share every project with that team.'],['project-create','roles','project-access']),
 guide('roles','Manage accounts, roles and activation','Administration','Admin & automations','Give each person the least access needed for their work.','Administrators','Open Admin & automations > Accounts & invitations.',[
  'Search for the account and check its team, workspace role and active state.',
  'Use the role/team controls and their confirmation dialogs to make deliberate changes.',
  'Use member for collaborative work, viewer for read-only access, manager for project/workflow management, and admin for account administration.',
  'Deactivate an account when access should stop. Share projects separately for the work the person needs.'
 ],'Role and activation changes are saved; deactivation revokes sessions. The last active administrator is protected.',['A manager role does not mean unrestricted access to all projects.','Do not use shared demo accounts for real production work.'],['project-access','invitations','setup']),
 guide('invitations','Invite people and issue recovery links','Administration','Admin & automations','Help a person access their own account without sharing a common password.','Administrators; recipients use their personal link','Confirm the intended email, role and team.',[
  'Create an invitation in Accounts & invitations and review the resulting access link.',
  'When email is configured, check delivery; otherwise copy the one-time link for delivery through your approved channel.',
  'The recipient opens the link and completes account setup. Invitation links expire after 48 hours.',
  'For password recovery, issue the appropriate reset link. Reset links expire after 30 minutes and are single use.'
 ],'Only the link hash is retained in the database, and consuming a link is atomic.',['A missing sender configuration means email delivery is unavailable; generating a link alone does not send email.','Do not paste live access links into shared tasks or idea posts.'],['accounts','roles','setup']),
 guide('notifications','Use your assignment inbox','Daily work','Today','Act on assigned work without hunting through every project.','Everyone; completing work requires editing access','Use Notifications in the top bar.',[
  'Open Inbox and choose All notifications or Unread only.',
  'Use Open work item, Open subtask or Open project to reach the relevant context.',
  'Mark individual items read/unread, use Mark all read, or choose a snooze duration and Snooze.',
  'Where offered, use Complete work item only after the work is accepted. Load older notifications to inspect earlier items.'
 ],'Read state and snoozes are stored under your account. Assignment links respect current project access.',['A notice can disappear when the project is archived or no longer shared with you.','In-app delivery is available; notification emails/digests are not yet enabled.'],['notification-settings','tasks','subtasks'],personal),
 guide('notification-settings','Control quiet hours and delivery preferences','Daily work','Admin & automations','Choose when the in-app notification inbox should deliver new notices.','Everyone for their own settings','Open Admin & automations > Notification settings.',[
  'Review the current notification preferences and available delivery options.',
  'Enter a valid Notification time zone such as Asia/Kolkata.',
  'Enable quiet hours if needed and choose the start/end times.',
  'Select Save delivery settings and use your inbox to review delivered notices.'
 ],'Preferences are saved per account, including time-zone-aware quiet-hour handling.',['Changing preferences does not share projects or alter another user’s inbox.','Email delivery options remain unavailable until that integration is implemented/configured.'],['notifications','setup'],personal),
 guide('reports','Read and export workspace reports','Reporting','Reports','Understand recorded project status, task completion and owner workload.','Everyone with access to the underlying work','Choose Reports for workspace summaries or project Insights for deeper project detail.',[
  'Read active-project, task and completion counts alongside the status donut.',
  'Compare the owner workload bars and Tasks by status table.',
  'Use the underlying project/workload screens to investigate a number; a chart is a summary, not an editable task.',
  'Select Export activity CSV for recorded activity, or use Export analytics CSV inside a project’s Insights section.'
 ],'You can share a dated report from the work you are permitted to see.',['No tasks means there is no activity to chart yet; an empty chart is not a sample forecast.','Reporting visibility follows project access, so different users can see different totals.'],['project-insights','team-workload','project-views']),
 guide('profile','Edit your profile and account','Getting started','Profile & account','Keep your display information current and manage your sign-in security.','Everyone for their own profile','Open your avatar or Profile & account.',[
  'Edit Display name and Job title, then save the profile changes.',
  'Review your email, team and workspace role. Administrators manage team and role changes.',
  'For a password account, use the current/new/confirmation password form to change your password.',
  'Use Log out when leaving a shared computer and sign back in with your own credentials.'
 ],'Profile edits update your display information while keeping your account’s assignments connected to the same identity.',['Your job title is descriptive; it does not grant admin permission.','Microsoft-based accounts may not have a local password-change option.'],['accounts','roles','notifications'],personal),
 guide('search','Find work and use keyboard shortcuts','Daily work','Projects','Move to the right task, project or module quickly.','Everyone; creating work requires editing access','Use the global toolbar or a project’s Work section.',[
  'Choose Search workspace or press Ctrl/Command K. Enter at least two characters to search accessible tasks and projects.',
  'Select a result to open its task details or project board.',
  'Use Create task to capture General personal work or choose a project and parent Story for shared work.',
  'Within a project, / focuses search, N focuses new work, B selects Board, L selects List and ? opens shortcut help. Shortcuts pause while you type or edit a dialog.'
 ],'You can navigate using names or PF references while retaining project access boundaries.',['A missing search result can be a sharing or archive issue.','Project shortcuts are not global shortcuts on every screen.'],['my-work','tasks','project-views']),
 guide('archives','Archive projects and retain history','Projects','Projects','Remove inactive delivery areas from active views without deleting their history.','Managers and administrators with project access','Select the intended project by its name and identifier.',[
  'Review the project and any ongoing work before archiving.',
  'Choose Archive and read the in-app confirmation.',
  'Confirm only when it should leave active project lists, reporting and inbox links.',
  'Keep historical exports/records as needed. Use your administrator’s recovery process if the archive was a mistake.'
 ],'The project leaves active views while its stored work and history are retained.',['Archive is not permanent deletion.','A self-service project restore control is not currently exposed. Contact an administrator instead of recreating the same project repeatedly.'],['project-access','favorites','reports']),
 guide('setup','Understand features awaiting administrator setup','Administration','Admin & automations','Distinguish a working feature from an integration that still needs configuration.','Administrators manage setup; everyone can read readiness guidance','Use a test environment for configuration checks before relying on production behavior.',[
  'Confirm the application’s database is configured; normal work and progress saves require it.',
  'For Microsoft sign-in, have the administrator supply the tenant/app credentials and matching callback configuration, then test the sign-in flow.',
  'Configure the scheduler secret and hosted schedule before relying on recurring work, overdue checks or automation recovery.',
  'Configure an email sender and test an invitation/reset delivery before expecting account email. In-app assignment notifications work independently; notification email/digests remain deferred.'
 ],'Users know which actions are ready and which need administrator work, rather than retrying an unavailable integration.',['Do not enter secret credentials into a task, public post or help search.','Disable shared demo access before storing real production data.'],['accounts','invitations','recurring','automation']),
];

export const helpGuideIds=new Set(helpGuides.map(g=>g.id));
export const helpScreenNames=['Today','My work','Projects','Calendar & timeline','Request intake','Time & attendance','Team workload','Capacity planning','Goals & roadmap','Idea board','Admin & automations','Reports','Profile & account'];
export function helpForScreen(screen:string){
 const mappings:[string,string][]=[['Today','today'],['My work','my-work'],['Projects','project-views'],['Calendar','calendar'],['Request','request-submit'],['Time & attendance','attendance'],['Team workload','team-workload'],['Capacity','capacity'],['Goals','goals'],['Idea board','ideas'],['Admin','automation'],['Reports','reports'],['Profile','profile']];
 return mappings.find(([name])=>screen.includes(name))?.[1]||'welcome';
}
export function onboardingGuides(role:HelpRole){
 if(role==='viewer')return ['welcome','profile','project-views','calendar','notifications','reports'];
 const basics=['welcome','profile','hierarchy','my-work','tasks','subtasks','time-logs','notifications'];
 if(role==='member')return basics;
 return [...basics,'project-create','project-access','capacity','automation',...(role==='admin'?['roles','invitations','setup']:[])];
}
export function searchHelp(query:string,category='All'){
 const terms=query.toLowerCase().trim().split(/\s+/).filter(Boolean);
 return helpGuides.filter(g=>(category==='All'||g.category===category)&&terms.every(term=>[g.title,g.summary,g.who,g.before,...g.steps,g.result,...g.tips].join(' ').toLowerCase().includes(term)));
}
