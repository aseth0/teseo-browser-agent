// The Agents Panel's search, opened from the sidebar's Search: a box over the page with a field, the tabs of
// what to look in (All, Sessions, Projects, Rooms, Agents) and what is found (manager/search), in groups. With
// nothing typed: the sessions that need you, then the latest. An agent picked starts a session with it. ↑ ↓ move through what is found, Enter opens the one
// marked, Escape or a click outside closes it.
import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Icon } from '../../ui/chat-icons';
import { useDismiss } from '../../ui/MenuButton';
import { search, SEARCH_TAB_NAME, SEARCH_TABS, type Searched, type SearchItem, type SearchTab } from '../../manager/search';
import type { Session } from '../../manager/sessions';
import { ago } from './SessionList';

interface Props extends Searched {
  now: number;
  onSession: (s: Session) => void;
  onProject: (id: string) => void;
  onRoom: (id: string) => void;
  onAgent: (id: string) => void; // a new session with it
  onClose: () => void;
}

const ICON = { session: 'history', project: 'folder', room: 'agents', agent: 'newChat' } as const;

export function SearchPalette({ now, onSession, onProject, onRoom, onAgent, onClose, ...searched }: Props) {
  const { sessions, projects, rooms, agents } = searched;
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<SearchTab>('all');
  const [at, setAt] = useState(0); // the one marked, of all that is found
  const box = useRef<HTMLDivElement>(null);
  useDismiss(box, true, onClose);
  const groups = useMemo(() => search(query, tab, { sessions, projects, rooms, agents }), [query, tab, sessions, projects, rooms, agents]);
  const found = groups.flatMap((g) => g.items);
  const marked = Math.min(at, found.length - 1);
  const pick = (item: SearchItem) => {
    onClose();
    if (item.kind === 'session') onSession(item.session);
    else if (item.kind === 'project') onProject(item.id);
    else if (item.kind === 'room') onRoom(item.id);
    else onAgent(item.id);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const to = { ArrowDown: marked + 1, ArrowUp: marked - 1 }[e.key];
    if (to !== undefined && found.length) {
      e.preventDefault();
      const next = (to + found.length) % found.length;
      setAt(next);
      box.current?.querySelector(`[data-at="${next}"]`)?.scrollIntoView?.({ block: 'nearest' });
    } else if (e.key === 'Enter' && found[marked]) {
      e.preventDefault();
      pick(found[marked]);
    }
  };
  let n = 0;
  return (
    <div className="search-palette-back">
      <div className="search-palette" role="dialog" aria-modal="true" aria-label="Search" ref={box} onKeyDown={onKeyDown}>
        <div className="search-palette-field">
          <Icon name="search" size={15} />
          <input type="text" placeholder="Search" aria-label="Search" autoFocus value={query} role="combobox" aria-expanded aria-controls="search-palette-found"
            aria-activedescendant={found[marked] ? `search-found-${marked}` : undefined}
            onChange={(e) => { setQuery(e.target.value); setAt(0); }} />
          <button className="icon-button" onClick={onClose} title="Close" aria-label="Close"><Icon name="close" /></button>
        </div>
        <div className="search-palette-tabs" role="group" aria-label="Look in">
          {SEARCH_TABS.map((t) => <button key={t} aria-pressed={tab === t} onClick={() => { setTab(t); setAt(0); }}>{SEARCH_TAB_NAME[t]}</button>)}
        </div>
        <div className="search-palette-found" id="search-palette-found" role="listbox" aria-label="Found">
          {groups.map((g) => (
            <div key={g.name} role="group" aria-label={g.name}>
              <h2 className="search-palette-group">{g.name}</h2>
              {g.items.map((item) => {
                const i = n++;
                return (
                  <button key={`${item.kind}:${item.id}`} id={`search-found-${i}`} data-at={i} role="option" aria-selected={i === marked} tabIndex={-1}
                    className={`search-palette-item${item.kind === 'session' ? ` ${item.session.state}` : ''}`} onClick={() => pick(item)} onMouseMove={() => i !== marked && setAt(i)}>
                    <Icon name={ICON[item.kind]} size={15} />
                    <span className="search-palette-title">{item.title}</span>
                    {item.sub && <span className="search-palette-sub">· {item.sub}</span>}
                    {item.kind === 'session' && <span className="search-palette-when">{ago(item.session.at, now)}</span>}
                  </button>
                );
              })}
            </div>
          ))}
          {!found.length && <p className="empty">{query.trim() ? 'Nothing matches.' : 'Nothing here yet.'}</p>}
        </div>
      </div>
    </div>
  );
}
