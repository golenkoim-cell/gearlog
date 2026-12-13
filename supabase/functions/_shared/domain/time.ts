import type { ISODate } from './types.ts';

export const DAY_MS = 86_400_000;

/** Milliseconds since epoch. 'YYYY-MM-DD' is read as UTC midnight. */
export function toMs(d: ISODate | number): number {
  if (typeof d === 'number') return d;
  const ms = Date.parse(d);
  if (Number.isNaN(ms)) throw new Error(`Invalid date: ${d}`);
  return ms;
}

/** Whole days from a to b (floor). Negative if b is before a. */
export function daysBetween(a: ISODate | number, b: ISODate | number): number {
  return Math.floor((toMs(b) - toMs(a)) / DAY_MS);
}

/** UTC calendar date 'YYYY-MM-DD'. */
export function toDateString(d: ISODate | number): string {
  return new Date(toMs(d)).toISOString().slice(0, 10);
}

export function addDays(d: ISODate | number, days: number): string {
  return toDateString(toMs(toDateString(d)) + days * DAY_MS);
}

/** Last calendar day of each month from the month of `from` up to the month before `to`. */
export function monthEnds(from: ISODate, to: ISODate): string[] {
  const out: string[] = [];
  const start = new Date(toMs(toDateString(from)));
  const end = toMs(toDateString(to));
  let y = start.getUTCFullYear();
  let m = start.getUTCMonth();
  for (;;) {
    const lastDay = Date.UTC(y, m + 1, 0);
    if (lastDay >= end) break;
    out.push(toDateString(lastDay));
    m += 1;
    if (m === 12) {
      m = 0;
      y += 1;
    }
  }
  return out;
}
