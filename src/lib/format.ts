// Время на Majestic RP — московское, поэтому всё показываем в МСК (UTC+3, без перехода на летнее).

const dayTime = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'Europe/Moscow', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
});
const timeOnly = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'Europe/Moscow', hour: '2-digit', minute: '2-digit',
});
const dayLong = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'Europe/Moscow', weekday: 'short', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit',
});

const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Moscow', year: 'numeric', month: '2-digit', day: '2-digit' });
/** День по МСК: «2026-12-15». */
export function mskDay(d: Date | string): string {
  return ymd.format(new Date(d));
}

/** «15.12, 21:04» */
export function fmtDayTime(d: Date | string): string {
  return dayTime.format(new Date(d));
}
/** «21:04» */
export function fmtTime(d: Date | string): string {
  return timeOnly.format(new Date(d));
}
/** «вс, 20 декабря, 20:00» */
export function fmtLong(d: Date | string): string {
  return dayLong.format(new Date(d));
}

/** Слово в нужной форме: plural(5, ['дело', 'дела', 'дел']) → «дел». */
export function plural(n: number, [one, few, many]: readonly [string, string, string]): string {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b === 1) return one;
  if (b >= 2 && b <= 4) return few;
  return many;
}
