'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Icon } from './Icon';

/** One question and its answer. Steps render as a numbered list, tips as a short note. */
type Entry = { q: string; a: string[]; steps?: string[]; link?: { href: string; label: string } };
type Section = { id: string; title: string; intro: string; entries: Entry[] };

const SECTIONS: Section[] = [
  {
    id: 'start', title: 'Getting started', intro: 'The few things to set up first, in order.',
    entries: [
      {
        q: 'How do I start using PlanAscend?',
        a: ['Set up the lists people pick from, create a project, then add its tasks. Everything else (health, Company view, reports) fills in from the tasks.'],
        steps: [
          'An admin opens Admin → Dropdown lists and adds the departments and clinics with their regions.',
          'Click New project at the top of the sidebar, name it and pick a department.',
          'On the project\'s Overview tab, pick the department, owner, start and go-live dates, and set who it reaches.',
          'Add at least one success measure so everyone knows what done looks like.',
          'Open the Table tab and add a task per row, with a person, status, due date and estimated hours.',
        ],
      },
      {
        q: 'Can I create a project from Excel?',
        a: ['Yes. Click New project, choose Import from Excel and pick a filled-in project sheet. Use Download sample Excel, right beside the file picker, to see the layout.',
          'The sheet has four parts: the project, its success measures, its scorecard questions, and its phases and tasks. Before anything is created you see what will be made and what will be left out, such as names that are not people in PlanAscend yet or clinics that are not in Admin.'],
      },
      {
        q: 'Can I try it with sample data first?',
        a: ['Yes. An admin can open Admin → General and click Load demo data. It adds a "Demo company" department with 5 projects, 10 people, 12 clinics in 4 regions, measures, handoffs and scores. Remove demo data takes it away again without touching your own projects.'],
        link: { href: '/admin', label: 'Open Admin' },
      },
      {
        q: 'How do I become an admin?',
        a: [
          'The first account ever created is an admin. Admins can make anyone an admin under Admin → Members.',
          'If nobody can do that for you, the person who runs the server can set ADMIN_SETUP_CODE (16 or more characters) in Vercel and redeploy. You then click your name at the bottom left, choose Become admin and enter the code. Remove the setting afterwards.',
        ],
      },
    ],
  },
  {
    id: 'blocks', title: 'Departments, projects and measures', intro: 'The building blocks and how they fit together.',
    entries: [
      { q: 'What is a department?', a: ['A folder in the sidebar that groups the projects one department runs, such as Operations or Marketing. An admin keeps the list of departments in Admin → Dropdown lists, and every department dropdown uses it. Pick one when you create a project and it appears in the sidebar, or add it with the + next to Departments. To move a project, change the department on its Overview tab and it moves in the sidebar too. Departments used to be called workspaces.'] },
      { q: 'What is a project?', a: ['One piece of work with a goal and an end date, such as "Open Elm Grove clinic". Each project has an Overview (details, health, phases, measures) and views of its tasks: Table, Kanban, Calendar, Timeline and Rollout.'] },
      { q: 'What are phases?', a: ['Phases are the groups of tasks on the Table, such as Prepare, Pilot and Full rollout. On the Overview, click a phase name to rename it, use Add phase for a new one, and click the rest of the row (or Tasks →) to see only that phase\'s tasks on the Table. Each phase shows how many of its tasks are done.'] },
      { q: 'Can I see the tasks behind a number on the Overview?', a: ['Yes. Every number on a project\'s Overview opens its tasks: Overdue, Stuck, Hours planned and used, the next date, "2 of 6 tasks done", the open count, the reasons under the health label, and each phase\'s count. The Table then shows only those tasks, with a "Showing: …" tag at the top. Click its ✕ to see every task again.'] },
      { q: 'What is a success measure?', a: ['The number that shows the project worked, for example "Patient wait time" from a baseline of 25 minutes to a target of 10. Each measure has a target, a starting value, the current value, how often it should be updated (weekly, monthly or quarterly) and who updates it. A measure that misses its update shows as "needs update" in Company view.'] },
      { q: 'How is a project\'s health worked out?', a: ['From the tasks, not from a meeting. Not started means no task has begun. On track means tasks are on plan. At risk means it is slipping but can recover (for example a task overdue or stuck, or go-live close with little done). Behind means it will miss its date. Done means every task is done. The reasons are listed under the badge.'] },
      { q: 'How do I delete a project?', a: ['Open the project\'s Overview and use Delete project at the bottom, or the ⋯ menu at the top right of the project. Only the project owner or an admin can do this. The project goes to the trash with all its tasks, phases and measures, and an admin can restore it from Admin → Trash for 30 days.'] },
    ],
  },
  {
    id: 'scope', title: 'Clinics, regions and scope', intro: 'For work that reaches one clinic, a few regions or the whole company.',
    entries: [
      {
        q: 'How do I add my clinics and regions?',
        a: ['Admin → Dropdown lists → Clinics. Type a clinic name and its region and click Add. Clinics are listed under their region.'],
        steps: ['Click a clinic or region name to rename it. The new name carries through to every project, rollout check and score.', 'Use the dropdown next to a clinic to move it to another region, or pick "+ New region…".', 'The trash button removes a clinic.'],
      },
      { q: 'What does "Reaches" on a project mean?', a: ['It is the project\'s scope. Company-wide reaches every clinic. Regions reaches every clinic in the regions you tick. Clinics reaches only the clinics you pick. Company-wide and region-wide projects update by themselves when a clinic is added, moved or removed in Admin.'] },
      { q: 'Where does the scope show up?', a: ['The Region and Clinic filters on Company view, Workload, Report and Scorecards use it, the Rollout tab shows a column per clinic the project reaches, and monthly scorecards are collected per clinic.'] },
      { q: 'What is the Rollout tab?', a: ['A grid with the project\'s action items down the side and its clinics across the top. Each clinic checks off its own cell, so you can see at a glance which sites are done, in progress or not started. A main task with subtasks is bold with its subtasks indented under it, and shows how many of them each clinic has done.'] },
      { q: 'Can each region or clinic have its own owner and due date?', a: ['Yes. On the Rollout tab, each cell shows who does the task there and by when. Click them to change them. Setting a region sets every clinic in it; click the region at the top to open its clinics and give a single one its own. To see one task\'s regions in a list, click its Task due date, then Set owners and dates by region. Task owner and Task due are for the task as a whole; click either to change them, for its subtasks too. Setting a main task sets all its subtasks too; change one subtask from its own row afterwards.', 'To assign every task and subtask of a region or clinic, click Assign all under its name. For one phase, click Set owners and dates, pick a phase (it is filled in when the rollout has only one) and a region or clinic, and apply. The owner sees those clinics in My tasks and marks them done there. Where no owner is set, the regional manager or clinic lead does it, and where no date is set, the task\'s own due date counts.'] },
    ],
  },
  {
    id: 'tasks', title: 'Tasks and daily work', intro: 'Adding, updating and finishing work.',
    entries: [
      { q: 'How do I add and update tasks?', a: ['On the Table tab, type in the "Add task" row of a phase and press Enter. Click any cell to change the person, status, dates, priority or hours. Open a task to write updates and see its activity log.'] },
      { q: 'How do I add subtasks?', a: ['In the Table, click the small arrow beside a task name and type in "+ Add subtask", or open the task and use its Subtasks tab. A subtask is a full task: it has its own status, owner, due date, hours and updates, and it shows as an indented row under its parent. Subtasks count in My tasks, Workload, overdue counts and the scorecards like any other task. The "1/3" counter on the parent shows how many are done.'] },
      { q: 'How do I assign many tasks at once?', a: ['On the Table, tick the tasks (or tick the box in a phase\'s header row to pick all its tasks) and click Assign to… in the bar at the bottom. Pick one or more people, choose whether to add them to who is there or replace them, and click Assign. Each person gets one notification.'] },
      { q: 'What happens when I click I\'m stuck?', a: ['In My tasks, click I\'m stuck beside a task and say what you need. The task shows as stuck and the project owner gets a notification with your note. If the project has no owner, or you are the owner, it goes to the phase owner, or to your manager. Changing a task\'s status to Stuck on the project sends the same alert.'] },
      { q: 'Can a task repeat?', a: ['Yes. Open the task, go to its Details tab and pick Repeats: every day, week, month or quarter. When it is marked done, the next one appears in the same phase with the same owner and the next due date, back at the start. Its subtasks come along too. A ↻ tag on the row shows it repeats. In the Excel sheet, put Daily, Weekly, Monthly or Quarterly in the Repeats column.'] },
      { q: 'Can one project have corporate tasks and clinic tasks?', a: ['Yes. On the Overview, set Reaches to Company-wide, Regions or Clinics. Then open each task that every clinic must do, go to its Details tab and tick Track at each clinic. Only those tasks, and their subtasks, show on the Rollout tab and count toward each clinic\'s compliance. The rest are corporate tasks and stay on the Table. Under the tick you can also say which clinics a task is for: all of the project\'s clinics, some regions, or some clinics. At other clinics its cell is greyed out and it doesn\'t count toward their score. To set a whole phase at once, tick the box in the phase\'s header row to select its tasks, then click Track at each clinic in the bar at the bottom. A project for head office only can use Reaches: Corporate, which has no Rollout tab.'] },
      { q: 'Who marks clinic tasks done, and where do they see them?', a: ['In Admin, under Dropdown lists then Clinics, pick a Regional manager for each region and, if you like, a Clinic lead for each clinic. A regional manager sees their clinics\' open clinic tasks in My tasks, one block per clinic, with a Mark done button. On a clinic task\'s Details tab, Who marks each clinic done can be Regional manager or Clinic lead. With Clinic lead, the lead marks it done in My tasks and the regional manager gets a Confirm button. A clinic with no lead falls back to its regional manager. On the Rollout tab, click a region at the top to open its clinics and mark them. In the Excel sheet, put Yes in the Each clinic column and Regional manager or Clinic lead in Marked by.'] },
      { q: 'What do the different views do?', a: ['Table is the full list. Drag the line at the right of any column heading to make that column wider or narrower, or double-click it to show its text in full and again to go back; the names on Timeline and Rollout work the same way. Kanban shows cards by status, and dragging a card changes its status. Calendar places tasks on their due dates. Timeline shows tasks with a start and end as bars. Rollout is the clinic grid.'] },
      { q: 'Why does it ask for actual hours when I finish a task?', a: ['Planned and used hours feed the Overview and Workload, so you can see where estimates were off. You can skip it.'] },
      { q: 'What is My projects?', a: ['The first page everyone sees: the projects you own or have tasks in, with each one\'s status, progress, your own open and overdue tasks, and the next date. Click a number to open those tasks.'] },
      { q: 'What is My tasks?', a: ['Your own page, used to be called My week. This week shows what is overdue, what is due soon and what waits for your confirmation, with buttons to mark a task done or say you are stuck. Tick "Show done tasks" to see finished ones, or narrow it by task name, status, project or clinic at the top.'], link: { href: '/', label: 'Open My tasks' } },
      { q: 'Can I see my tasks on a calendar?', a: ['Yes. Open My tasks and switch to Calendar at the top right. It shows one week, Monday to Sunday, with each task on its due date. Use the arrows for last week and next week, pick any date to jump to its week, and click This week to come back. Past weeks keep finished tasks, crossed out. Work that is overdue from earlier weeks is listed above the current week.'], link: { href: '/?view=calendar', label: 'Open the calendar' } },
      { q: 'How do I see all my tasks, past and future?', a: ['Open My tasks and switch to All my tasks at the top right. It lists every task and subtask assigned to you in any project. Current is overdue, due this week or already started; Future is not started and due later or without a date; Past is finished. Filter by status, date, project, priority or clinic, and click a column title to sort.'] },
      { q: 'How do I see who has the subtasks of my task?', a: ['On My tasks, each of your tasks shows its subtasks underneath with who has each one, its status and due date. On All my tasks you can also split the list at the top: My tasks, My subtasks (assigned to you, even on someone else\'s task) and Others\' subtasks (steps of your tasks that someone else has, or nobody yet).'], link: { href: '/?view=all', label: 'Open All my tasks' } },
      { q: 'How do notifications work?', a: ['The bell in the sidebar shows when someone assigns you a task, someone is stuck on a project you own, a handoff reaches you, or a task is overdue or stuck for too long. Click one to open it.'] },
    ],
  },
  {
    id: 'company', title: 'Company-wide pages', intro: 'Seeing every project at once.',
    entries: [
      { q: 'What is Company view?', a: ['Every project on one page with its health, progress, first success measure and next date. Group it by department or by individual with the switch at the top, filter by individual, department, region or clinic, and click a count (At risk, Tasks stuck…) to show only those projects. Needs attention on the right lists what you would otherwise chase in a meeting.'], link: { href: '/company', label: 'Open Company view' } },
      { q: 'How do I show Company view only to leadership?', a: ['Admin → Roles. Untick Company view on the Member role (and any role that shouldn\'t see it), then add a role such as "Leadership" with it ticked and give it to your leaders in Admin → Members. Everyone else still has My projects.'] },
      { q: 'What is My team?', a: ['A manager\'s dashboard. It shows what is overdue, stuck, due this week and finished across your people, a Needs attention list with what each stuck person asked for, and one row per person with their open work and hours. Click any number to list its tasks at the bottom, where you can filter by person, status, date, project and more. It appears once someone reports to you, which an admin sets in Admin → Members. If your people have teams of their own, switch to Everyone under me. Admins can also pick Whole company.'], link: { href: '/team', label: 'Open My team' } },
      { q: 'What is Workload?', a: ['One page with two views. Who has room shows each department\'s people, their weekly hours against what is planned for them, and the projects the department runs. Who has what counts the tasks each department or person has, by status or phase. Use it to spot who is overloaded before work slips.'] },
      { q: 'What are handoffs?', a: ['When one department finishes its part, the task can be handed to the next department, who confirms they have picked it up. The Handoffs page shows what is waiting and what is stuck. Admins choose who can see handoffs and which departments can hand to which (one way or both ways) under Admin → Handoffs.'] },
      { q: 'How do I send a task to another department?', a: ['Open the task and click Send to another department at the top. Pick the department and the person, say what you need from them, set a due date and add any notes, then Send request. They get a task of their own and a notification, the request shows on the Handoffs page, and you are told when they finish it or say it is not right yet.', 'To have a task go to another department automatically once it is done instead, use Needs confirmation on the task\'s Details tab.'] },
      { q: 'How do I see how many tasks each department or person has?', a: ['Open Workload in the sidebar and switch to Who has what. Choose Rows (Department, Person, Project or Phase) and Split by (Status or Phase), and narrow it with the Project and Department filters or Hide done. Click any number to see the tasks behind it, and click a task to open it.'] },
      { q: 'What are Scorecards?', a: ['Monthly yes/no checks per clinic for projects that roll out a standard (for example "patient greeted within 1 minute"), rolled up by region, plus a quarterly review where the project owner records notes and a decision every 90 days from the start date.'] },
      { q: 'What are Ideas?', a: ['A place for anyone to suggest a project. When an idea is approved it can be turned into a project with its details filled in.'] },
      { q: 'Why don\'t I see Dashboards or Ideas?', a: ['They start turned off for everyone while the team gets used to the basics. An admin can turn either one back on in Admin → Roles → Pages for everyone.'] },
      { q: 'What are Dashboards?', a: ['Pages of charts and lists built from one or more projects. The Dashboards page shows a card for each dashboard with what it covers; pick one to open it underneath. Create one with the + next to a department.'] },
    ],
  },
  {
    id: 'admin', title: 'Admin and access', intro: 'Settings only admins can change.',
    entries: [
      { q: 'How do I give someone a role?', a: ['Admin → Members, then pick their role in the dropdown. Admin can change everything, Member can edit work, Viewer can look but not change anything. Your own named roles appear in the same dropdown.'] },
      { q: 'How do I limit what someone can see?', a: ['Admin → Roles. Add a role (for example "Clinic manager"), choose whether it can edit, and untick the pages it should not open (Company view, Workload, Handoffs, Scorecards, Report, Ideas, Dashboards). Then give it to people under Members. Everyone can always use My tasks and the projects they work on.'] },
      { q: 'How do I add automation rules?', a: ['Only admins can. Open Admin → Automation rules, choose a project and click Add rule, or click Automate at the top of a project. A rule is "when this happens, do that", for example "when Status changes to Done, move the task to Completed". Rules can be switched off or deleted from the same list.'] },
      { q: 'Can I limit which projects people see?', a: ['Yes. In Admin → Members, pick a department next to each person, then turn on Limit projects by department. People then open only their department\'s projects, plus any they own or have work in, including a phase, a handoff or a clinic they run. Admins open everything. A project\'s department is set on its Overview tab, and one with no department is open only to its owner, the people working in it and admins.'] },
      { q: 'How do I keep a project or department handy?', a: ['Point at it in the sidebar and click the star, or use the star at the top of a project. It then shows under Favorites at the top of the list. Click a favorite department to open its projects right there. Your favorites are yours alone; click the star again to take one off.'] },
      { q: 'Where do I change the dropdown choices?', a: ['Admin → Dropdown lists holds departments, clinics and the default status options for new projects. Projects pick their department from these lists.'] },
      { q: 'How do people sign up?', a: ['Admin → Sign-up & access controls whether new people can create an account and which email domains are allowed. Admin → Members sets each person\'s role and can create a password reset link for someone who forgot theirs.'] },
    ],
  },
];

/** Help & questions: every feature explained, with a search over all answers. */
export function HelpView() {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const sections = useMemo(() => SECTIONS.map((s) => ({
    ...s,
    entries: s.entries.filter((e) => !q || [e.q, ...e.a, ...(e.steps ?? [])].join(' ').toLowerCase().includes(q)),
  })).filter((s) => s.entries.length), [q]);
  const count = sections.reduce((n, s) => n + s.entries.length, 0);

  return (
    <div className="page-pad help">
      <h1>Help &amp; questions</h1>
      <p className="muted">How PlanAscend works, page by page. Click a question to open its answer.</p>
      <div className="help-search search"><Icon name="search" size={15} />
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search help, e.g. phases, region, admin" aria-label="Search help" />
      </div>
      {!q && (
        <nav className="help-toc" aria-label="Help topics">
          {SECTIONS.map((s) => <a key={s.id} href={`#${s.id}`}>{s.title}</a>)}
        </nav>
      )}
      {q && <p className="muted small">{count} {count === 1 ? 'answer' : 'answers'} for &ldquo;{query.trim()}&rdquo;</p>}
      {sections.map((s) => (
        <section key={s.id} id={s.id} className="help-section">
          <h2>{s.title}</h2>
          <p className="muted small">{s.intro}</p>
          {s.entries.map((e) => (
            <details key={e.q} className="help-item" open={!!q}>
              <summary>{e.q}</summary>
              {e.a.map((p) => <p key={p}>{p}</p>)}
              {e.steps && <ol>{e.steps.map((x) => <li key={x}>{x}</li>)}</ol>}
              {e.link && <Link className="link-btn" href={e.link.href}>{e.link.label} →</Link>}
            </details>
          ))}
        </section>
      ))}
      {!count && <p className="muted">Nothing matches. Try another word, or ask an admin.</p>}
    </div>
  );
}
