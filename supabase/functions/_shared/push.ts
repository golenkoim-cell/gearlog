// Web Push reminders (works for the PWA once it is added to the iPhone Home Screen, iOS 16.4+).
// Sends at most one reminder per component per status per life (reminders_sent), honours snoozes.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3';
import type { Crossing } from './recompute.ts';

let configured = false;
function configure() {
  if (configured) return;
  webpush.setVapidDetails(
    Deno.env.get('VAPID_SUBJECT') ?? 'mailto:you@example.com',
    Deno.env.get('VAPID_PUBLIC_KEY')!,
    Deno.env.get('VAPID_PRIVATE_KEY')!,
  );
  configured = true;
}

function copy(c: Crossing, bikeName: string) {
  if (c.status === 'overdue') return { title: `${c.name} is overdue`, body: `${bikeName} — time to service it.` };
  const when = c.dueDate ? ` around ${new Date(c.dueDate).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}` : '';
  return { title: `${c.name} due soon`, body: `${bikeName}${when}.` };
}

export async function sendReminders(db: SupabaseClient, userId: string, bikeName: string, crossings: Crossing[]) {
  if (crossings.length === 0) return;
  configure();

  const ids = crossings.map((c) => c.componentId);
  const [{ data: sent }, { data: snoozed }, { data: subs }] = await Promise.all([
    db.from('reminders_sent').select('component_id,status').in('component_id', ids),
    db.from('snoozes').select('component_id,until').in('component_id', ids).or(`until.gt.${new Date().toISOString()},until_next_ride.eq.true`),
    db.from('push_subscriptions').select('*').eq('user_id', userId),
  ]);
  const already = new Set((sent ?? []).map((s) => `${s.component_id}:${s.status}`));
  const muted = new Set((snoozed ?? []).map((s) => s.component_id));

  for (const c of crossings) {
    if (muted.has(c.componentId) || already.has(`${c.componentId}:${c.status}`)) continue;
    const payload = JSON.stringify({ ...copy(c, bikeName), url: `/component/${c.componentId}` });
    for (const s of subs ?? []) {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload);
      } catch (err) {
        // 404/410 = subscription gone (app removed from Home Screen). Clean up.
        const code = (err as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) await db.from('push_subscriptions').delete().eq('id', s.id);
      }
    }
    await db.from('reminders_sent').upsert({ component_id: c.componentId, status: c.status });
  }
}
