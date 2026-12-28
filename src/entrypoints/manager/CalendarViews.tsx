// The calendar's three views (Calendar) and a session in them. The month is a grid of days: one day takes
// the focus at a time (arrows move it, a step of a week up and down; Home and End to the week's ends;
// Page Up and Down a month), and Enter unfolds it. A day unfolded shows all its sessions over the grid,
// until Escape, a click elsewhere or a session opened. The week lists each day's sessions in a column,
// the day each with its agent, what it is and its project: both up to the limit chosen in the bar, the rest
// unfolded by "Show N more".
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type RefObject } from 'react';
import { Icon } from '../../ui/chat-icons';
import { useDismiss } from '../../ui/MenuButton';
import { plainTitle } from '../../history/title-links';
import { addDays, dayKey, dayOfKey, dayShown, monthWeeks, sameDay, startOf, startOfWeek, weekDays } from '../../manager/calendar';
import type { Session } from '../../manager/sessions';
import { projectOf, type Project } from '../../projects/store';
import { ProjectMark } from './ProjectParts';
import { detailOf } from './SessionList';
import { plural } from '../../core/util';

interface Parts {
  days: Map<string, Session[]>;
  now: number;
  projects: readonly Project[];
  marked: boolean;
  onOpen: (s: Session) => void;
}

const time = (at: number) => new Date(at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
const longDay = (d: Date) => d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
const sessionsText = (n: number) => `${n || 'no'} session${n === 1 ? '' : 's'}`;
// A day's sessions past the limit, folded: "Show N more" unfolds them, "Show fewer" folds them again.
function More({ more, unfolded, onToggle }: { more: number; unfolded: boolean; onToggle: () => void }) {
  return <button className="calendar-more" aria-expanded={unfolded} onClick={onToggle}>{unfolded ? 'Show fewer' : `Show ${more} more`}</button>;
}

const needs = (s: Session) => s.state === 'waiting' || s.state === 'failed';

// A session as a line: its state, (its time), its title, its project's box; its agent and time in its tooltip.
function Chip({ session: s, projects, marked, onOpen, withTime, sub, now, tabbable = true }: Omit<Parts, 'days'> & { session: Session; withTime?: boolean; sub?: boolean; tabbable?: boolean }) {
  const project = marked ? projectOf(s, projects) : undefined;
  const title = plainTitle(s.title);
  return (
    <button className={`calendar-chip${needs(s) ? ' needs' : ''}`} tabIndex={tabbable ? undefined : -1} onClick={() => onOpen(s)}
      title={[title, s.agent, time(startOf(s)), project?.name].filter(Boolean).join(' · ')}>
      <span className={`session-dot ${s.state}`} aria-hidden="true" />
      {withTime && <time className="calendar-time">{time(startOf(s))}</time>}
      <span className="calendar-chip-title">{title}</span>
      {project && <ProjectMark project={project} small />}
      {sub && <span className="calendar-chip-sub">{[s.agent, detailOf(s, now)].filter(Boolean).join(' · ')}</span>}
    </button>
  );
}

const WEEKDAYS = weekDays(new Date(2026, 0, 5)).map((d) => d.toLocaleDateString(undefined, { weekday: 'short' }));

export function MonthView({ day, onDay, onShowDay, ...parts }: Parts & { day: Date; onDay: (d: Date) => void; onShowDay: (d: Date) => void }) {
  const { days, now } = parts;
  const today = new Date(now);
  const [unfolded, setUnfolded] = useState<string>(); // the day shown over the grid
  const grid = useRef<HTMLDivElement>(null);
  const moved = useRef(false); // the focus follows the day moved to with the keys
  const weeks = monthWeeks(day);
  const key = dayKey(day);
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    grid.current?.querySelector<HTMLElement>(`[data-day="${key}"]`)?.focus();
  }, [key]);
  const move = (to: Date) => {
    moved.current = true;
    setUnfolded(undefined);
    onDay(to);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>, d: Date) => {
    if (e.target !== e.currentTarget) return; // a button inside the day
    const first = startOfWeek(d);
    const to: Partial<Record<string, Date>> = {
      ArrowLeft: addDays(d, -1), ArrowRight: addDays(d, 1), ArrowUp: addDays(d, -7), ArrowDown: addDays(d, 7),
      Home: first, End: addDays(first, 6),
      PageUp: new Date(d.getFullYear(), d.getMonth() - 1, Math.min(d.getDate(), 28)), PageDown: new Date(d.getFullYear(), d.getMonth() + 1, Math.min(d.getDate(), 28)),
    };
    const next = to[e.key];
    if (next) {
      e.preventDefault();
      move(next);
    } else if ((e.key === 'Enter' || e.key === ' ') && days.get(dayKey(d))?.length) {
      e.preventDefault();
      setUnfolded(dayKey(d));
    }
  };
  // Closed by Escape or its button: the focus goes back to its day.
  const close = (focusDay: boolean) => {
    const was = unfolded;
    setUnfolded(undefined);
    if (was && focusDay) grid.current?.querySelector<HTMLElement>(`[data-day="${was}"]`)?.focus();
  };
  return (
    <div className="calendar-month-wrap">
      <div className="calendar-month" role="grid" aria-label={day.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })} ref={grid}>
        <div role="row" className="calendar-row">
          {WEEKDAYS.map((w) => <div key={w} role="columnheader" className="calendar-weekday">{w}</div>)}
        </div>
        {weeks.map((week) => (
          <div key={dayKey(week[0]!)} role="row" className="calendar-row">
            {week.map((d) => {
              const k = dayKey(d);
              const list = days.get(k) ?? [];
              const { shown, more } = dayShown(list);
              const out = d.getMonth() !== day.getMonth();
              const isToday = sameDay(d, today);
              return (
                <div key={k} role="gridcell" data-day={k} tabIndex={k === key ? 0 : -1} aria-current={isToday ? 'date' : undefined}
                  aria-label={`${longDay(d)}${isToday ? ', today' : ''}: ${sessionsText(list.length)}`}
                  className={`calendar-day${out ? ' out' : ''}${isToday ? ' today' : ''}`}
                  onKeyDown={(e) => onKeyDown(e, d)} onFocus={(e) => { if (e.target === e.currentTarget && k !== key && !out) onDay(d); }}>
                  <button className="calendar-num" tabIndex={-1} onClick={() => onShowDay(d)} title={`Show ${longDay(d)}`}>{d.getDate()}</button>
                  {shown.map((s) => <Chip key={s.id} session={s} tabbable={false} {...parts} />)}
                  {more > 0 && (
                    <button className="calendar-more" tabIndex={-1} aria-haspopup="dialog" aria-expanded={unfolded === k} onClick={() => setUnfolded(k)}>+{more} more</button>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      {unfolded && <DayOver dayKey={unfolded} grid={grid} onClose={close} onShowDay={onShowDay} {...parts} />}
    </div>
  );
}

// A day's every session, over the grid at its cell.
function DayOver({ dayKey: k, grid, onClose, onShowDay, ...parts }: Parts & { dayKey: string; grid: RefObject<HTMLDivElement | null>; onClose: (focusDay: boolean) => void; onShowDay: (d: Date) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<CSSProperties>({ visibility: 'hidden' });
  const d = dayOfKey(k);
  const list = parts.days.get(k) ?? [];
  useDismiss(ref, true, (by) => onClose(by === 'escape'));
  useLayoutEffect(() => {
    const cell = grid.current?.querySelector<HTMLElement>(`[data-day="${k}"]`);
    const box = grid.current?.getBoundingClientRect();
    if (!cell || !box || !ref.current) return;
    const r = cell.getBoundingClientRect();
    const width = ref.current.offsetWidth;
    setPlace({ top: r.top - box.top, left: Math.max(0, Math.min(r.left - box.left - 8, box.width - width)) });
    ref.current.querySelector<HTMLElement>('.calendar-chip')?.focus();
  }, [grid, k]);
  return (
    <div className="calendar-over" role="dialog" aria-label={`${longDay(d)}: ${sessionsText(list.length)}`} ref={ref} style={place}>
      <div className="calendar-over-head">
        <strong>{longDay(d)}</strong>
        <span className="calendar-count">{sessionsText(list.length)}</span>
        <button className="icon-button" onClick={() => onClose(true)} title="Close" aria-label="Close"><Icon name="close" /></button>
      </div>
      <div role="list">
        {list.map((s) => <div key={s.id} role="listitem"><Chip session={s} withTime {...parts} /></div>)}
      </div>
      <button className="link-button calendar-over-day" onClick={() => onShowDay(d)}>Open in the day view</button>
    </div>
  );
}

export function WeekView({ day, limit, onShowDay, ...parts }: Parts & { day: Date; limit: number; onShowDay: (d: Date) => void }) {
  const today = new Date(parts.now);
  const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(new Set()); // the days shown whole
  const toggle = (k: string) => setUnfolded((was) => { const next = new Set(was); if (!next.delete(k)) next.add(k); return next; });
  return (
    <div className="calendar-week">
      {weekDays(day).map((d) => {
        const k = dayKey(d);
        const list = parts.days.get(k) ?? [];
        const { shown, more } = dayShown(list, unfolded.has(k) ? list.length : limit);
        const isToday = sameDay(d, today);
        return (
          <section key={k} className={`calendar-week-day${isToday ? ' today' : ''}`} aria-label={`${longDay(d)}${isToday ? ', today' : ''}: ${sessionsText(list.length)}`}>
            <div className="calendar-week-head">
              <span>{d.toLocaleDateString(undefined, { weekday: 'short' })}</span>
              <button className="calendar-num" onClick={() => onShowDay(d)} title={`Show ${longDay(d)}`} aria-current={isToday ? 'date' : undefined}>{d.getDate()}</button>
              <span className="calendar-count">{list.length || ''}</span>
            </div>
            <div className="calendar-week-body" role="list">
              {list.length
                ? shown.map((s) => <div key={s.id} role="listitem"><Chip session={s} withTime sub {...parts} /></div>)
                : <span className="calendar-none">No sessions</span>}
            </div>
            {list.length > limit && <More more={more} unfolded={unfolded.has(k)} onToggle={() => toggle(k)} />}
          </section>
        );
      })}
    </div>
  );
}

export function DayView({ day, limit, ...parts }: Parts & { day: Date; limit: number }) {
  const { now, projects, onOpen } = parts;
  const k = dayKey(day);
  const [unfolded, setUnfolded] = useState<string>(); // the day shown whole
  const list = parts.days.get(k) ?? [];
  if (!list.length) return <p className="calendar-none calendar-day-none">No sessions on this day.</p>;
  const { shown, more } = dayShown(list, unfolded === k ? list.length : limit);
  return (
    <>
    <div className="calendar-day-list" role="list" aria-label={longDay(day)}>
      {shown.map((s) => {
        const project = projectOf(s, projects);
        const turns = s.conversation?.turns;
        const touched = s.conversation && !sameDay(new Date(s.conversation.updatedAt), new Date(startOf(s))) ? new Date(s.conversation.updatedAt) : undefined;
        return (
          <div key={s.id} role="listitem">
            <button className={`calendar-day-row${needs(s) ? ' needs' : ''}`} onClick={() => onOpen(s)}>
              <time className="calendar-time">{time(startOf(s))}</time>
              <span className={`session-dot ${s.state}`} aria-hidden="true" />
              <span className="calendar-day-main">
                <span className="calendar-day-title">{plainTitle(s.title)}</span>
                <span className="calendar-day-sub">{[s.agent, detailOf(s, now), turns !== undefined && plural(turns, 'message')].filter(Boolean).join(' · ')}</span>
              </span>
              <span className="calendar-day-project">{project && <><ProjectMark project={project} small />{project.name}</>}</span>
              <span className="calendar-day-touched">{touched && `Last touched ${touched.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`}</span>
            </button>
          </div>
        );
      })}
    </div>
    {list.length > limit && <More more={more} unfolded={unfolded === k} onToggle={() => setUnfolded(unfolded === k ? undefined : k)} />}
    </>
  );
}
