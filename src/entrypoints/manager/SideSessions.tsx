// The filter of the sidebar's History (manager/list-filter): which conversations (All, Projects, Rooms,
// Unassigned), of which agent, and the latest or the oldest first. Kept in this browser. Its button is on the
// History's head; the sessions open in the page (the sidebar's Current) are not filtered.
import { useState } from 'react';
import { Icon } from '../../ui/chat-icons';
import { Popover } from '../../ui/Popover';
import { DEFAULT_LIST_FILTER, isFiltered, LIST_KIND_NAME, LIST_KINDS, listFilterOf, type ListFilter } from '../../manager/list-filter';

const FILTER_KEY = 'manager:list-filter';

export function useListFilter(): [ListFilter, (f: ListFilter) => void] {
  const [filter, setFilter] = useState<ListFilter>(() => {
    try {
      return listFilterOf(JSON.parse(localStorage.getItem(FILTER_KEY) ?? 'null'));
    } catch {
      return DEFAULT_LIST_FILTER;
    }
  });
  const set = (f: ListFilter) => {
    setFilter(f);
    try {
      localStorage.setItem(FILTER_KEY, JSON.stringify(f));
    } catch {
      // kept for this visit only
    }
  };
  return [filter, set];
}

interface FilterProps {
  filter: ListFilter;
  agents: string[];
  onFilter: (f: ListFilter) => void;
}

const saidOf = (filter: ListFilter) => [LIST_KIND_NAME[filter.kind], filter.agent, filter.oldest && 'oldest first'].filter(Boolean).join(' · ');

// The menu opens under its button, inside the sidebar's list: low in it, the list scrolls to show it whole.
const inSight = (menu: HTMLElement | null) => menu?.scrollIntoView?.({ block: 'nearest' });

// The filter's button and its menu, which stays open while its choices are made.
export function SessionsFilter({ filter, agents, onFilter }: FilterProps) {
  const { agent: _agent, ...anyAgent } = filter;
  const { oldest: _oldest, ...latest } = filter;
  const said = saidOf(filter);
  const option = (label: string, checked: boolean, pick: () => void) => (
    <button key={label} role="menuitemradio" aria-checked={checked} className="menu-option" onClick={pick}>{label}</button>
  );
  return (
      <Popover className={`side-sessions-filter${isFiltered(filter) ? ' on' : ''}`} title={`Filter the sessions: ${said}`} label={<Icon name="filter" size={13} />}>
        {() => (
          <div className="menu side-sessions-menu" role="menu" aria-label="Filter the sessions" ref={inSight}>
            <div role="group" aria-label="Show">
              <span className="menu-label">Show</span>
              {LIST_KINDS.map((k) => option(LIST_KIND_NAME[k], filter.kind === k, () => onFilter({ ...anyAgent, kind: k })))}
            </div>
            <div role="group" aria-label="Agent">
              <span className="menu-label">Agent</span>
              {option('Any agent', filter.agent === undefined, () => onFilter(anyAgent))}
              {[...new Set([...agents, ...(filter.agent ? [filter.agent] : [])])].map((a) => option(a, filter.agent === a, () => onFilter({ ...filter, agent: a })))}
            </div>
            <div role="group" aria-label="Order">
              <span className="menu-label">Order</span>
              {option('Newest first', !filter.oldest, () => onFilter(latest))}
              {option('Oldest first', !!filter.oldest, () => onFilter({ ...filter, oldest: true }))}
            </div>
          </div>
        )}
      </Popover>
  );
}
