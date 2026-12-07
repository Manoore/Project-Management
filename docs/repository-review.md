# Repository review and PeopleFlow improvements

Reviewed on 7 December 2026. All 31 repositories were successfully cloned as shallow, sparse reference checkouts under `work/reference-repos`, outside the PeopleFlow application. No dependency installation or upstream application was run. Their source trees can be inspected on demand.

## Review scope

Root documentation was reviewed across the collection. Deeper source inspection focused on Worklenz task-copy options, Kaneo import/duplicate controllers, AlianHub CSV rules, and Kanboard CSV field mapping and validation. This is a feature/workflow review, not a claim to have audited every source file.

| Repository | Pinned checkout | Review focus |
| --- | --- | --- |
| [makeplane/plane](https://github.com/makeplane/plane) | `3ad2c27f1c52` | Work views, cycles, modules, documents and triage |
| [aliansoftwareteam/AlianHub-Project-Management-System](https://github.com/aliansoftwareteam/AlianHub-Project-Management-System) | `a6fe6566b045` | CSV mapping, task reuse and business-team workflows |
| [Worklenz/worklenz](https://github.com/Worklenz/worklenz) | `9c4aea8080a1` | Import/export, task copying, resource planning and time reporting |
| [opf/openproject](https://github.com/opf/openproject) | `a66855ab9874` | Scheduling, work packages, dependencies and cost accountability |
| [Leantime/leantime](https://github.com/Leantime/leantime) | `71f76a580332` | Business goals, milestones and approachable planning |
| [taigaio/taiga-back](https://github.com/taigaio/taiga-back) | `ac6755fa83cb` | Agile API and permissions |
| [taigaio/taiga-front](https://github.com/taigaio/taiga-front) | `da8afa50b2a5` | Agile workflow navigation |
| [usekaneo/kaneo](https://github.com/usekaneo/kaneo) | `13b3671c18ba` | Import and duplicate-task implementation boundaries |
| [redmine/redmine](https://github.com/redmine/redmine) | `a813e89b568f` | Established issue and project structure |
| [operately/operately](https://github.com/operately/operately) | `54704dc6b177` | Goal ownership, progress check-ins and company context |
| [go-vikunja/vikunja](https://github.com/go-vikunja/vikunja) | `d8f9e6fe1f77` | Task scheduling and personal/team work |
| [kanboard/kanboard](https://github.com/kanboard/kanboard) | `e3107e894cd9` | CSV import validation and task duplication |
| [wekan/wekan](https://github.com/wekan/wekan) | `4102338946af` | Configurable boards, templates and imports |
| [kanbn/kan](https://github.com/kanbn/kan) | `9160a6347042` | Lightweight shared boards |
| [nextcloud/deck](https://github.com/nextcloud/deck) | `d70ff28a8de5` | Boards connected to a larger collaboration workspace |
| [ever-co/gauzy](https://github.com/ever-co/gauzy) | `ecfaba42257a` | Employee/project time and business operations |
| [frappe/erpnext](https://github.com/frappe/erpnext) | `0f8968cc7ed6` | Project work connected to business records |
| [odoo/odoo](https://github.com/odoo/odoo) | `bf89e0940641` | Modular business applications |
| [AppFlowy-IO/AppFlowy](https://github.com/AppFlowy-IO/AppFlowy) | `8fcee27d9bd9` | Documents, knowledge and collaborative workspaces |
| [frappe/gameplan](https://github.com/frappe/gameplan) | `49bb812a6525` | Organized team discussions |
| [bardsoftware/ganttproject](https://github.com/bardsoftware/ganttproject) | `b7b54f42c667` | Scheduling, dependencies, milestones and baselines |
| [LibrePlan/libreplan](https://github.com/LibrePlan/libreplan) | `3aff1ef4f94c` | Planning and resource allocation |
| [taskjuggler/TaskJuggler](https://github.com/taskjuggler/TaskJuggler) | `3b36c7996056` | Constraint-based scheduling |
| [super-productivity/super-productivity](https://github.com/super-productivity/super-productivity) | `2fc86d607ab1` | Daily personal planning and focused work |
| [chrisvel/tududi](https://github.com/chrisvel/tududi) | `440294b5d4c0` | Personal projects and organized task workflows |
| [BaldissaraMatheus/Tasks.md](https://github.com/BaldissaraMatheus/Tasks.md) | `8f43374183fb` | Simple Markdown task boards |
| [go-gitea/gitea](https://github.com/go-gitea/gitea) | `024115b22851` | Developer collaboration and issue/project organization |
| [gitlabhq/gitlabhq](https://github.com/gitlabhq/gitlabhq) | `d7b9a6176ab4` | Development workflow and planning integration |
| [hcengineering/platform](https://github.com/hcengineering/platform) | `a1dd19d4f769` | Collaboration architecture; upstream README says frozen |
| [mattermost-community/focalboard](https://github.com/mattermost-community/focalboard) | `a84bbb65e32e` | Board-based personal/team work; README says unmaintained |
| [plankanban/planka](https://github.com/plankanban/planka) | `2cf423824a09` | Board interaction reference; custom Community/Fair Use license |

## Decisions implemented in PeopleFlow

| User need | Implementation | Persistence and validation |
| --- | --- | --- |
| Bring existing work into a project | CSV upload/paste, column mapping, validation and review | Transactional PostgreSQL creation, one parent Story, 200-row limit, replay-safe request key |
| Reuse a task without redoing a checklist | Duplicate Task/Request with optional subtasks | Same Story/Epic, new incomplete work, creator ownership, cleared dates and hours |
| Find frequently used projects quickly | Personal stars and favorites filter | Account-scoped database rows and current project access checks |
| Spot delivery problems and plan dates | Existing local calendar/timeline/agenda and delivery attention batch | Shared task records, saved attention views, no duplicate calendar data |

## Boundaries

PeopleFlow retains its React/Next.js and Neon architecture. No upstream source code was embedded. Existing boards, hierarchy, time logs, notifications, templates and permission checks are reused. Licensing was kept separate: PLANKA has custom Community/Fair Use terms; Huly and standalone Focalboard explicitly flag frozen/unmaintained upstreams. No PeopleFlow code has been pushed for this local review batch.

## Further candidates

The collection also suggests deeper portfolio rollups, project budgets, richer typed custom fields, cross-project dependency visualization, approval workflows and import adapters for specific products. Those are candidates for future batches, not completed features in this batch. Microsoft SSO and email delivery remain deferred until their credentials/configuration are supplied.
