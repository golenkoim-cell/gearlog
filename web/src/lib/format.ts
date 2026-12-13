// Display formatting. Engine returns raw numbers (km, cents, ISO dates); only this file turns them into strings.
const locale = 'en-GB';
const utc = { timeZone: 'UTC' } as const;

export const km = (v: number) => `${Math.round(v).toLocaleString(locale)} km`;
export const kmPlain = (v: number) => Math.round(v).toLocaleString(locale);
export const hours = (v: number) => `${Math.round(v).toLocaleString(locale)} h`;
export const euro = (cents: number, digits = 2) =>
  new Intl.NumberFormat(locale, { style: 'currency', currency: 'EUR', minimumFractionDigits: digits, maximumFractionDigits: digits }).format(cents / 100);
export const euro0 = (cents: number) => euro(cents, 0);
/** €42 for whole euros, €42.50 otherwise — chips and list prices. */
export const euroShort = (cents: number) => euro(cents, cents % 100 === 0 ? 0 : 2);
export const pct = (progress: number) => `${Math.round(progress * 100)}%`;

const d = (iso: string) => new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso);
/** "Wed 9 Dec" */
export const shortDay = (iso: string) => d(iso).toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short', ...utc }).replace(',', '');
/** "Wed, 9 Dec" — forecast headline */
export const shortDayComma = (iso: string) => d(iso).toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short', ...utc });
export const longDate = (iso: string) => d(iso).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long', ...utc });
/** "9 Dec" */
export const dayMonth = (iso: string) => d(iso).toLocaleDateString(locale, { day: 'numeric', month: 'short', ...utc });
/** "9 Feb 2026" */
export const fullDate = (iso: string) => d(iso).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric', ...utc });
/** "Feb 2025" */
export const monthYear = (iso: string) => d(iso).toLocaleDateString(locale, { month: 'short', year: 'numeric', ...utc });
/** "December 2026" */
export const monthLong = (iso: string) => d(iso).toLocaleDateString(locale, { month: 'long', year: 'numeric', ...utc });
/** "SUN" */
export const weekdayShort = (iso: string) => d(iso).toLocaleDateString(locale, { weekday: 'short', ...utc }).toUpperCase();
export const dayOfMonth = (iso: string) => d(iso).getUTCDate();
/** "07:12" */
export const clock = (iso: string) => d(iso).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', ...utc });
/** "2 h 41 min" */
export const duration = (seconds: number) => {
  const m = Math.round(seconds / 60);
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;
};
/** "today" / "yesterday" / "Sat 5 Dec" relative to the app's today. */
export const relativeDay = (iso: string, today: string) => {
  const a = iso.slice(0, 10);
  if (a === today.slice(0, 10)) return 'today';
  const y = new Date(Date.parse(`${today.slice(0, 10)}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  return a === y ? 'yesterday' : shortDay(a);
};

/** Parse a user-typed amount ("42", "42,50", "€ 1,150") into cents; null if empty or invalid. */
export function parseCents(input: string): number | null {
  const s = input.replace(/[€\s]/g, '');
  if (!s) return null;
  // "1,150" or "1.150" as thousands; "42,50" / "42.50" as decimals.
  const m = s.match(/^(\d{1,3}(?:[.,]\d{3})+|\d+)(?:[.,](\d{1,2}))?$/);
  if (!m) return null;
  const whole = Number(m[1].replace(/[.,]/g, ''));
  const frac = m[2] ? Number(m[2].padEnd(2, '0')) : 0;
  return whole * 100 + frac;
}

/** Parse "8,412 km" / "8412" into a number; null if invalid. */
export function parseNumber(input: string): number | null {
  const s = input.replace(/[^\d.,]/g, '').replace(/,(?=\d{3}\b)/g, '').replace(',', '.');
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Cents → "42.00" for an editable money field. */
export const centsInput = (cents: number | null) => (cents == null ? '' : (cents / 100).toFixed(2));
