// Who may make changes that remove work. Shared by the API and the browser.
import type { User } from './types';

/** Who may delete a project, its phases or its columns, delete many tasks at once, or hand the project to a new owner: its owner and admins. */
export function canManageProject(user: Pick<User, 'id' | 'role'>, ownerId: number | null | undefined) {
  return user.role === 'admin' || (user.role !== 'viewer' && !!ownerId && ownerId === user.id);
}

/** Deleting more tasks than this at once needs the project owner or an admin. */
export const BULK_DELETE_LIMIT = 20;
