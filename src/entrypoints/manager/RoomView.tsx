// A room's View menu, on its bar beside Edit, named after what shows: its channel, the board, both, its Panel or its moderator's
// chat (the one picked last is what the room opens on), then how its board is shown, kept for this room alone (rooms/views). What
// the room is (its agents, its moderator's note, memory and limits) stays in its form.
import { useEffect, useRef, useState } from 'react';
import { errorText } from '../../core/errors';
import { BOARD_COLUMNS, DEFAULT_VIEW, resetRoomView, sameView, saveDefaultRoomView, saveRoomView, viewOf, type BoardColumn, type RoomViewPrefs, type RoomViews } from '../../rooms/views';
import type { Room } from '../../rooms/store';
import { Icon } from '../../ui/chat-icons';
import { VIEW_NAMES, type RoomView } from './RoomBoard';

export const COLUMN_TITLES: Record<BoardColumn, string> = { todo: 'To do', working: 'Working', done: 'Done', ended: 'Ended' };

function Switch({ label, hint, on, onChange }: { label: string; hint: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="room-view-switch">
      <span>{label}<span className="hint">{hint}</span></span>
      <input type="checkbox" role="switch" checked={on} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

const SHOWN: { v: RoomView; hint: string }[] = [
  { v: 'channel', hint: 'What everyone says, in one place (B)' },
  { v: 'both', hint: 'The channel and the board side by side (B)' },
  { v: 'board', hint: 'The board alone' },
  { v: 'panel', hint: 'Its page: the agents, what each is on, what asks you' },
  { v: 'conversation', hint: 'Its own chat: files, voice, its model' },
];

export function RoomViewMenu({ room, views, shown, onShow }: { room: Room; views: RoomViews; shown: RoomView; onShow: (v: RoomView) => void }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const box = useRef<HTMLSpanElement>(null);
  // What was just picked, until the stored views say it (a control does not wait for the write).
  const [draft, setDraft] = useState<RoomViewPrefs>();
  useEffect(() => setDraft(undefined), [views]);
  const view = draft ?? viewOf(views, room.id);
  const own = room.id in views.rooms || !!draft;
  const base = views.default ?? DEFAULT_VIEW;
  const changed = own && !sameView(view, base);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc, true);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc, true); };
  }, [open]);
  const run = (p: Promise<void>) => { setError(''); p.catch((e: unknown) => setError(errorText(e))); };
  const change = (part: Partial<RoomViewPrefs>) => {
    const next = { ...view, ...part };
    setDraft(next);
    run(saveRoomView(room.id, next));
  };
  const column = (c: BoardColumn, on: boolean) => {
    const columns = BOARD_COLUMNS.filter((x) => (x === c ? on : view.columns.includes(x)));
    if (columns.length) change({ columns });
  };
  return (
    <span className="room-view" ref={box}>
      <button className={`room-view-button${open ? ' on' : ''}`} onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="dialog" title={`How ${room.name} is shown`}>
        <Icon name="watch" size={14} /> {VIEW_NAMES[shown]}{changed && <span className="room-view-changed" title="Not as rooms are shown by default" aria-label="changed" />}
      </button>
      {open && (
        <div className="room-view-menu" role="dialog" aria-label={`View of ${room.name}`}>
          <div className="room-view-shows" role="radiogroup" aria-label="Show">
            {SHOWN.map(({ v, hint }) => (
              <button key={v} role="radio" aria-checked={shown === v} title={hint} onClick={() => { onShow(v); setOpen(false); }}>
                <Icon name={v === 'panel' ? 'home' : v === 'channel' ? 'comment' : v === 'conversation' ? 'agent' : 'board'} size={15} />
                <span><b>{VIEW_NAMES[v]}</b><span className="hint">{hint}</span></span>
              </button>
            ))}
          </div>
          <div className="room-view-sub">Board</div>
          <div className="room-view-row">
            <span>The board's columns</span>
            <span className="room-view-checks">
              {BOARD_COLUMNS.map((c) => (
                <label key={c}><input type="checkbox" checked={view.columns.includes(c)} disabled={view.columns.length === 1 && view.columns.includes(c)} onChange={(e) => column(c, e.target.checked)} /> {COLUMN_TITLES[c]}</label>
              ))}
            </span>
          </div>
          <div className="room-view-row">
            <span>Task cards</span>
            <span className="room-view-seg" role="radiogroup" aria-label="Task cards">
              <button role="radio" aria-checked={view.compact} onClick={() => change({ compact: true })}>Compact</button>
              <button role="radio" aria-checked={!view.compact} onClick={() => change({ compact: false })}>Full</button>
            </span>
          </div>
          <Switch label="Fold earlier messages' tasks" hint="Once they have settled; the board's bar shows them again" on={view.fold} onChange={(fold) => change({ fold })} />
          <Switch label="Task sessions in the sidebar" hint="Under the room; off, they stay on the board" on={view.sidebar} onChange={(sidebar) => change({ sidebar })} />
          {error && <p className="room-action-error" role="alert">{error}</p>}
          <div className="room-view-foot">
            <span className="hint">{own ? `Kept for ${room.name} alone` : 'As rooms are shown by default'}</span>
            <button disabled={!own} onClick={() => run(resetRoomView(room.id))} title="Show it as rooms are by default">Reset</button>
            <button disabled={sameView(view, base) && !!views.default} onClick={() => run(saveDefaultRoomView(view))} title="New rooms, and those with no view of their own, are shown so">Use as default</button>
          </div>
        </div>
      )}
    </span>
  );
}
