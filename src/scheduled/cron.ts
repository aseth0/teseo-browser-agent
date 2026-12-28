// A scheduled task's cron line (When → Cron): five fields, in local time: minute, hour, day of the month, month,
// day of the week. Each field: `*`, a number, a list `1,15`, a range `8-18`, a step `*/15` or `8-18/2`; months
// may be `jan`…`dec`, days `sun`…`sat` (0 and 7 are Sunday). As in cron, when both the day of the month and the
// day of the week are given, a day that matches either runs. `@hourly`, `@daily`, `@weekly`, `@monthly` and
// `@yearly` stand for their lines. Pure: nothing here reads the clock.
import { MIN_EVERY_MINUTES } from './types';

export interface Cron {
  minutes: number[];
  hours: number[];
  days: number[]; // of the month, 1-31
  months: number[]; // 1-12
  weekdays: number[]; // 0 Sunday … 6 Saturday
  anyDay: boolean; // day of the month `*`
  anyWeekday: boolean; // day of the week `*`
  fields: string[]; // as written, five
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const MACROS: Record<string, string> = { '@hourly': '0 * * * *', '@daily': '0 0 * * *', '@midnight': '0 0 * * *', '@weekly': '0 0 * * 0', '@monthly': '0 0 1 * *', '@yearly': '0 0 1 1 *', '@annually': '0 0 1 1 *' };

interface FieldSpec {
  name: string;
  min: number;
  max: number;
  names?: string[];
  base?: number; // the number of names[0]
}
const SPECS: FieldSpec[] = [
  { name: 'Minute', min: 0, max: 59 },
  { name: 'Hour', min: 0, max: 23 },
  { name: 'Day of the month', min: 1, max: 31 },
  { name: 'Month', min: 1, max: 12, names: MONTHS, base: 1 },
  { name: 'Day of the week', min: 0, max: 7, names: WEEKDAYS, base: 0 },
];

const range = (from: number, to: number, step = 1) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);

function field(text: string, spec: FieldSpec): number[] | string {
  const value = (s: string): number | undefined => {
    const named = spec.names?.indexOf(s.toLowerCase()) ?? -1;
    if (named >= 0) return named + (spec.base ?? 0);
    return /^\d+$/.test(s) ? Number(s) : undefined;
  };
  const out = new Set<number>();
  for (const part of text.split(',')) {
    const m = /^([^/]+)(?:\/(\d+))?$/.exec(part);
    if (!m?.[1]) return `${spec.name}: “${part}” is not a value, a range or a step.`;
    const step = m[2] === undefined ? 1 : Number(m[2]);
    if (!(step >= 1)) return `${spec.name}: a step is 1 at least.`;
    let from: number;
    let to: number;
    const body = m[1];
    if (body === '*') [from, to] = [spec.min, spec.max === 7 ? 6 : spec.max];
    else {
      const [a = '', b] = body.split('-');
      const va = value(a);
      const vb = b === undefined ? undefined : value(b);
      if (va === undefined || (b !== undefined && vb === undefined)) return `${spec.name}: “${body}” is not ${spec.names ? 'a number or a name' : 'a number'}.`;
      from = va;
      to = vb ?? (m[2] === undefined ? va : spec.max);
    }
    for (const n of [from, to]) if (n < spec.min || n > spec.max) return `${spec.name} ${n}: ${spec.name.toLowerCase()}s go from ${spec.min} to ${spec.max === 7 ? 6 : spec.max}.`;
    if (from > to) return `${spec.name}: ${from}-${to} goes backwards.`;
    for (const n of range(from, to, step)) out.add(spec.max === 7 && n === 7 ? 0 : n);
  }
  return [...out].sort((a, b) => a - b);
}

// The line read, or why it cannot be.
export function parseCron(line: string): Cron | { error: string } {
  const text = MACROS[line.trim().toLowerCase()] ?? line.trim();
  const fields = text.split(/\s+/).filter(Boolean);
  if (fields.length !== 5) return { error: `A cron line has five fields (minute, hour, day of the month, month, day of the week): this one has ${fields.length}.` };
  const read = fields.map((f, i) => field(f, SPECS[i]!));
  const bad = read.find((r) => typeof r === 'string');
  if (typeof bad === 'string') return { error: bad };
  const [minutes = [], hours = [], days = [], months = [], weekdays = []] = read as number[][];
  return { minutes, hours, days, months, weekdays, anyDay: fields[2] === '*', anyWeekday: fields[4] === '*', fields };
}

const dayMatches = (c: Cron, d: Date) => {
  if (!c.months.includes(d.getMonth() + 1)) return false;
  const byDay = c.days.includes(d.getDate());
  const byWeekday = c.weekdays.includes(d.getDay());
  if (c.anyDay && c.anyWeekday) return true;
  if (c.anyDay) return byWeekday;
  if (c.anyWeekday) return byDay;
  return byDay || byWeekday;
};

// Its next run after `after` (none within eight years: a day that never comes, as February 30).
export function nextCron(c: Cron, after: number): number | undefined {
  const start = new Date(after);
  start.setSeconds(0, 0);
  for (let i = 0; i < 366 * 8; i++) {
    const day = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    if (!dayMatches(c, day)) continue;
    for (const h of c.hours)
      for (const m of c.minutes) {
        const t = new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m).getTime();
        if (t > after) return t;
      }
  }
  return undefined;
}

// Its next `count` runs.
export function nextCronRuns(c: Cron, after: number, count: number): number[] {
  const out: number[] = [];
  for (let t = nextCron(c, after); t !== undefined && out.length < count; t = nextCron(c, t)) out.push(t);
  return out;
}

// The shortest wait between two runs, in minutes: within an hour, and across into the next one.
export function shortestGap(c: Cron): number {
  const m = c.minutes;
  let gap = Infinity;
  for (let i = 1; i < m.length; i++) gap = Math.min(gap, m[i]! - m[i - 1]!);
  const nextHourToo = c.hours.some((h) => c.hours.includes((h + 1) % 24));
  if (nextHourToo) gap = Math.min(gap, 60 - m[m.length - 1]! + m[0]!);
  return gap;
}

// Why it cannot be saved, if it cannot.
export function cronProblem(line: string): string | undefined {
  const c = parseCron(line);
  if ('error' in c) return c.error;
  const gap = shortestGap(c);
  if (gap < MIN_EVERY_MINUTES) {
    return `It runs every ${gap === 1 ? 'minute' : `${gap} minutes`} at times: more often than once every ${MIN_EVERY_MINUTES} minutes. Try ${[`*/${MIN_EVERY_MINUTES}`, ...c.fields.slice(1)].join(' ')}.`;
  }
  if (nextCron(c, 0) === undefined) return 'That day never comes.';
  return undefined;
}

// In words (its row, its page, under the line in the form).
const DAY_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n: number) => String(n).padStart(2, '0');
const hhmm = (h: number, m: number) => `${pad(h)}:${pad(m)}`;
const stepOf = (f: string) => /^\*\/(\d+)$/.exec(f)?.[1];
// 1,2,3,4,5 → "Monday to Friday"; 1,3,5 → "Mon, Wed, Fri"
function runText(list: number[], long: string[], short: string[], order: number[]): string {
  const sorted = order.filter((n) => list.includes(n));
  const idx = sorted.map((n) => order.indexOf(n));
  const contiguous = idx.every((v, i) => i === 0 || v === idx[i - 1]! + 1);
  return contiguous && sorted.length > 2 ? `${long[sorted[0]!]} to ${long[sorted[sorted.length - 1]!]}` : sorted.map((n) => (sorted.length === 1 ? long[n] : short[n])).join(', ');
}

export function cronText(c: Cron): string {
  const [fm = '*', fh = '*'] = c.fields;
  let time: string;
  const minuteStep = stepOf(fm);
  const hourStep = stepOf(fh);
  const fewTimes = c.minutes.length * c.hours.length <= 4 && fh !== '*' && !hourStep;
  if (fewTimes) time = `At ${c.hours.flatMap((h) => c.minutes.map((m) => hhmm(h, m))).join(', ')}`;
  else {
    const m0 = c.minutes[0] ?? 0;
    const every = fm === '*' ? 'Every minute' : minuteStep ? `Every ${minuteStep} minutes` : c.minutes.length === 1 ? (m0 === 0 ? 'Every hour' : `Every hour at minute ${m0}`) : `At minutes ${c.minutes.join(', ')}`;
    if (fh === '*') time = every;
    else if (hourStep && c.minutes.length === 1) time = `Every ${hourStep} hours${m0 ? ` at minute ${m0}` : ''}`;
    else {
      const contiguous = c.hours.every((h, i) => i === 0 || h === c.hours[i - 1]! + 1);
      const first = c.hours[0] ?? 0;
      const last = c.hours[c.hours.length - 1] ?? 0;
      time = contiguous && c.hours.length > 1 ? `${every}, from ${hhmm(first, m0)} to ${hhmm(last, c.minutes[c.minutes.length - 1] ?? 0)}` : `${every}, in the hours ${c.hours.map((h) => pad(h)).join(', ')}`;
    }
  }
  const parts = [time];
  if (!c.anyWeekday && c.weekdays.length < 7) parts.push(runText(c.weekdays, DAY_LONG, DAY_SHORT, [1, 2, 3, 4, 5, 6, 0]));
  if (!c.anyDay) parts.push(`${c.anyWeekday ? 'on' : 'or on'} day${c.days.length > 1 ? 's' : ''} ${c.days.join(', ')} of the month`);
  if (c.months.length < 12) parts.push(`in ${c.months.map((m) => MONTH_SHORT[m - 1]).join(', ')}`);
  return parts.join(', ');
}

// Lines to start from (the form's Start from).
export const CRON_EXAMPLES: { label: string; line: string }[] = [
  { label: 'Weekdays at 9', line: '0 9 * * 1-5' },
  { label: 'Every hour', line: '0 * * * *' },
  { label: 'Every 15 min, office hours', line: '*/15 8-18 * * 1-5' },
  { label: '1st of the month', line: '0 9 1 * *' },
  { label: 'Sundays at 20:00', line: '0 20 * * 0' },
];
