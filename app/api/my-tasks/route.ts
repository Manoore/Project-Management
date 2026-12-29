import { json, route } from '@/lib/api';
import { myTasks } from '@/lib/person-tasks';

/** Everything assigned to the signed-in person, past, current and future, and what others are doing on their tasks. */
export const GET = route(async (_req, user) => json({ tasks: await myTasks(user.id) }));
