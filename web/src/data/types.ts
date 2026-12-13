// View models the screens consume. Both data sources (demo + Supabase) return exactly these shapes,
// so screens never know where data comes from. Numbers stay raw (km, hours, cents, ISO dates);
// screens format them with lib/format.ts. Ready-made phrases ("Due in 60 km") come from labels.ts.
import type { ComponentCategory, CostEntry, RideSource, Trigger } from '@domain/types.ts';
import type { WearStatus } from '@domain/wear.ts';
import type { CostOfOwnership, CostPoint } from '@domain/cost.ts';
import type { BikeType, ClockChoice, StarterPart, Template } from '@domain/starter-sets.ts';
import type { ServiceBucket } from '@domain/service.ts';

export type { BikeType, ClockChoice, ServiceBucket, Template, StarterPart };

export interface BikeRefVM {
  id: string;
  name: string;
  /** "Fray" — filter chips and one-tap ride buttons. */
  shortName: string;
}

// ── 01 Garage ────────────────────────────────────────────────────────────
export interface BikeCardVM {
  id: string;
  name: string;
  typeLabel: string;
  odometerKm: number;
  health: number;
  attentionCount: number;
  perDayCents: number | null;
  photoUrl: string | null;
}

export interface AttentionItemVM {
  componentId: string;
  bikeId: string;
  bikeName: string;
  name: string;
  category: ComponentCategory;
  status: WearStatus;
  progress: number;
  limiting: Trigger;
  /** "2,940 / 3,000 km" or "112 of 90 days" */
  usageLabel: string;
  /** "Due in 60 km", "22 days over", "350 km left" */
  badge: string;
}

export interface GarageVM {
  today: string;
  /** "synced 4 min ago" — shown in the eyebrow. */
  lastSyncLabel: string;
  partsBinCount: number;
  bikes: BikeCardVM[];
  attention: AttentionItemVM[];
}

// ── 02 Bike detail ───────────────────────────────────────────────────────
export interface PartRowVM {
  id: string;
  name: string;
  category: ComponentCategory;
  status: WearStatus;
  progress: number;
  usageLabel: string;
}

export interface PartGroupVM {
  label: string;
  parts: PartRowVM[];
}

export interface HistoryItemVM {
  id: string;
  date: string;
  /** "Replaced chain", "Sealant top-up" */
  title: string;
  /** "at 5,472 km · Shop" */
  detail: string;
  costCents: number | null;
  bikeId: string;
  bikeName: string;
  componentId: string | null;
}

export interface BikeDetailVM {
  id: string;
  name: string;
  type: BikeType;
  typeLabel: string;
  inUseSince: string;
  stravaGearName: string | null;
  photoUrl: string | null;
  odometerKm: number;
  movingHours: number;
  perDayCents: number | null;
  groups: PartGroupVM[];
  history: HistoryItemVM[];
  specs: string;
}

// ── 03 Component ─────────────────────────────────────────────────────────
export interface WearCheckVM {
  id: string;
  date: string;
  value: number;
  unit: string;
}

export interface PartLifeVM {
  /** When this slot's part was replaced. */
  date: string;
  odometerKm: number | null;
  /** Km the removed part lasted. */
  lastedKm: number;
  /** true for the very first part of the slot ("original lasted …"). */
  original: boolean;
  /** Price of the part that went on. */
  costCents: number | null;
}

export interface ComponentVM {
  id: string;
  name: string;
  model: string | null;
  category: ComponentCategory;
  /** Bike it is on, or the last bike it was on (parts bin). */
  bikeId: string | null;
  bikeName: string | null;
  onBike: boolean;
  status: WearStatus;
  progress: number;
  limiting: Trigger;
  used: number;
  limit: number;
  /** "60 km left", "22 days over" */
  remainingLabel: string;
  /** "Every 3,000 km", "Every 3 months" */
  intervalLabel: string;
  dueDate: string | null;
  /** Km per week on this bike over the pace window; null without recent rides. */
  paceKmPerWeek: number | null;
  installedOn: string | null;
  priceCents: number | null;
  checks: WearCheckVM[];
  replaceAt: number | null;
  /** Latest reading is past the replace line (engine: pastReplaceLine) — copy says "replace now". */
  checkPastLine: boolean;
  /** Unit for wear readings of this category ('%' chain stretch, 'mm' pads/tyres); null = no readings. */
  checkUnit: string | null;
  lives: PartLifeVM[];
  snooze: { until: string | null; untilNextRide: boolean } | null;
}

export type SnoozeChoice = '1w' | '2w' | 'next_ride';

// ── 04 Log service ───────────────────────────────────────────────────────
export type ServiceAction = 'replace' | 'upgrade' | 'service' | 'check';
export type DoneBy = 'self' | 'shop';
export type OldPartGoes = 'bin' | 'sold' | 'scrapped';

export interface LogServiceVM {
  componentId: string;
  componentName: string;
  category: ComponentCategory;
  bikeId: string;
  bikeName: string;
  today: string;
  odometerKm: number;
  /** Name suggested for the new part (the current one's). */
  suggestedName: string;
  lastPriceCents: number | null;
  /** Default action: Service for parts that are reset rather than swapped (sealant, suspension). */
  defaultAction: ServiceAction;
  /** "Due again at 11,412 km" / "Due again on 7 Mar 2027" after a replace or reset today. */
  nextDueLabel: string;
  /** Part worth checking at the same time ("cassette"); null if none. */
  alsoCheck: { componentId: string; name: string } | null;
  checkUnit: string | null;
  replaceAt: number | null;
}

export interface LogServiceInput {
  componentId: string;
  action: ServiceAction;
  date: string;
  odometerKm: number | null;
  newName: string;
  priceCents: number | null;
  doneBy: DoneBy;
  oldGoes: OldPartGoes;
  saleCents: number | null;
  resetCounter: boolean;
  alsoCheck: boolean;
  reading: number | null;
  notes: string | null;
  /** Photo / receipt; uploaded to Storage in live mode, kept in memory in demo mode. */
  files: File[];
}

// ── 05 Service ───────────────────────────────────────────────────────────
export interface ServiceItemVM {
  componentId: string;
  bikeId: string;
  bikeName: string;
  name: string;
  category: ComponentCategory;
  limiting: Trigger;
  status: WearStatus;
  progress: number;
  bucket: ServiceBucket;
  /** "60 km left", "12 of 50 ride hours left", "22 days over" */
  remainingLabel: string;
  /** "every 3 months", "yearly" */
  intervalLabel: string;
  dueDate: string | null;
  snoozed: boolean;
}

export interface TaskVM {
  id: string;
  title: string;
  bikeId: string;
  bikeName: string;
  componentId: string | null;
  createdAt: string;
}

export interface ServiceVM {
  today: string;
  bikes: BikeRefVM[];
  items: ServiceItemVM[];
  tasks: TaskVM[];
  done: HistoryItemVM[];
}

// ── 06 Connect / settings ────────────────────────────────────────────────
export interface Settings {
  matchByGear: boolean;
  indoorDrivetrainOnly: boolean;
  backfill: boolean;
}

export interface ConnectVM {
  strava: { connected: boolean; bikesFound: number; ridesImported: number };
  settings: Settings;
}

// ── 07 Rides ─────────────────────────────────────────────────────────────
export interface InboxRideVM {
  id: string;
  name: string;
  source: RideSource;
  startedAt: string;
  distanceKm: number;
  movingSeconds: number;
  /** Best guess (most-ridden bike lately) — pre-highlighted. */
  suggestedBikeId: string | null;
}

export interface GearMappingVM {
  gearId: string;
  gearName: string;
  bikeId: string | null;
  bikeName: string | null;
  indoor: boolean;
}

export interface RideRowVM {
  id: string;
  startedAt: string;
  name: string;
  bikeId: string | null;
  bikeName: string | null;
  distanceKm: number;
  /** Parts on a km or hours clock this ride moved. */
  partsAged: number;
  /** Moving hours added to suspension parts (shown instead of the part count when > 0). */
  suspensionHours: number;
}

export interface RidesVM {
  today: string;
  lastSyncLabel: string;
  bikes: BikeRefVM[];
  inbox: InboxRideVM[];
  gear: GearMappingVM[];
  week: RideRowVM[];
}

export interface ManualRideInput {
  bikeId: string;
  date: string;
  distanceKm: number;
  movingMinutes: number;
  name: string;
}

// ── 08 Add component ─────────────────────────────────────────────────────
export interface AddComponentVM {
  today: string;
  bikes: BikeRefVM[];
  templates: Template[];
}

export interface AddComponentInput {
  bikeId: string;
  templateId: string;
  name: string;
  clock: ClockChoice;
  distanceKm: number;
  movingHours: number;
  calendarDays: number;
  notifyAt: number;
  installedOn: string;
  /** null = count from rides since installedOn. */
  usedKm: number | null;
}

// ── 10 Add bike ──────────────────────────────────────────────────────────
export interface StravaGearVM {
  gearId: string;
  name: string;
  distanceKm: number;
}

export interface AddBikeVM {
  today: string;
  /** Strava gear not yet mapped to a bike. */
  gear: StravaGearVM[];
  /** Every part the type can start with; `ticked` = in the default set (docs/04 §5). Optional ones (shock, road sealant) start unticked. */
  starterSets: Record<BikeType, (StarterPart & { ticked: boolean })[]>;
}

export interface AddBikeInput {
  name: string;
  type: BikeType;
  priceCents: number;
  purchasedOn: string;
  builtFromParts: boolean;
  buildParts: { label: string; priceCents: number }[];
  gearId: string | null;
  /** 'strava' = starting odometer from the gear total; 'history' = import rides since purchase; 'manual' = typed. */
  odometer: 'strava' | 'history' | 'manual';
  odometerKm: number;
  parts: { templateId: string; name: string; usedKm: number }[];
  photo: File | null;
}

// ── 11 Cost ──────────────────────────────────────────────────────────────
export interface BikeCostVM {
  bikeId: string;
  bikeName: string;
  current: Record<'all' | 'bike_and_upgrades', CostOfOwnership>;
  yearAgo: Record<'all' | 'bike_and_upgrades', CostOfOwnership | null>;
  series: CostPoint[];
  biggest: CostEntry[];
}

// ── 12 Parts bin ─────────────────────────────────────────────────────────
export interface ShelfPartVM {
  id: string;
  name: string;
  category: ComponentCategory;
  /** Bike it came off; null for a spare bought ahead. */
  fromBikeName: string | null;
  since: string;
  distanceKm: number;
  /** Spare never fitted: show "New, unused · bought … · €42". */
  unused: boolean;
  priceCents: number | null;
}

export interface GonePartVM {
  id: string;
  name: string;
  bikeName: string | null;
  reason: 'sold' | 'scrapped';
  date: string;
  lastedKm: number;
  saleCents: number | null;
}

export interface PartsBinVM {
  today: string;
  bikes: BikeRefVM[];
  shelf: ShelfPartVM[];
  gone: GonePartVM[];
}

export interface SpareInput {
  name: string;
  templateId: string;
  priceCents: number | null;
  purchasedOn: string;
}

// ── The data source ──────────────────────────────────────────────────────
export interface Repo {
  garage(): Promise<GarageVM>;
  bike(bikeId: string): Promise<BikeDetailVM>;
  bikeCost(bikeId: string): Promise<BikeCostVM>;
  component(componentId: string): Promise<ComponentVM>;
  logServiceForm(componentId: string): Promise<LogServiceVM>;
  service(): Promise<ServiceVM>;
  rides(): Promise<RidesVM>;
  partsBin(): Promise<PartsBinVM>;
  connect(): Promise<ConnectVM>;
  addComponentForm(): Promise<AddComponentVM>;
  addBikeForm(): Promise<AddBikeVM>;

  // Writes. Each one recomputes the affected bike before resolving.
  logService(input: LogServiceInput): Promise<{ bikeId: string; componentId: string }>;
  snooze(componentId: string, choice: SnoozeChoice | null): Promise<void>;
  addWearCheck(componentId: string, value: number): Promise<void>;
  completeTask(taskId: string): Promise<void>;
  assignRide(rideId: string, bikeId: string): Promise<void>;
  setGearMapping(gearId: string, target: { bikeId: string | null; indoor: boolean }): Promise<void>;
  addManualRide(input: ManualRideInput): Promise<void>;
  updateSettings(patch: Partial<Settings>): Promise<void>;
  /** Start Strava OAuth (live: full-page redirect; demo: marks it connected). */
  connectStrava(): Promise<void>;
  addComponent(input: AddComponentInput): Promise<{ componentId: string }>;
  addBike(input: AddBikeInput): Promise<{ bikeId: string }>;
  installFromBin(componentId: string, bikeId: string): Promise<void>;
  addSpare(input: SpareInput): Promise<void>;
}

/** Methods that change data — data/index.ts refreshes every open screen after one resolves. */
export const WRITE_METHODS = [
  'logService', 'snooze', 'addWearCheck', 'completeTask', 'assignRide', 'setGearMapping', 'addManualRide',
  'updateSettings', 'connectStrava', 'addComponent', 'addBike', 'installFromBin', 'addSpare',
] as const satisfies readonly (keyof Repo)[];
