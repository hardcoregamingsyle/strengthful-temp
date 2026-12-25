// Local-time day keys. Key arithmetic runs in UTC so DST never skips or repeats a day.
const pad = (n: number) => String(n).padStart(2, '0');

export function dayKey(t: number): string {
  const d = new Date(t);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
const utc = (key: string) => {
  const [y, m, d] = key.split('-').map(Number);
  return Date.UTC(y!, m! - 1, d!);
};
export function addDays(key: string, n: number): string {
  return new Date(utc(key) + n * 86400000).toISOString().slice(0, 10);
}
export const daysBetween = (a: string, b: string) => Math.round((utc(b) - utc(a)) / 86400000);
/** 0 = Monday .. 6 = Sunday */
export const weekday = (key: string) => (new Date(utc(key)).getUTCDay() + 6) % 7;
export const mondayOf = (key: string) => addDays(key, -weekday(key));
/** A week is named by the day key of its Monday. */
export const weekKey = (t: number) => mondayOf(dayKey(t));
/** Local wall-clock time on a day key. */
export function at(key: string, minutesOfDay: number): number {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y!, m! - 1, d!, Math.floor(minutesOfDay / 60), minutesOfDay % 60).getTime();
}
