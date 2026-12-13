// One-tap "Done" on the Service list = Log service with the form's defaults (docs/01 §05).
import { starterSet } from '@domain/starter-sets.ts';
import type { BikeType } from '@domain/starter-sets.ts';
import type { LogServiceInput, LogServiceVM } from './types.ts';

export function defaultServiceInput(vm: LogServiceVM): LogServiceInput {
  const swap = vm.defaultAction === 'replace';
  return {
    componentId: vm.componentId,
    action: swap ? 'replace' : 'service',
    date: vm.today.slice(0, 10),
    odometerKm: vm.odometerKm,
    newName: vm.suggestedName,
    priceCents: swap || vm.category === 'sealant' ? vm.lastPriceCents : null,
    doneBy: 'self',
    oldGoes: 'scrapped',
    saleCents: null,
    resetCounter: true,
    alsoCheck: false,
    reading: null,
    notes: null,
    files: [],
  };
}

/** Add bike: every part the type can start with (optional ones included) and whether it is in the default set. */
export function starterOptions(type: BikeType) {
  const defaults = starterSet(type).map((p) => p.name);
  return starterSet(type, { fullSuspension: true, tubeless: true }).map((p) => ({ ...p, ticked: defaults.includes(p.name) }));
}
