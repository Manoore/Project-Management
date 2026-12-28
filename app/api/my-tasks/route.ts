import { json, route } from '@/lib/api';
import { tasksOfPeople } from '@/lib/person-tasks';

/** Everything assigned to the signed-in person: past, current and future. */
export const GET = route(async (_req, user) => json({ tasks: await tasksOfPeople([user.id]) }));
