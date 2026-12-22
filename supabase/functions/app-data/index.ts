// POST /app-data { view, id? } → the JSON one iOS screen needs (shapes: _shared/viewmodels.ts,
// mirrored by GearlogKit/Models.swift). Runs as the calling user (RLS), computes with the domain engine.
//   view: garage | bike (id = bike) | part (id = component) | cost (id = bike or shoe) | shoes | service | widget
//         activity | partsBin | profile | addBike | addPart (id = bike) | log (id = component)
import { cors, json, userFromRequest } from '../_shared/db.ts';
import { loadGearData } from '../_shared/load.ts';
import {
  buildActivity,
  buildAddBike,
  buildAddPart,
  buildBike,
  buildCost,
  buildGarage,
  buildLog,
  buildPart,
  buildPartsBin,
  buildProfile,
  buildService,
  buildShoes,
  buildWidget,
  tidy,
} from '../_shared/viewmodels.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const auth = await userFromRequest(req);
  if (!auth) return json({ error: 'unauthorized' }, 401);

  const { view, id } = await req.json().catch(() => ({}));
  try {
    const d = await loadGearData(auth.db);
    const build: Record<string, () => unknown> = {
      garage: () => buildGarage(d),
      bike: () => buildBike(d, id),
      part: () => buildPart(d, id),
      cost: () => buildCost(d, id),
      shoes: () => buildShoes(d),
      service: () => buildService(d),
      widget: () => buildWidget(d),
      activity: () => buildActivity(d),
      partsBin: () => buildPartsBin(d),
      profile: () => buildProfile(d),
      addBike: () => buildAddBike(d),
      addPart: () => buildAddPart(d, id),
      log: () => buildLog(d, id),
    };
    if (!build[view]) return json({ error: `unknown view ${view}` }, 400);
    return json(tidy(build[view]()));
  } catch (e) {
    // PostgREST errors are plain objects ({ message, code, details }), not Error instances.
    const message = e instanceof Error ? e.message : ((e as { message?: string })?.message ?? JSON.stringify(e));
    console.error('app-data', view, message);
    return json({ error: message }, /not found|not active/.test(message) ? 404 : 500);
  }
});
