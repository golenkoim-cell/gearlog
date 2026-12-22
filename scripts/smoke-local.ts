// End-to-end smoke test against the LOCAL Supabase stack (supabase start + supabase functions serve).
// Signs up a throwaway user, builds a bike through the same RPCs the iOS app calls, adds rides as the sync worker
// would, then calls every app-data view and recompute. Refuses to run against anything but 127.0.0.1.
//
//   eval "$(supabase status -o env | grep -E '^(API_URL|ANON_KEY|SERVICE_ROLE_KEY)=')"
//   API_URL=$API_URL ANON_KEY=$ANON_KEY SERVICE_ROLE_KEY=$SERVICE_ROLE_KEY deno run -A scripts/smoke-local.ts
import { createClient } from 'npm:@supabase/supabase-js@2';

const url = Deno.env.get('API_URL') ?? '';
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(url)) throw new Error(`refusing to run against ${url || '(unset)'} — local only`);
const anon = Deno.env.get('ANON_KEY')!;
const service = createClient(url, Deno.env.get('SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

let failures = 0;
const check = (ok: unknown, label: string) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}`);
  if (!ok) failures++;
};
const must = <T>(r: { data: T; error: unknown }, label: string): T => {
  if (r.error) throw new Error(`${label}: ${JSON.stringify(r.error)}`);
  return r.data;
};

// 1 · user
const email = `smoke-${crypto.randomUUID().slice(0, 8)}@example.test`;
const newUser = must(await service.auth.admin.createUser({ email, password: 'smoke-pass-123', email_confirm: true }), 'create user');
const userId = newUser.user!.id;
const app = createClient(url, anon, { auth: { persistSession: false } });
must(await app.auth.signInWithPassword({ email, password: 'smoke-pass-123' }), 'sign in');
check(true, `signed in as ${email}`);

// 2 · Strava gear + a bike from it (Add bike)
must(await service.from('gear_mappings').insert({
  user_id: userId, provider: 'strava', provider_gear_id: 'b1', provider_gear_name: 'ENVE Fray', provider_distance_km: 8000, gear_kind: 'bike',
}), 'gear');
const view = async (v: string, id?: string) => {
  const { data, error } = await app.functions.invoke('app-data', { body: { view: v, id } });
  if (error) {
    const body = await (error as { context?: Response }).context?.text?.();
    throw new Error(`app-data ${v}: ${error.message} ${body ?? ''}`);
  }
  return data;
};
const addBike = (await view('addBike')) as {
  starterSets: Record<string, { category: string; name: string; rule: { distanceKm: number | null; movingHours: number | null; calendarDays: number | null } }[]>;
  stravaGear: { gearId: string }[];
};
check(addBike.stravaGear.some((g) => g.gearId === 'b1'), 'addBike offers the Strava bike');
const parts = addBike.starterSets.gravel.map((p) => ({
  category: p.category, name: p.name,
  rule_distance_km: p.rule.distanceKm, rule_moving_hours: p.rule.movingHours, rule_calendar_days: p.rule.calendarDays,
}));
const bikeId = must(await app.rpc('create_bike', {
  p_name: 'ENVE Fray', p_type: 'gravel', p_purchased_at: '2024-03-14', p_price_cents: 540000,
  p_gear_id: 'b1', p_odometer: 'strava', p_odometer_km: 0, p_parts: parts,
}), 'create_bike') as string;
check(typeof bikeId === 'string', `create_bike with ${parts.length} starter parts`);

// 3 · rides (as the sync worker writes them) and one unassigned activity
// A bike seeded from Strava's odometer counts rides from the moment it was created (Strava's total already holds
// everything before), so the test rides start just after creation.
await new Promise((r) => setTimeout(r, 1500));
const created = Date.now() - 1200;
const day = (n: number) => new Date(created + n * 100).toISOString();
must(await service.from('rides').insert([
  ...[1, 3, 5, 8].map((n, i) => ({ user_id: userId, bike_id: bikeId, source: 'strava', provider_activity_id: `a${i}`, name: `Ride ${i}`, started_at: day(n), distance_km: 60, moving_seconds: 9000 })),
  { user_id: userId, bike_id: null, source: 'strava', provider_activity_id: 'loose', name: 'Morning loop', started_at: day(2), distance_km: 40, moving_seconds: 6000 },
]), 'rides');


// 4 · recompute + every view
must(await app.functions.invoke('recompute', { body: { bikeId } }), 'recompute');
const garage = await view('garage');
check(Math.round(garage.bikes[0].odometerKm) === 8240, `garage odometer ${garage.bikes[0].odometerKm} = 8,000 Strava + 240 ridden`);
const bike = await view('bike', bikeId);
check(bike.parts.length === parts.length, `bike shows ${bike.parts.length} parts`);
const chain = bike.parts.find((p: { name: string }) => p.name === 'Chain');
check(Math.round(chain.used) === 240, `chain used ${chain.used} km`);
const part = await view('part', chain.id);
check(part.limit === 3000, 'part view');
check((await view('cost', bikeId)).all.purchaseCents === 540000, 'cost view');
check(Array.isArray((await view('service')).later), 'service view');
check(Array.isArray((await view('shoes')).active), 'shoes view');
check('item' in (await view('widget')), 'widget view');
const activity = await view('activity');
check(activity.inbox.length === 1 && activity.inbox[0].suggestedGearId === bikeId, 'activity inbox suggests the bike');
check(activity.recent.length === 4, 'activity recent rides');
check((await view('profile')).settings.indoorDrivetrainOnly === true, 'profile view');
check((await view('addPart', bikeId)).templates.length > 5, 'addPart view');
const log = await view('log', chain.id);
check(log.defaultMode === 'replace' && Math.round(log.nextDue.value) === 11240, `log view: next reminder at ${log.nextDue.value}`);

// 5 · writes the app makes
must(await app.from('rides').update({ bike_id: bikeId, bike_locked: true }).eq('id', activity.inbox[0].id), 'assign ride');
must(await app.rpc('log_part_swap', { p_old_component: chain.id, p_action: 'replaced', p_new_name: 'Chain', p_price_cents: 4200, p_old_goes: 'bin' }), 'swap');
must(await app.functions.invoke('recompute', { body: { bikeId } }), 'recompute after swap');
check((await view('partsBin')).onShelf.some((p: { id: string }) => p.id === chain.id), 'old chain in parts bin view');
check((await view('activity')).inbox.length === 0, 'inbox empty after assigning');
const shoeId = must(await app.rpc('create_shoe', { p_name: 'Evo SL', p_retire_at_km: 800, p_starting_km: 120 }), 'create_shoe') as string;
must(await app.functions.invoke('recompute', { body: { bikeId: shoeId } }), 'recompute shoe');
check((await view('shoes')).active.some((s: { name: string }) => s.name === 'Evo SL'), 'shoe listed');

// 6 · someone else sees nothing
const otherEmail = `smoke-${crypto.randomUUID().slice(0, 8)}@example.test`;
const other = must(await service.auth.admin.createUser({ email: otherEmail, password: 'smoke-pass-123', email_confirm: true }), 'other user');
const app2 = createClient(url, anon, { auth: { persistSession: false } });
must(await app2.auth.signInWithPassword({ email: otherEmail, password: 'smoke-pass-123' }), 'other sign in');
const theirs = await app2.functions.invoke('app-data', { body: { view: 'garage' } });
check(theirs.data?.bikes?.length === 0, 'other user sees an empty garage');
const peek = await app2.functions.invoke('app-data', { body: { view: 'bike', id: bikeId } });
check(peek.error != null, 'other user cannot open the bike');

// cleanup (cascades to all their rows)
await service.auth.admin.deleteUser(userId);
await service.auth.admin.deleteUser(other.user!.id);

console.log(failures ? `\n${failures} FAILED` : '\nall passed');
Deno.exit(failures ? 1 : 0);
