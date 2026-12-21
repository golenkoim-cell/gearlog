// Reminders as iOS push notifications with actions (category PART_DUE: "Log replacement", "Remind in 50 km").
// At most one reminder per component per status per life (reminders_sent); snoozes by date or km respected.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { sendApns } from './apns.ts';
import type { Crossing } from './recompute.ts';

function copy(c: Crossing, gearName: string) {
  const isShoe = c.category === 'shoe';
  if (c.status === 'overdue') {
    return isShoe
      ? { title: `${c.name} passed ${Math.round(c.distanceKm).toLocaleString('en-GB')} km`, body: 'Time for a new pair?' }
      : { title: `${c.name} is overdue`, body: `${gearName} — time to service it.` };
  }
  const when = c.dueDate
    ? ` — about ${new Date(c.dueDate).toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' })} at your pace`
    : '';
  const left = c.remainingKm != null ? `${Math.max(0, Math.round(c.remainingKm))} km left on the ${gearName}` : gearName;
  return { title: `${c.name} due soon`, body: `${left}${when}.` };
}

export async function sendReminders(db: SupabaseClient, userId: string, gearName: string, crossings: Crossing[]) {
  if (crossings.length === 0) return;
  const ids = crossings.map((c) => c.componentId);
  const [{ data: sent }, { data: snoozes }, { data: devices }] = await Promise.all([
    db.from('reminders_sent').select('component_id,status').in('component_id', ids),
    db.from('snoozes').select('component_id,until,until_km,until_next_ride').in('component_id', ids),
    db.from('apns_devices').select('*').eq('user_id', userId),
  ]);
  const already = new Set((sent ?? []).map((s) => `${s.component_id}:${s.status}`));
  const now = Date.now();
  const muted = new Set(
    (snoozes ?? [])
      .filter((s) => {
        const c = crossings.find((x) => x.componentId === s.component_id)!;
        const byDate = s.until != null && new Date(s.until).getTime() > now;
        const byKm = s.until_km != null && c.distanceKm < Number(s.until_km);
        // until_next_ride rows are deleted by recompute once a newer ride lands, so existing = still muted.
        return byDate || byKm || s.until_next_ride === true;
      })
      .map((s) => s.component_id),
  );

  for (const c of crossings) {
    if (muted.has(c.componentId) || already.has(`${c.componentId}:${c.status}`)) continue;
    const { title, body } = copy(c, gearName);
    for (const dev of devices ?? []) {
      const result = await sendApns(dev.token, dev.environment, {
        title,
        body,
        category: c.category === 'shoe' ? 'SHOE_DUE' : 'PART_DUE',
        threadId: c.gearId,
        data: { componentId: c.componentId, gearId: c.gearId },
      });
      if (result === 'gone') await db.from('apns_devices').delete().eq('id', dev.id);
    }
    await db.from('reminders_sent').upsert({ component_id: c.componentId, status: c.status });
  }
}
