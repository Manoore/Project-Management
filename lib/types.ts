import type { Feature } from './features';
// Shared shapes used by the API and the browser.

export type ColumnType = 'status' | 'priority' | 'person' | 'date' | 'timeline' | 'text' | 'numbers' | 'checkbox';

/** done: counts as finished. blocked: counts as stuck (when unset, a label named Stuck or Blocked does). */
export interface Label { id: string; label: string; color: string; done?: boolean; blocked?: boolean }

export interface Column {
  id: string;
  title: string;
  type: ColumnType;
  width?: number;
  labels?: Label[]; // status and priority
  unit?: string;    // numbers
  role?: 'estimate' | 'actual' | 'due'; // numbers columns that hold task hours; the date column reports use as the due date
}

export interface Timeline { start: string; end: string }
export type CellValue = string | number | boolean | number[] | Timeline | null;

export type Role = 'admin' | 'member' | 'viewer';
export interface User {
  id: number; name: string; email: string; color: string; role: Role; department: string; hours_per_week: number;
  /** Who this person reports to: builds the CEO → VP → director → team chain. */
  manager_id?: number | null;
  /** Notification emails: their own choice, or null to follow the company default. */
  email_pref?: EmailPref | null;
  /** A named role an admin made, which limits the features this person can open. */
  custom_role_id?: number | null; role_name?: string | null; features?: Feature[] | null;
  /** Pages an admin turned off for everyone. */
  off?: Feature[];
  /** True when an admin limits projects by department and this person isn't an admin. */
  limited?: boolean;
}
/** A role an admin names, such as Clinic manager: whether its people can edit, and which features they can open. */
export interface CustomRole { id: number; name: string; base: 'member' | 'viewer'; features: Feature[]; people?: number }
export interface Settings {
  orgName: string; allowSignup: boolean;
  /** How people get notifications by email unless they choose otherwise. */
  emailDefault: EmailPref; allowedDomains: string[]; defaultRole: 'member' | 'viewer';
  goals: string[]; departments: string[]; rules: CompanyRules; locations: Location[];
  statusLabels: Label[]; priorityLabels: Label[]; handoffAccess: HandoffAccess;
  /** Pages turned off for everyone, admins included, such as during a pilot. */
  pagesOff: Feature[];
  /** People other than admins open only their department's projects and the ones they have work in. */
  limitByDepartment: boolean;
  /** Per company goal (priority): who owns it and the one number it is measured by. */
  goalDetails: Record<string, GoalDetail>;
  /** Region name to the person who runs it. Clinic tasks land in their My tasks. */
  regionManagers: Record<string, number>;
  /** The company's time zone (IANA name, such as America/Chicago). Decides when a day starts for due dates. Empty means UTC. */
  timeZone: string;
}
/** A company goal used as a CEO-level priority: its owner and its measure. */
export interface GoalDetail { owner_id: number | null; measure: string; target: string; current: string; updated_at: string | null }
/** A clinic, store or site that rollout projects reach. */
export interface Location { name: string; region: string;
  /** The clinic's lead, who can mark its clinic tasks done when a task says so. */
  lead_id?: number | null }
export type RolloutState = 'done' | 'confirmed';
export interface RolloutMark { item_id: number; location: string; state: RolloutState; updated_by: number | null; updated_at: string }
/** A region or clinic that a clinic task's owner or due date is set for. */
export interface PlanPlace { kind: 'region' | 'clinic'; place: string }
export interface PlacePlan extends PlanPlace { item_id: number; owner_id: number | null; due: string | null }
export type EmailPref = 'instant' | 'daily' | 'off';
export const EMAIL_PREFS: { id: EmailPref; label: string }[] = [
  { id: 'instant', label: 'Right away' },
  { id: 'daily', label: 'Once a day, as a summary' },
  { id: 'off', label: 'Off' },
];
export const DEFAULT_SETTINGS: Settings = { orgName: '', emailDefault: 'off', allowSignup: true, allowedDomains: [], defaultRole: 'member', goals: [], departments: [], locations: [], statusLabels: [], priorityLabels: [], handoffAccess: { visibility: 'involved', restrict: false, routes: [] }, pagesOff: ['dashboards', 'ideas'], limitByDepartment: false, goalDetails: {}, regionManagers: {}, timeZone: '', rules: { handoffTasks: true, confirmDays: 3, stuckAlerts: true, stuckDays: 3, overdueAlerts: true, overdueDays: 3 } };

export type MeasureFrequency = 'weekly' | 'monthly' | 'quarterly';
export interface Measure {
  id: string; name: string; target: string; baseline: string; current: string;
  frequency: MeasureFrequency; owner_id: number | null; updated_at: string | null;
  /** Where "now" comes from: typed in (empty), or worked out by the app from the scorecard or the tasks. */
  source?: MeasureSource;
}
export type MeasureSource = '' | 'clinics_at_goal' | 'compliance_avg' | 'tasks_done' | 'tasks_on_time';
export const MEASURE_SOURCES: { id: MeasureSource; label: string; clinics?: boolean }[] = [
  { id: '', label: 'Typed in by the person who updates it' },
  { id: 'clinics_at_goal', label: 'Clinics at the compliance goal, from the monthly scorecard', clinics: true },
  { id: 'compliance_avg', label: 'Average clinic compliance score, from the monthly scorecard', clinics: true },
  { id: 'tasks_done', label: 'Tasks done, out of all tasks in the project' },
  { id: 'tasks_on_time', label: "This month's tasks done by their due date" },
];
/** Project details that sit above the task list: why it exists and how success is measured. */
export interface Overview {
  goal: string; department: string; owner_id: number | null; sponsor_id: number | null;
  start: string; go_live: string; measures: Measure[]; locations: string[]; score_items: string[];
  /** Who the project reaches: everyone, whole regions (their clinics follow the Admin list), or picked clinics. */
  scope: ProjectScope; regions: string[];
  /** The compliance score, in percent, the project aims for. Scores sit at goal, coach (within 20 points) or training (below that). */
  compliance_goal: number;
}
export type ProjectScope = '' | 'company' | 'region' | 'clinic';
export const EMPTY_OVERVIEW: Overview = { goal: '', department: '', owner_id: null, sponsor_id: null, start: '', go_live: '', measures: [], locations: [], score_items: [], scope: '', regions: [], compliance_goal: 90 };
export interface Group { id: number; board_id: number; title: string; color: string; position: number; owner_id?: number | null }
export interface Item {
  id: number; board_id: number; group_id: number; name: string; position: number;
  values: Record<string, CellValue>; created_at: string; updated_at: string; update_count?: number;
  /** Only in the reply to marking a task stuck: who was told, or null when there was nobody to tell. */
  stuck_told?: string | null;
  /** Set on a subtask: the task it sits under, in the same project. */
  parent_id?: number | null;
  handoff?: HandoffPlan | null;
  /** Tasks in the same project that must be done before this one can start. */
  depends_on?: number[];
  /** A repeating task: when it is done, the next one is made with the next due date. */
  repeat?: Repeat | null;
  /** A clinic task: done at each clinic the project reaches, so it shows on the Rollout grid. */
  /** Who marks a clinic task done at each clinic: the region's manager (null) or the clinic's lead, with the manager confirming. */
  clinic_marker?: ClinicMarker | null;
  per_clinic?: boolean;
  /** Which of the project's clinics a clinic task is for. Unset: all of them. */
  clinic_scope?: ClinicScope | null;
}
/** A clinic task's own reach: whole regions and/or single clinics, within the project's clinics. */
export type ClinicMarker = 'lead';
export interface ClinicScope { regions: string[]; locations: string[] }
export type Repeat = 'daily' | 'weekly' | 'monthly' | 'quarterly';
export const REPEATS: { id: Repeat; label: string; short: string }[] = [
  { id: 'daily', label: 'Every day', short: 'Daily' }, { id: 'weekly', label: 'Every week', short: 'Weekly' },
  { id: 'monthly', label: 'Every month', short: 'Monthly' }, { id: 'quarterly', label: 'Every quarter', short: 'Quarterly' },
];
/** Set on a task that needs another team to confirm it once it is done. */
export interface HandoffPlan { to_user: number | null; to_team: string; ask: string; due_days: number }
export type HandoffStatus = 'open' | 'confirmed' | 'not_right';
export interface Handoff {
  id: number; board_id: number; item_id: number; confirm_item_id: number | null;
  from_user: number | null; to_user: number | null; from_team: string; to_team: string; ask: string;
  status: HandoffStatus; due: string | null; response: string; created_at: string; resolved_at: string | null;
  item_name?: string; board_name?: string;
}
/** Who sees handoffs, and which teams may hand work to which. */
export interface HandoffAccess {
  /** admins: only admins see the Handoffs page; involved: people see the handoffs their team or they send or receive; everyone: all of them. */
  visibility: 'admins' | 'involved' | 'everyone';
  /** When on, a task can only be handed to a team along one of the routes. */
  restrict: boolean;
  /** both: either team can hand off to the other. */
  routes: HandoffRoute[];
}
export interface HandoffRoute { from: string; to: string; both: boolean }
export interface CompanyRules {
  handoffTasks: boolean; confirmDays: number;
  stuckAlerts: boolean; stuckDays: number;
  overdueAlerts: boolean; overdueDays: number;
}
export const DEFAULT_RULES: CompanyRules = { handoffTasks: true, confirmDays: 3, stuckAlerts: true, stuckDays: 3, overdueAlerts: true, overdueDays: 3 };
export interface BoardSummary { id: number; workspace_id: number; name: string; position: number }
export interface Board extends BoardSummary { description: string; columns: Column[]; overview: Overview }
/** What a person starred, oldest first. */
export interface Favorites { boards: number[]; workspaces: number[] }
export interface DashboardSummary { id: number; workspace_id: number; name: string }
export interface Workspace { id: number; name: string; color: string; boards: BoardSummary[]; dashboards: DashboardSummary[] }

export type TriggerType = 'item_created' | 'status_change' | 'person_assigned';
export interface AutomationTrigger { type: TriggerType; columnId?: string; labelId?: string }
export type ActionType = 'set_status' | 'move_to_group' | 'notify' | 'assign_person' | 'set_date_today';
export interface AutomationAction { type: ActionType; columnId?: string; labelId?: string; groupId?: number; userId?: number; message?: string }
export interface Automation { id: number; board_id: number; trigger: AutomationTrigger; action: AutomationAction; enabled: boolean; runs: number }

export interface Update { id: number; item_id: number; user_id: number; body: string; created_at: string }
export interface Activity { id: number; item_id: number | null; user_id: number | null; text: string; created_at: string }
export interface Notification { id: number; item_id: number | null; board_id: number | null; text: string; read: boolean; created_at: string; item_name?: string; board_name?: string }

export type WidgetType = 'numbers' | 'chart' | 'battery' | 'workload' | 'list';
export interface Widget {
  id: string; type: WidgetType; title: string;
  columnId?: string;           // status/numbers/person column title match, resolved per board
  chart?: 'bar' | 'pie';
  aggregate?: 'count' | 'sum' | 'avg';
  filter?: 'overdue' | 'due_week' | 'all';
}
export interface Dashboard extends DashboardSummary { board_ids: number[]; widgets: Widget[] }
/** A dashboard as the picker shows it: what it covers and how that work stands. */
export interface DashboardCard {
  id: number; name: string; workspace_id: number; workspace: string; workspace_color: string;
  boards: { id: number; name: string }[]; widgets: string[];
  items: number; done: number; overdue: number; stuck: number; people: number; updated_at: string | null;
}

export const PALETTE = [
  '#1f9d6b', '#f2a93b', '#e0505b', '#3b7ddd', '#8a63d2', '#16a3a8',
  '#e86fa8', '#7cb342', '#f07c2e', '#5c6bc0', '#a0785a', '#9aa5b1',
];

export const STATUS_LABELS: Label[] = [
  { id: 's_todo', label: 'Not started', color: '#9aa5b1' },
  { id: 's_doing', label: 'In progress', color: '#f2a93b' },
  { id: 's_stuck', label: 'Stuck', color: '#e0505b', blocked: true },
  { id: 's_done', label: 'Done', color: '#1f9d6b', done: true },
];

export const PRIORITY_LABELS: Label[] = [
  { id: 'p_low', label: 'Low', color: '#7fb3e8' },
  { id: 'p_med', label: 'Medium', color: '#5c6bc0' },
  { id: 'p_high', label: 'High', color: '#3a2f8f' },
  { id: 'p_crit', label: 'Critical', color: '#b3261e' },
];

/** The widest a Table column can be made, in pixels. */
export const MAX_COLUMN_WIDTH = 1200;

export const COLUMN_TYPES: { type: ColumnType; name: string; hint: string }[] = [
  { type: 'status', name: 'Status', hint: 'Track progress with colored labels' },
  { type: 'person', name: 'Person', hint: 'Assign owners' },
  { type: 'date', name: 'Date', hint: 'Due dates and deadlines' },
  { type: 'timeline', name: 'Timeline', hint: 'Start and end dates' },
  { type: 'priority', name: 'Priority', hint: 'Rank importance' },
  { type: 'text', name: 'Text', hint: 'Free-form notes' },
  { type: 'numbers', name: 'Numbers', hint: 'Budgets, estimates, totals' },
  { type: 'checkbox', name: 'Checkbox', hint: 'Simple yes or no' },
];

export type IdeaKind = 'project' | 'feature' | 'improvement';
export type IdeaStage = 'idea' | 'review' | 'approved' | 'not_started' | 'converted' | 'rejected';
export interface Idea {
  id: number; title: string; description: string; kind: IdeaKind; stage: IdeaStage; priority: 'low' | 'medium' | 'high' | 'critical';
  owner_id: number | null; submitted_by: number | null; workspace_id: number | null; board_id: number | null;
  details: Record<string, string>; created_at: string; updated_at: string; board_name?: string | null;
}
export const IDEA_STAGES: { id: IdeaStage; label: string; color: string }[] = [
  { id: 'idea', label: 'Idea', color: '#8a63d2' },
  { id: 'review', label: 'Under review', color: '#f2a93b' },
  { id: 'approved', label: 'Approved', color: '#3b7ddd' },
  { id: 'not_started', label: 'Not started', color: '#9aa5b1' },
  { id: 'converted', label: 'Now a project', color: '#1f9d6b' },
  { id: 'rejected', label: 'Not pursuing', color: '#c8333f' },
];
export const IDEA_KINDS: { id: IdeaKind; label: string }[] = [
  { id: 'project', label: 'Project' }, { id: 'feature', label: 'Feature' }, { id: 'improvement', label: 'Improvement' },
];

export type ReviewDecision = 'continue' | 'adjust' | 'pause';
export interface Review {
  id: number; board_id: number; board_name?: string; due: string; status: 'open' | 'decided';
  notes: string; decision: ReviewDecision | null; decided_by: number | null; decided_at: string | null;
}

/** A checklist step under a task. Subtasks don't count toward project health. */
