import type { ListedTask } from './task-list';

/** How far back My team goes for finished work. */
export const FINISHED_DAYS = 90;
export interface TeamPerson { id: number; name: string; department: string; hours_per_week: number; /** Project hours planned for this week. */ planned: number }
export interface TeamData { people: TeamPerson[]; tasks: ListedTask[] }
