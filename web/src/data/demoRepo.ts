// Demo data source: runs the real domain engine over the demo world (fixtures) in the browser.
// Used with VITE_DATA=demo (default) so every screen can be built and checked against the mockups
// before the backend exists. "Today" is the fixture's asOf (7 Dec 2026) unless `?today=YYYY-MM-DD` is set.
// Writes mirror the Postgres RPCs (log_part_swap, install_from_bin, …) on in-memory arrays.
import {
  addDays,
  attentionCount,
  bikeHealth,
  bikeMovingHours,
  bikeOdometerKm,
  bikePace,
  componentUsage,
  costOfOwnership,
  costSeries,
  costYearAgo,
  forecastDue,
  isOpen,
  partsAgedByRide,
  pastReplaceLine,
  RESET_CATEGORIES,
  ruleFor,
  serviceBucket,
  TEMPLATES,
  toMs,
  WEAR_CHECKS,
  wearState,
} from '@domain/index.ts';
import type { BikeType } from '@domain/starter-sets.ts';
import type { CostEntry, Ride } from '@domain/types.ts';
import type {
  AddBikeVM,
  AttentionItemVM,
  BikeDetailVM,
  BikeRefVM,
  ComponentVM,
  HistoryItemVM,
  PartLifeVM,
  Repo,
  ServiceItemVM,
} from './types.ts';
import { ALSO_CHECK, badgeLabel, inGroup, eventTitle, GROUPS, intervalLabel, intervalPhrase, leftLabel, nextDueLabel, shortBikeName, typeLabel, usageLabel } from './labels.ts';
import { buildWorld, newId, ruleOf } from './demo/world.ts';
import { starterOptions } from './defaults.ts';
import type { WBike, WComponent, World } from './demo/world.ts';

const w: World = buildWorld();
const delay = () => new Promise((r) => setTimeout(r, 120)); // let loading states show briefly

// ── Engine helpers over the world ───────────────────────────────────────
const bikeById = (id: string): WBike => {
  const b = w.bikes.find((x) => x.id === id);
  if (!b) throw new Error('Bike not found');
  return b;
};
const compById = (id: string): WComponent => {
  const c = w.components.find((x) => x.id === id);
  if (!c) throw new Error('Part not found');
  return c;
};
const isAfterNow = (iso?: string | null) => iso != null && toMs(iso) > toMs(w.asOf);
/** Bike the part is on right now, or null (parts bin / retired). */
const bikeOf = (componentId: string): string | null =>
  w.installations.find((i) => i.componentId === componentId && toMs(i.from) <= toMs(w.asOf) && (i.to == null || isAfterNow(i.to)))?.bikeId ?? null;
const lastInstall = (componentId: string) =>
  w.installations.filter((i) => i.componentId === componentId).sort((a, b) => toMs(b.from) - toMs(a.from))[0] ?? null;
const activeOn = (bikeId: string) => w.components.filter((c) => !c.retiredAt && bikeOf(c.id) === bikeId);
const activeBikes = () => w.bikes.filter((b) => !b.retiredAt);
const odometer = (bikeId: string, at = w.asOf) => {
  const b = bikeById(bikeId);
  return bikeOdometerKm(bikeId, b.startingOdometerKm, w.rides, at, b.trackingSince);
};
const usageOf = (c: WComponent) => componentUsage(c, w.installations, w.rides, c.retiredAt && toMs(c.retiredAt) < toMs(w.asOf) ? c.retiredAt : w.asOf, w.settings);
const stateOf = (c: WComponent) => wearState(c.rule, usageOf(c));
const paceOf = (bikeId: string | null) => (bikeId ? bikePace(w.rides, bikeId, w.asOf) : null);
const forecastOf = (c: WComponent) => forecastDue(c.rule, usageOf(c), w.asOf, paceOf(bikeOf(c.id)));
const ref = (b: WBike): BikeRefVM => ({ id: b.id, name: b.name, shortName: shortBikeName(b.name) });
const snoozeOf = (componentId: string) => {
  const s = w.snoozes.find((x) => x.componentId === componentId);
  if (!s) return null;
  if (s.until && toMs(s.until) <= toMs(w.asOf)) return null;
  return s;
};
const entryFor = (componentId: string, kinds: CostEntry['kind'][] = ['wear_part', 'upgrade', 'service']) =>
  w.entries.find((e) => e.componentId === componentId && kinds.includes(e.kind)) ?? null;
const priceOf = (c: WComponent) => entryFor(c.id)?.amountCents ?? c.priceCents ?? null;

function attentionItem(c: WComponent, bikeId: string): AttentionItemVM {
  const s = stateOf(c);
  const t = s.perTrigger[s.limiting]!;
  return {
    componentId: c.id, bikeId, bikeName: bikeById(bikeId).name, name: c.name, category: c.category,
    status: s.status, progress: s.progress, limiting: s.limiting,
    usageLabel: usageLabel(s.limiting, t), badge: badgeLabel(s.limiting, t, s.status),
  };
}

function historyItem(e: World['events'][number]): HistoryItemVM {
  const parts = [e.odometerKm != null ? `at ${Math.round(e.odometerKm).toLocaleString('en-GB')} km` : null, e.doneBy === 'shop' ? 'Shop' : null];
  return {
    id: e.id, date: e.at, title: eventTitle(e.type, e.label), detail: parts.filter(Boolean).join(' · '),
    costCents: e.costCents, bikeId: e.bikeId, bikeName: bikeById(e.bikeId).name, componentId: e.componentId,
  };
}

function lives(c: WComponent): PartLifeVM[] {
  const out: PartLifeVM[] = [];
  let current: WComponent | undefined = c;
  while (current) {
    const prev: WComponent | undefined = w.components.find((p) => p.replacedBy === current!.id);
    if (!prev) break;
    const at = prev.retiredAt ?? current.counterResetAt;
    const bikeId = lastInstall(prev.id)?.bikeId;
    out.push({
      date: at,
      odometerKm: bikeId ? odometer(bikeId, at) : null,
      lastedKm: componentUsage(prev, w.installations, w.rides, at, w.settings).distanceKm,
      original: !w.components.some((p) => p.replacedBy === prev.id),
      costCents: priceOf(current),
    });
    current = prev;
  }
  return out;
}

/** Most-ridden bike over the last 28 days — the pre-selected answer in the ride inbox. */
function likelyBike(): string | null {
  let best: string | null = null;
  let bestKm = 0;
  for (const b of activeBikes()) {
    const p = bikePace(w.rides, b.id, w.asOf, [28]);
    if (p && p.kmPerDay > bestKm) [best, bestKm] = [b.id, p.kmPerDay];
  }
  return best;
}

function clearRideSnoozes(bikeId: string) {
  w.snoozes = w.snoozes.filter((s) => !(s.untilNextRide && s.bikeId === bikeId));
}

function addEntry(e: Omit<CostEntry, 'id'>) {
  w.entries.push({ id: newId('e'), ...e });
}

// ── The repo ────────────────────────────────────────────────────────────
export const demoRepo: Repo = {
  async garage() {
    await delay();
    const bikes = activeBikes().map((b) => {
      const states = activeOn(b.id).map(stateOf);
      return {
        id: b.id, name: b.name, typeLabel: typeLabel[b.type], odometerKm: odometer(b.id),
        health: bikeHealth(states), attentionCount: attentionCount(states),
        perDayCents: costOfOwnership(b, w.entries, w.rides, w.asOf, 'all').perDayCents, photoUrl: b.photoUrl,
      };
    });
    const attention = activeBikes()
      .flatMap((b) => activeOn(b.id).filter((c) => !snoozeOf(c.id) && isOpen(stateOf(c))).map((c) => attentionItem(c, b.id)))
      .sort((a, b) => b.progress - a.progress)
      .slice(0, 3);
    const shelf = w.components.filter((c) => !c.retiredAt && !bikeOf(c.id));
    return {
      today: w.asOf,
      lastSyncLabel: `synced ${w.connection.lastSyncMinutesAgo} min ago`,
      partsBinCount: shelf.length,
      bikes,
      attention,
    };
  },

  async bike(bikeId) {
    await delay();
    const b = bikeById(bikeId);
    const parts = activeOn(b.id).map((c) => {
      const s = stateOf(c);
      return { c, row: { id: c.id, name: c.name, category: c.category, status: s.status, progress: s.progress, usageLabel: usageLabel(s.limiting, s.perTrigger[s.limiting]!) } };
    });
    const groups = GROUPS.map((g) => ({ label: g.label, parts: inGroup(g.categories, parts.map((p) => p.row)) })).filter((g) => g.parts.length);
    const vm: BikeDetailVM = {
      id: b.id, name: b.name, type: b.type, typeLabel: typeLabel[b.type], inUseSince: b.purchasedAt,
      stravaGearName: w.gear.find((g) => g.bikeId === b.id && !g.indoor)?.name ?? null,
      photoUrl: b.photoUrl,
      odometerKm: odometer(b.id),
      movingHours: bikeMovingHours(b.id, w.rides, w.asOf),
      perDayCents: costOfOwnership(b, w.entries, w.rides, w.asOf, 'all').perDayCents,
      groups,
      history: w.events.filter((e) => e.bikeId === b.id && toMs(e.at) <= toMs(w.asOf)).sort((x, y) => toMs(y.at) - toMs(x.at)).map(historyItem),
      specs: b.specs,
    };
    return vm;
  },

  async bikeCost(bikeId) {
    await delay();
    const bike = bikeById(bikeId);
    const asOf = w.asOf;
    const { entries, rides } = w;
    return {
      bikeId,
      bikeName: bike.name,
      current: {
        all: costOfOwnership(bike, entries, rides, asOf, 'all'),
        bike_and_upgrades: costOfOwnership(bike, entries, rides, asOf, 'bike_and_upgrades'),
      },
      yearAgo: {
        all: costYearAgo(bike, entries, rides, asOf, 'all'),
        bike_and_upgrades: costYearAgo(bike, entries, rides, asOf, 'bike_and_upgrades'),
      },
      series: costSeries(bike, entries, rides, asOf, 'all'),
      biggest: entries.filter((e) => e.bikeId === bikeId && (e.kind === 'purchase' || e.kind === 'upgrade')).sort((a, b) => b.amountCents - a.amountCents).slice(0, 2),
    };
  },

  async component(componentId) {
    await delay();
    const c = compById(componentId);
    const bikeId = bikeOf(c.id) ?? lastInstall(c.id)?.bikeId ?? null;
    const s = stateOf(c);
    const t = s.perTrigger[s.limiting]!;
    const f = forecastOf(c);
    const pace = paceOf(bikeOf(c.id));
    const spec = WEAR_CHECKS[c.category];
    const checks = w.checks.filter((k) => k.componentId === c.id).sort((a, b) => toMs(a.at) - toMs(b.at));
    const snooze = snoozeOf(c.id);
    const vm: ComponentVM = {
      id: c.id, name: c.name, model: c.model ?? null, category: c.category,
      bikeId, bikeName: bikeId ? bikeById(bikeId).name : null, onBike: bikeOf(c.id) != null,
      status: s.status, progress: s.progress, limiting: s.limiting, used: t.used, limit: t.limit,
      remainingLabel: leftLabel(s.limiting, t),
      intervalLabel: intervalLabel(ruleOf(c), s.limiting),
      dueDate: bikeOf(c.id) ? f.dueDate : null,
      paceKmPerWeek: pace ? pace.kmPerDay * 7 : null,
      installedOn: lastInstall(c.id)?.from ?? null,
      priceCents: priceOf(c),
      checks: checks.map((k) => ({ id: k.id, date: k.at, value: k.value, unit: k.unit })),
      replaceAt: checks.at(-1)?.replaceAt ?? spec?.replaceAt ?? null,
      checkPastLine: !!spec && checks.length > 0 && pastReplaceLine(spec, checks.at(-1)!.value, checks.at(-1)!.replaceAt ?? spec.replaceAt),
      checkUnit: spec?.unit ?? null,
      lives: lives(c),
      snooze: snooze ? { until: snooze.until, untilNextRide: snooze.untilNextRide } : null,
    };
    return vm;
  },

  async logServiceForm(componentId) {
    await delay();
    const c = compById(componentId);
    const bikeId = bikeOf(c.id);
    if (!bikeId) throw new Error('This part is not on a bike. Install it from the parts bin first.');
    const pair = ALSO_CHECK[c.category];
    const other = pair ? activeOn(bikeId).find((x) => x.category === pair) : undefined;
    const spec = WEAR_CHECKS[c.category];
    const odo = odometer(bikeId);
    return {
      componentId: c.id, componentName: c.name, category: c.category, bikeId, bikeName: bikeById(bikeId).name,
      today: w.asOf, odometerKm: odo,
      suggestedName: c.model ? `${c.model} ${c.name.toLowerCase()}` : c.name,
      lastPriceCents: priceOf(c),
      defaultAction: RESET_CATEGORIES.has(c.category) ? 'service' : 'replace',
      nextDueLabel: nextDueLabel(ruleOf(c), odo, w.asOf),
      alsoCheck: other ? { componentId: other.id, name: other.name.toLowerCase() } : null,
      checkUnit: spec?.unit ?? null,
      replaceAt: w.checks.filter((k) => k.componentId === c.id).at(-1)?.replaceAt ?? spec?.replaceAt ?? null,
    };
  },

  async service() {
    await delay();
    const items: ServiceItemVM[] = activeBikes().flatMap((b) =>
      activeOn(b.id)
        .map((c) => ({ c, s: stateOf(c) }))
        .filter(({ s }) => isOpen(s))
        .map(({ c, s }) => {
          const f = forecastOf(c);
          const snoozed = !!snoozeOf(c.id);
          return {
            componentId: c.id, bikeId: b.id, bikeName: b.name, name: c.name, category: c.category,
            limiting: s.limiting, status: s.status, progress: s.progress,
            bucket: serviceBucket(s, f, snoozed),
            remainingLabel: leftLabel(s.limiting, s.perTrigger[s.limiting]!),
            intervalLabel: intervalPhrase(ruleOf(c), s.limiting),
            dueDate: f.dueDate, snoozed,
          };
        }),
    );
    items.sort((a, b) => b.progress - a.progress);
    return {
      today: w.asOf,
      bikes: activeBikes().map(ref),
      items,
      tasks: w.tasks.filter((t) => !t.doneAt).map((t) => ({ id: t.id, title: t.title, bikeId: t.bikeId, bikeName: bikeById(t.bikeId).name, componentId: t.componentId, createdAt: t.createdAt })),
      done: w.events.filter((e) => toMs(e.at) <= toMs(w.asOf)).sort((x, y) => toMs(y.at) - toMs(x.at)).slice(0, 30).map(historyItem),
    };
  },

  async rides() {
    await delay();
    const weekStart = toMs(addDays(w.asOf, -6));
    const end = toMs(addDays(w.asOf, 1));
    const week = w.rides
      .filter((r) => r.bikeId && toMs(r.startedAt) >= weekStart && toMs(r.startedAt) < end)
      .sort((a, b) => toMs(b.startedAt) - toMs(a.startedAt))
      .map((r) => {
        // Ask as of the end of the ride's day so today's rides show what they will age.
        const aged = partsAgedByRide(r, w.components, w.installations, addDays(r.startedAt, 1), w.settings);
        const suspension = aged.some((c) => c.category === 'fork' || c.category === 'shock' || c.category === 'dropper');
        return {
          id: r.id, startedAt: r.startedAt, name: r.name ?? 'Ride', bikeId: r.bikeId, bikeName: r.bikeId ? bikeById(r.bikeId).name : null,
          distanceKm: r.distanceKm, partsAged: aged.length, suspensionHours: suspension ? r.movingSeconds / 3600 : 0,
        };
      });
    const suggested = likelyBike();
    return {
      today: w.asOf,
      lastSyncLabel: `Last sync ${w.connection.lastSyncMinutesAgo} min ago`,
      bikes: activeBikes().map(ref),
      inbox: w.rides
        .filter((r) => r.bikeId === null)
        .sort((a, b) => toMs(b.startedAt) - toMs(a.startedAt))
        .map((r) => ({ id: r.id, name: r.name ?? 'Ride', source: r.source, startedAt: r.startedAt, distanceKm: r.distanceKm, movingSeconds: r.movingSeconds, suggestedBikeId: suggested })),
      gear: w.gear.map((g) => ({ gearId: g.gearId, gearName: g.name, bikeId: g.bikeId, bikeName: g.bikeId ? bikeById(g.bikeId).name : null, indoor: g.indoor })),
      week,
    };
  },

  async partsBin() {
    await delay();
    const shelf = w.components
      .filter((c) => !c.retiredAt && !bikeOf(c.id))
      .map((c) => {
        const last = lastInstall(c.id);
        return {
          id: c.id, name: c.name, category: c.category,
          fromBikeName: last ? bikeById(last.bikeId).name : null,
          since: last?.to ?? c.purchasedOn ?? c.counterResetAt,
          distanceKm: usageOf(c).distanceKm,
          unused: !last, priceCents: c.priceCents ?? null,
        };
      });
    const gone = w.components
      .filter((c) => c.retiredAt && c.retiredReason)
      .sort((a, b) => toMs(b.retiredAt!) - toMs(a.retiredAt!))
      .map((c) => ({
        id: c.id, name: c.name, bikeName: lastInstall(c.id) ? bikeById(lastInstall(c.id)!.bikeId).name : null,
        reason: c.retiredReason!, date: c.retiredAt!, lastedKm: usageOf(c).distanceKm,
        saleCents: w.entries.find((e) => e.componentId === c.id && e.kind === 'sale')?.amountCents ?? null,
      }));
    return { today: w.asOf, bikes: activeBikes().map(ref), shelf, gone };
  },

  async connect() {
    await delay();
    return {
      strava: { connected: w.connection.connected, bikesFound: w.connection.bikesFound, ridesImported: w.connection.ridesImported },
      settings: { ...w.settings },
    };
  },

  async addComponentForm() {
    await delay();
    return { today: w.asOf, bikes: activeBikes().map(ref), templates: Object.values(TEMPLATES) };
  },

  async addBikeForm() {
    await delay();
    const types: BikeType[] = ['road', 'gravel', 'mountain', 'commute', 'other'];
    return {
      today: w.asOf,
      gear: w.gear.filter((g) => !g.bikeId && !g.indoor).map((g) => ({ gearId: g.gearId, name: g.name, distanceKm: g.distanceKm })),
      starterSets: Object.fromEntries(types.map((t) => [t, starterOptions(t)])) as AddBikeVM['starterSets'],
    };
  },

  // ── Writes ────────────────────────────────────────────────────────────
  async logService(input) {
    await delay();
    const old = compById(input.componentId);
    const bikeId = bikeOf(old.id);
    if (!bikeId) throw new Error('This part is not on a bike.');
    const at = input.date;
    let resultId = old.id;

    if (input.action === 'replace' || input.action === 'upgrade') {
      // Mirrors log_part_swap: old part out → bin / sold / scrap, new part in, event + cost entries.
      const inst = w.installations.find((i) => i.componentId === old.id && (i.to == null || isAfterNow(i.to)))!;
      inst.to = at;
      if (input.oldGoes !== 'bin') {
        old.retiredAt = at;
        old.retiredReason = input.oldGoes;
      }
      const fresh: WComponent = {
        id: newId('c'), category: old.category, name: input.newName.trim() || old.name, rule: { ...old.rule },
        counterResetAt: at, priceCents: input.priceCents, purchasedOn: at, costBooked: input.priceCents != null,
      };
      w.components.push(fresh);
      old.replacedBy = fresh.id;
      w.installations.push({ componentId: fresh.id, bikeId, from: at, to: null });
      w.events.push({ id: newId('ev'), bikeId, componentId: fresh.id, type: input.action === 'upgrade' ? 'upgraded' : 'replaced', at, odometerKm: input.odometerKm, doneBy: input.doneBy, label: old.name, costCents: input.priceCents });
      if (input.priceCents != null) addEntry({ bikeId, date: at, kind: input.action === 'upgrade' ? 'upgrade' : 'wear_part', amountCents: input.priceCents, label: fresh.name, componentId: fresh.id });
      if (input.oldGoes === 'sold' && input.saleCents) addEntry({ bikeId, date: at, kind: 'sale', amountCents: input.saleCents, label: `Sold ${old.name}`, componentId: old.id });
      w.snoozes = w.snoozes.filter((s) => s.componentId !== old.id);
      resultId = fresh.id;
    } else if (input.action === 'service') {
      if (input.resetCounter) {
        old.counterResetAt = at;
        old.initialUsage = null;
        w.snoozes = w.snoozes.filter((s) => s.componentId !== old.id);
      }
      const label = old.category === 'sealant' ? 'Sealant top-up' : `${old.name} service`;
      w.events.push({ id: newId('ev'), bikeId, componentId: old.id, type: 'serviced', at, odometerKm: input.odometerKm, doneBy: input.doneBy, label, costCents: input.priceCents });
      if (input.priceCents != null) addEntry({ bikeId, date: at, kind: old.category === 'sealant' ? 'wear_part' : 'service', amountCents: input.priceCents, label, componentId: old.id });
    } else {
      const spec = WEAR_CHECKS[old.category];
      if (input.reading != null && spec) {
        w.checks.push({ id: newId('chk'), componentId: old.id, at, value: input.reading, unit: spec.unit, replaceAt: spec.replaceAt });
      }
      w.events.push({ id: newId('ev'), bikeId, componentId: old.id, type: 'inspected', at, odometerKm: input.odometerKm, doneBy: input.doneBy, label: old.name, costCents: null });
    }

    if (input.alsoCheck) {
      const pair = ALSO_CHECK[old.category];
      const other = pair ? activeOn(bikeId).find((x) => x.category === pair) : undefined;
      if (other) w.tasks.push({ id: newId('task'), bikeId, componentId: other.id, title: `Check ${other.name.toLowerCase()}`, createdAt: at, doneAt: null });
    }
    return { bikeId, componentId: resultId };
  },

  async snooze(componentId, choice) {
    await delay();
    w.snoozes = w.snoozes.filter((s) => s.componentId !== componentId);
    if (!choice) return;
    w.snoozes.push({
      componentId,
      until: choice === 'next_ride' ? null : addDays(w.asOf, choice === '1w' ? 7 : 14),
      untilNextRide: choice === 'next_ride',
      bikeId: bikeOf(componentId),
    });
  },

  async addWearCheck(componentId, value) {
    await delay();
    const c = compById(componentId);
    const spec = WEAR_CHECKS[c.category];
    if (!spec) throw new Error('This part has no wear readings.');
    w.checks.push({ id: newId('chk'), componentId, at: w.asOf, value, unit: spec.unit, replaceAt: spec.replaceAt });
  },

  async completeTask(taskId) {
    await delay();
    const t = w.tasks.find((x) => x.id === taskId);
    if (!t) return;
    t.doneAt = w.asOf;
    const c = t.componentId ? w.components.find((x) => x.id === t.componentId) : undefined;
    w.events.push({ id: newId('ev'), bikeId: t.bikeId, componentId: t.componentId, type: 'inspected', at: w.asOf, odometerKm: odometer(t.bikeId), doneBy: 'self', label: c?.name ?? t.title, costCents: null });
  },

  async assignRide(rideId, bikeId) {
    await delay();
    const r = w.rides.find((x) => x.id === rideId);
    if (!r) throw new Error('Ride not found');
    r.bikeId = bikeId;
    clearRideSnoozes(bikeId);
  },

  async setGearMapping(gearId, target) {
    await delay();
    const g = w.gear.find((x) => x.gearId === gearId);
    if (!g) throw new Error('Gear not found');
    g.bikeId = target.bikeId;
    g.indoor = target.indoor;
  },

  async addManualRide(input) {
    await delay();
    const r: Ride = {
      id: newId('r'), bikeId: input.bikeId, startedAt: `${input.date}T12:00:00Z`, distanceKm: input.distanceKm,
      movingSeconds: Math.round(input.movingMinutes * 60), indoor: false, source: 'manual', name: input.name || 'Ride',
    };
    w.rides.push(r);
    clearRideSnoozes(input.bikeId);
  },

  async updateSettings(patch) {
    await delay();
    Object.assign(w.settings, patch);
  },

  async connectStrava() {
    await delay();
    w.connection.connected = true;
  },

  async addComponent(input) {
    await delay();
    const t = TEMPLATES[input.templateId];
    const c: WComponent = {
      id: newId('c'), category: t?.category ?? 'other', name: input.name.trim() || t?.name || 'Part',
      rule: ruleFor(input.clock, input, input.notifyAt), counterResetAt: input.installedOn, costBooked: true,
      initialUsage: input.usedKm != null ? { distanceKm: input.usedKm, movingHours: 0, days: 0 } : null,
    };
    w.components.push(c);
    w.installations.push({ componentId: c.id, bikeId: input.bikeId, from: input.installedOn, to: null });
    return { componentId: c.id };
  },

  async addBike(input) {
    await delay();
    const id = newId('bike');
    const gear = input.gearId ? w.gear.find((g) => g.gearId === input.gearId) : undefined;
    const seeded = input.odometer === 'strava' && gear;
    const bike: WBike = {
      id, name: input.name.trim() || 'New bike', type: input.type, purchasedAt: input.purchasedOn,
      startingOdometerKm: seeded ? gear.distanceKm : input.odometer === 'manual' ? input.odometerKm : 0,
      trackingSince: seeded || input.odometer === 'manual' ? w.asOf : input.purchasedOn,
      odometerAtPurchaseKm: 0, specs: '', photoUrl: input.photo ? URL.createObjectURL(input.photo) : null,
    };
    w.bikes.push(bike);
    if (gear) gear.bikeId = id;
    if (input.builtFromParts) {
      addEntry({ bikeId: id, date: input.purchasedOn, kind: 'purchase', amountCents: 0, label: 'Built from parts' });
      for (const p of input.buildParts) if (p.priceCents > 0) addEntry({ bikeId: id, date: input.purchasedOn, kind: 'upgrade', amountCents: p.priceCents, label: p.label });
    } else {
      addEntry({ bikeId: id, date: input.purchasedOn, kind: 'purchase', amountCents: input.priceCents, label: 'Bought new' });
    }
    for (const p of input.parts) {
      const t = TEMPLATES[p.templateId];
      const c: WComponent = {
        id: newId('c'), category: t.category, name: p.name, rule: ruleFor(t.defaultClock, t), counterResetAt: w.asOf, costBooked: true,
        initialUsage: p.usedKm > 0 ? { distanceKm: p.usedKm, movingHours: 0, days: 0 } : null,
      };
      w.components.push(c);
      w.installations.push({ componentId: c.id, bikeId: id, from: w.asOf, to: null });
    }
    return { bikeId: id };
  },

  async installFromBin(componentId, bikeId) {
    await delay();
    const c = compById(componentId);
    if (c.retiredAt) throw new Error('Part already retired');
    if (bikeOf(c.id)) throw new Error('Part is already installed');
    w.installations.push({ componentId, bikeId, from: w.asOf, to: null });
    if (c.priceCents != null && !c.costBooked) {
      addEntry({ bikeId, date: c.purchasedOn ?? w.asOf, kind: 'wear_part', amountCents: c.priceCents, label: c.name, componentId });
      c.costBooked = true;
    }
  },

  async addSpare(input) {
    await delay();
    const t = TEMPLATES[input.templateId];
    w.components.push({
      id: newId('c'), category: t?.category ?? 'other', name: input.name.trim() || t?.name || 'Spare part',
      rule: t ? ruleFor(t.defaultClock, t) : { distanceKm: 10000, notifyAt: 0.9 },
      counterResetAt: input.purchasedOn, priceCents: input.priceCents, purchasedOn: input.purchasedOn, costBooked: input.priceCents == null,
    });
  },
};
