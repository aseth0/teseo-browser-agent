// The memory items of a project or a room: those saved in its sessions (an item's projectId; a room's id
// is its runs' project). On a project's own page, and in a popover on a room's bar. Edited in Settings →
// Memory, as any item.
import { useEffect, useRef, useState } from 'react';
import { latestFirst, memoryLabel, memorySites, memoryStore, type MemoryItem } from '../../memory/store';
import { Icon } from '../../ui/chat-icons';
import { openOptions } from '../../ui/open-options';

// Every memory item, kept up to date as it changes.
export function useMemoryItems(): MemoryItem[] {
  const [items, setItems] = useState<MemoryItem[]>([]);
  useEffect(() => {
    let live = true;
    memoryStore.load().then((all) => live && setItems(all), () => undefined);
    const off = memoryStore.onChanged((all) => setItems(all));
    return () => { live = false; off(); };
  }, []);
  return items;
}

export const memoryOf = (items: MemoryItem[], id: string): MemoryItem[] => items.filter((m) => m.projectId === id).sort(latestFirst);

// What its sessions see besides: only these (internal), or those of outside too.
const seenText = (internal: boolean) => (internal ? 'Its sessions see only these.' : 'Its sessions see these first, and the rest of your memory too.');

export function MemoryListBody({ items, internal }: { items: MemoryItem[]; internal: boolean }) {
  if (!items.length) return <p className="empty muted">None yet: what its sessions save to memory shows here. {seenText(internal)}</p>;
  return (
    <>
      <ul className="scope-memory-list">
        {items.map((m) => {
          const sites = memorySites(m);
          return (
            <li key={m.id} className={m.enabled ? undefined : 'off'}>
              <span className="scope-memory-title">{m.pinned && <span title="Pinned: always sent"><Icon name="pin" size={12} /></span>}{memoryLabel(m)}</span>
              <span className="scope-memory-meta muted">
                {m.source === 'model' ? 'Saved by the model' : 'Written by you'}
                {sites.length > 0 && ` · ${sites.join(', ')}`}
                {!m.enabled && ' · off'}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="muted scope-memory-note">{seenText(internal)}</p>
    </>
  );
}

const editLink = <button className="link-button" onClick={() => void openOptions('memory')} title="Settings → Memory">Edit in Settings</button>;

// On a project's page: a section.
export function ProjectMemory({ items, internal }: { items: MemoryItem[]; internal: boolean }) {
  return (
    <section className="overview-working scope-memory" aria-label="Memory">
      <h2 className="overview-working-head"><Icon name="memory" size={14} /> Memory<span className="overview-working-count">{items.length || ''}</span><span className="spacer" />{editLink}</h2>
      <MemoryListBody items={items} internal={internal} />
    </section>
  );
}

// On a room's bar: a button with how many, opening the list.
export function RoomMemoryMenu({ name, items, internal }: { name: string; items: MemoryItem[]; internal: boolean }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc, true);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc, true); };
  }, [open]);
  return (
    <span className="room-view" ref={box}>
      <button className={`room-view-button${open ? ' on' : ''}`} onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="dialog" title={`The memory of ${name}`}>
        <Icon name="memory" size={14} /> Memory{items.length > 0 && <span className="muted"> {items.length}</span>}
      </button>
      {open && (
        <div className="room-view-menu scope-memory" role="dialog" aria-label={`Memory of ${name}`}>
          <MemoryListBody items={items} internal={internal} />
          <div className="room-view-foot"><span className="spacer" />{editLink}</div>
        </div>
      )}
    </span>
  );
}
