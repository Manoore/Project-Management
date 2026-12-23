import { q, tx } from './db';
import { getSettings, mailReady, MailError, sendMail, siteOrigin } from './auth';
import type { EmailPref } from './types';

/**
 * Emails people their in-app notifications. Each notification is emailed at most once: it is claimed
 * (emailed_at set) before sending, so two servers never send the same one. People choose right away,
 * a daily summary or off; with no choice they follow the company default an admin sets.
 * Only notifications from the last two days are sent, so turning emails on doesn't mail old ones.
 */

type Pending = { id: number; user_id: number; email: string; name: string; text: string; board_id: number | null; board_name: string | null; item_name: string | null; created_at: string };

let running = false;
/** Set when a send was asked for while one was running, so the running one goes round again. */
let again = false;

async function claim(pref: EmailPref, fallback: EmailPref): Promise<Pending[]> {
  return tx(async (c) => {
    const { rows } = await c.query<Pending>(
      `WITH picked AS (
         SELECT n.id FROM wm_notifications n JOIN wm_users u ON u.id = n.user_id
         WHERE n.emailed_at IS NULL AND NOT n.read AND n.created_at > NOW() - INTERVAL '2 days'
           AND COALESCE(u.email_pref, $2) = $1
         ORDER BY n.id LIMIT 500 FOR UPDATE OF n SKIP LOCKED)
       UPDATE wm_notifications n SET emailed_at = NOW() FROM picked, wm_users u
       WHERE n.id = picked.id AND u.id = n.user_id
       RETURNING n.id, n.user_id, u.email, u.name, n.text, n.board_id, n.created_at,
         (SELECT name FROM wm_boards WHERE id = n.board_id) AS board_name,
         (SELECT name FROM wm_items WHERE id = n.item_id) AS item_name`, [pref, fallback]);
    return rows;
  });
}

function compose(list: Pending[], origin: string, digest: boolean) {
  const first = list[0];
  const lines = list
    .sort((a, b) => a.created_at < b.created_at ? -1 : 1)
    .map((n) => `- ${n.text}${n.board_name ? ` (${n.board_name})` : ''}${n.board_id ? `\n  ${origin}/boards/${n.board_id}` : ''}`);
  const subject = digest
    ? `PlanAscend: your daily summary (${list.length} ${list.length === 1 ? 'update' : 'updates'})`
    : list.length === 1 ? `PlanAscend: ${first.text}`.slice(0, 150) : `PlanAscend: ${list.length} new notifications`;
  const text = `Hi ${first.name.split(' ')[0]},\n\n${digest ? 'Here is what happened in PlanAscend since your last summary:' : 'You have new notifications in PlanAscend:'}\n\n${lines.join('\n')}\n\nOpen PlanAscend: ${origin}/\n\nTo change how often you get these emails, open your name at the bottom left of PlanAscend and choose Email notifications.`;
  return { subject, text };
}

/** Sends everything waiting for this choice, in batches, until none is left or the provider says slow down. */
async function send(pref: EmailPref) {
  const origin = siteOrigin();
  if (!mailReady() || !origin) return;
  const { emailDefault } = await getSettings();
  for (let round = 0; round < 50; round++) {
    const claimed = await claim(pref, emailDefault);
    if (!claimed.length) return;
    const byUser = new Map<number, Pending[]>();
    for (const n of claimed) byUser.set(n.user_id, [...(byUser.get(n.user_id) ?? []), n]);
    let slowDown = false;
    for (const list of byUser.values()) {
      if (slowDown) {
        // The provider asked us to slow down: hand these back for the next run.
        await q('UPDATE wm_notifications SET emailed_at = NULL WHERE id = ANY($1)', [list.map((n) => n.id)]);
        continue;
      }
      const { subject, text } = compose(list, origin, pref === 'daily');
      try {
        await sendMail(list[0].email, subject, text, { userId: list[0].user_id, kind: pref === 'daily' ? 'daily summary' : 'notification' });
      } catch (e) {
        if (e instanceof MailError && e.status === 429) {
          slowDown = true;
          await q('UPDATE wm_notifications SET emailed_at = NULL WHERE id = ANY($1)', [list.map((n) => n.id)]);
        }
        // Other failures stay in the email log; the notification is still in the app.
      }
    }
    if (slowDown) return;
  }
}

/** Emails waiting notifications to people who want them right away. Cheap when there are none. */
export async function sendInstantEmails() {
  if (!mailReady()) return;
  if (running) { again = true; return; }
  running = true;
  try {
    do { again = false; await send('instant'); } while (again);
  } catch (e) { console.error('Notification emails failed', e); } finally { running = false; }
}

/** The once-a-day summary, run by the daily rules job. */
export async function sendDailyDigests() {
  if (!mailReady()) return;
  try { await send('daily'); } catch (e) { console.error('Daily summary emails failed', e); }
}
