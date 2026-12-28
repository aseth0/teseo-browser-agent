// The Agents Panel's calendar of sessions (manager/calendar), on Home and on a project's page: a month, a
// week or a day (the view last chosen, in this browser), moved back and on and back to today. The month shows
// 4 sessions a day; "+N more", or Enter on a day, unfolds the day over the grid. The week and the day show 10 a
// day, or the 15 or 20 chosen in the bar (kept in this browser); "Show N more" unfolds the rest. A session opens
// as from the list; a day's number shows that day.
import { useMemo, useState } from 'react';
import { Icon } from '../../ui/chat-icons';
import { MenuButton } from '../../ui/MenuButton';
import { byDay, CALENDAR_VIEWS, DAY_LIMITS, isCalendarView, isDayLimit, showsToday, startOfDay, startOfWeek, step, type CalendarView, type DayLimit } from '../../manager/calendar';
import type { Session } from '../../manager/sessions';
import type { Project } from '../../projects/store';
import { DayView, MonthView, WeekView } from './CalendarViews';

const VIEW_KEY = 'manager:calendar';
const VIEW_NAME: Record<CalendarView, string> = { month: 'Month', week: 'Week', day: 'Day' };

function useView(): [CalendarView, (v: CalendarView) => void] {
  const [view, setView] = useState<CalendarView>(() => {
    try {
      const kept = localStorage.getItem(VIEW_KEY);
      return isCalendarView(kept) ? kept : 'month';
    } catch {
      return 'month';
    }
  });
  const set = (v: CalendarView) => {
    setView(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      // kept for this visit only
    }
  };
  return [view, set];
}

const LIMIT_KEY = 'manager:calendar-limit';
function useLimit(): [DayLimit, (n: DayLimit) => void] {
  const [limit, setLimit] = useState<DayLimit>(() => {
    try {
      const kept = Number(localStorage.getItem(LIMIT_KEY));
      return isDayLimit(kept) ? kept : DAY_LIMITS[0];
    } catch {
      return DAY_LIMITS[0];
    }
  });
  const set = (n: DayLimit) => {
    setLimit(n);
    try {
      localStorage.setItem(LIMIT_KEY, String(n));
    } catch {
      // kept for this visit only
    }
  };
  return [limit, set];
}

// What the view shows, as its title: "December 2026", "14–20 December 2026", "Saturday, 19 December 2026".
function titleOf(view: CalendarView, day: Date): string {
  if (view === 'month') return day.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  if (view === 'day') return day.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const first = startOfWeek(day);
  const last = new Date(first.getFullYear(), first.getMonth(), first.getDate() + 6);
  const fmt = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
  return fmt.formatRange(first, last);
}

export interface CalendarProps {
  sessions: Session[];
  now: number;
  projects: readonly Project[];
  marked: boolean; // each session says its project (those of every project are shown)
  onOpen: (s: Session) => void;
  label?: string; // its region's name (else "Calendar of sessions")
}

export function Calendar({ sessions, now, projects, marked, onOpen, label = 'Calendar of sessions' }: CalendarProps) {
  const [view, setView] = useView();
  const [limit, setLimit] = useLimit();
  const [day, setDay] = useState(() => startOfDay(new Date(now))); // the day the view is on
  const days = useMemo(() => byDay(sessions), [sessions]);
  const today = new Date(now);
  const showDay = (d: Date) => {
    setDay(d);
    setView('day');
  };
  const parts = { days, now, projects, marked, onOpen };
  return (
    <section className="calendar" aria-label={label}>
      <div className="calendar-bar">
        <button className="icon-button calendar-prev" onClick={() => setDay(step(view, day, -1))} title={`Previous ${view}`} aria-label={`Previous ${view}`}><Icon name="chevron" size={16} /></button>
        <button className="icon-button" onClick={() => setDay(step(view, day, 1))} title={`Next ${view}`} aria-label={`Next ${view}`}><Icon name="chevron" size={16} /></button>
        <button className="calendar-today" onClick={() => setDay(startOfDay(today))} disabled={showsToday(view, day, today)}>Today</button>
        <h2 className="calendar-title" aria-live="polite">{titleOf(view, day)}</h2>
        {view !== 'month' && (
          <MenuButton label={`${limit} a day`} title="How many sessions a day shows before Show more"
            items={DAY_LIMITS.map((n) => ({ label: `${n} a day`, current: n === limit, onSelect: () => setLimit(n) }))} />
        )}
        <div className="calendar-views" role="group" aria-label="View">
          {CALENDAR_VIEWS.map((v) => <button key={v} aria-pressed={view === v} onClick={() => setView(v)}>{VIEW_NAME[v]}</button>)}
        </div>
      </div>
      {view === 'month' && <MonthView day={day} onDay={setDay} onShowDay={showDay} {...parts} />}
      {view === 'week' && <WeekView day={day} limit={limit} onShowDay={showDay} {...parts} />}
      {view === 'day' && <DayView day={day} limit={limit} {...parts} />}
    </section>
  );
}
