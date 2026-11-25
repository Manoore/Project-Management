export const workItemTypes = ['Epic','Story','Task','Request'] as const;
export type WorkItem = {taskType?:string;storyId?:number|null;storyTitle?:string|null;rootEpicId?:number|null;rootEpicTitle?:string|null;epicId?:number|null;epicTitle?:string|null;subtaskCount?:number;subtaskCompleted?:number;childCount?:number;childCompleted?:number;loggedMinutes?:number; id: number; title: string; projectName: string; projectId?: number | null; workflowStateId?: number | null; moduleId?: number | null; owner: string; priority: string; status: string; dueDate: string | null;startDate?:string|null;estimateMinutes?:number|null; completed: boolean; updatedAt?: string; canEdit?: boolean; description?: string; labels?: string[]; cycleId?: number | null };
export const taskStatuses = ['To do', 'In progress', 'Review', 'Done'];
export const taskPriorities = ['Low', 'Normal', 'High', 'Urgent'];
export function validateTaskInput(body: Record<string, unknown>) {
  if ('taskType' in body && !workItemTypes.includes(body.taskType as typeof workItemTypes[number])) return 'Choose Epic, Story, Task, or Request';
  if ('epicId' in body && body.epicId!==null && (!Number.isInteger(body.epicId)||Number(body.epicId)<1||Number(body.epicId)>2147483647))return 'Choose a valid epic';
  if ('storyId' in body && body.storyId!==null && (!Number.isInteger(body.storyId)||Number(body.storyId)<1||Number(body.storyId)>2147483647))return 'Choose a valid story';
  if(body.taskType==='Epic'&&(body.epicId!=null||body.storyId!=null))return 'Epics cannot have a parent';
  if(body.taskType==='Story'&&body.storyId!=null)return 'Stories belong to epics, not other stories';
  if(['Task','Request'].includes(String(body.taskType))&&body.epicId!=null)return 'Tasks belong to stories, not directly to epics';
  if(body.projectName&&body.projectName!=='General'&&body.taskType==='Story'&&!body.epicId)return 'Choose a parent epic for this story';
  if(body.projectName&&body.projectName!=='General'&&['Task','Request'].includes(String(body.taskType))&&!body.storyId)return 'Choose a parent story for this task';
  if ('estimateMinutes' in body && body.estimateMinutes!==null && (typeof body.estimateMinutes!=='number'||!Number.isInteger(body.estimateMinutes)||body.estimateMinutes<0||body.estimateMinutes>100000))return 'Use an estimate of 0–100000 minutes';
  if ('startDate' in body && body.startDate!==null && body.startDate!=='' && !validCalendarDate(body.startDate))return 'Choose a valid start date';
  if(body.startDate&&body.dueDate&&String(body.startDate)>String(body.dueDate))return 'Start date must be on or before the due date';
  if ('expectedUpdatedAt' in body && (typeof body.expectedUpdatedAt !== 'string' || body.expectedUpdatedAt.length>50 || !/^\d{4}-\d{2}-\d{2}[T ]/.test(body.expectedUpdatedAt) || !Number.isFinite(Date.parse(body.expectedUpdatedAt)))) return 'Use the current task revision';
  if ('moduleId' in body && body.moduleId !== null && (typeof body.moduleId !== 'number' || !Number.isInteger(body.moduleId) || body.moduleId < 1 || body.moduleId > 2147483647)) return 'Choose a valid module';
  if ('workflowStateId' in body && body.workflowStateId !== null && (typeof body.workflowStateId !== 'number' || !Number.isInteger(body.workflowStateId) || body.workflowStateId < 1 || body.workflowStateId > 2147483647)) return 'Choose a valid workflow stage';
  if ('owner' in body && (typeof body.owner !== 'string' || !body.owner.trim() || body.owner.trim().length > 200)) return 'Choose a valid assignee';
  if ('description' in body && (typeof body.description !== 'string' || body.description.length > 10000)) return 'Use a description up to 10,000 characters';
  if ('labels' in body && (!Array.isArray(body.labels) || body.labels.length > 10 || body.labels.some(label => typeof label !== 'string' || !label.trim() || label.trim().length > 30))) return 'Use up to 10 labels of 1–30 characters each';
  if ('cycleId' in body && body.cycleId !== null && (!Number.isSafeInteger(body.cycleId) || Number(body.cycleId) < 1)) return 'Choose a valid cycle';
  if ('title' in body && (typeof body.title !== 'string' || !body.title.trim() || body.title.trim().length > 200)) return 'Use a task title of 1–200 characters';
  if ('priority' in body && !taskPriorities.includes(String(body.priority))) return 'Choose a valid priority';
  if ('status' in body && !taskStatuses.includes(String(body.status))) return 'Choose a valid status';
  if ('dueDate' in body && body.dueDate !== null && body.dueDate !== '') {
    if (typeof body.dueDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(body.dueDate) || !Number.isFinite(Date.parse(body.dueDate)) || new Date(body.dueDate).toISOString().slice(0, 10) !== body.dueDate) return 'Choose a valid due date';
  }
  return null;
}

export function normalizeTaskLabels(labels: string[]) { return Array.from(new Set(labels.map(label => label.trim()))); }
export function validCalendarDate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}
export function validateCycleInput(body: Record<string, unknown>, partial = false) {
  if ((!partial || 'name' in body) && (typeof body.name !== 'string' || !body.name.trim() || body.name.trim().length > 100)) return 'Use a cycle name of 1–100 characters';
  if ((!partial || 'startDate' in body) && !validCalendarDate(body.startDate)) return 'Choose a valid start date';
  if ((!partial || 'endDate' in body) && !validCalendarDate(body.endDate)) return 'Choose a valid end date';
  if (typeof body.startDate === 'string' && typeof body.endDate === 'string' && body.endDate < body.startDate) return 'End date must be on or after start date';
  if ('archived' in body && typeof body.archived !== 'boolean') return 'Archive state must be true or false';
  return null;
}

export function formatWorkMinutes(minutes:number){return `${Math.floor(minutes/60)}h ${Math.round(minutes%60)}m`;}
