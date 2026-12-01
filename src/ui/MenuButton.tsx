// A button with a ▾ that opens a menu of choices (e.g. Import ▾: from a file, from JSON). A choice
// may be a checkbox that stays in the menu. With a main action, a split button: the button does it,
// and only its ▾ opens the menu (e.g. Continue ▾ at the step limit).
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type RefObject } from 'react';
import { useStableCallback } from './useStableCallback';

// `current`: whether it is the choice in force, of several (a radio item; the menu opens on it).
export type MenuItem = { label: string; onSelect: () => void; current?: boolean } | { label: string; checked: boolean; onToggle: (checked: boolean) => void; title?: string };

// A menu or panel that a click anywhere outside `ref`, or Escape, closes. `onClose` is told which,
// so that after Escape the focus can go back to what opened it (after a click it stays where it went).
export function useDismiss(ref: RefObject<HTMLElement | null>, open: boolean, onClose: (by: 'click' | 'escape') => void) {
  const close = useStableCallback(onClose);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) close('click');
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close('escape');
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [ref, open, close]);
}

// What takes the focus for a menu item: the item, or the checkbox inside one that is a <label>.
const focusable = (item: HTMLElement) => (item.tabIndex >= 0 ? item : item.querySelector<HTMLElement>('input') ?? item);

// ↑ ↓ (and Home, End) move between a menu's items, as in any menu.
export function menuKeys(e: ReactKeyboardEvent<HTMLElement>) {
  const items = [...e.currentTarget.querySelectorAll<HTMLElement>('[role^="menuitem"]')];
  const at = items.findIndex((i) => i.contains(document.activeElement));
  const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: items.length - 1 }[e.key];
  if (to === undefined || !items.length) return;
  e.preventDefault();
  focusable(items[(to + items.length) % items.length]!).focus();
}

// A menu starts on its first item (MenuButton's when opened from the keyboard, a Popover's always).
export function focusFirst(menu: HTMLElement | null) {
  const first = menu?.querySelector<HTMLElement>('[role^="menuitem"]');
  if (first) focusable(first).focus();
}

// MenuButton's menu, opened from the keyboard, starts on the choice in force, else its first item.
function focusCurrent(menu: HTMLElement | null) {
  const current = menu?.querySelector<HTMLElement>('[role="menuitemradio"][aria-checked="true"]');
  if (current) current.focus();
  else focusFirst(menu);
}

// `label`: the menu's (and, without `main`, its button's). `main`: the split button's own action, its
// ▾ named by `label`. `disabled`: shown off, its title saying why.
export function MenuButton({ label, items, disabled, title, main }: { label: string; items: MenuItem[]; disabled?: boolean; title?: string; main?: { label: string; onClick: () => void } }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const opening = useRef(false); // from the keyboard
  // Closed with Escape, the focus goes back to the ▾ (after a click it stays where it went).
  useDismiss(ref, open, (by) => {
    setOpen(false);
    if (by === 'escape') toggle.current?.focus();
  });
  const onToggle = (e: { detail: number }) => {
    opening.current = e.detail === 0;
    setOpen(!open);
  };
  return (
    <div className="split-button" ref={ref}>
      {main ? (
        <>
          <button disabled={disabled} onClick={main.onClick}>{main.label}</button>
          <button ref={toggle} className="split-arrow" aria-haspopup="menu" aria-expanded={open} aria-label={label} disabled={disabled} title={title ?? label} onClick={onToggle}>▾</button>
        </>
      ) : (
        <button ref={toggle} aria-haspopup="menu" aria-expanded={open} disabled={disabled} title={title} onClick={onToggle}>
          {label} ▾
        </button>
      )}
      {open && (
        <div className="split-menu" role="menu" aria-label={label} onKeyDown={menuKeys} ref={(m) => void (opening.current && focusCurrent(m))}>
          {items.map((item) =>
            'onSelect' in item ? (
              <button key={item.label} role={item.current === undefined ? 'menuitem' : 'menuitemradio'} aria-checked={item.current}
                onClick={() => {
                  setOpen(false);
                  item.onSelect();
                }}>
                {item.label}
              </button>
            ) : (
              <label key={item.label} className="menu-check" role="menuitemcheckbox" aria-checked={item.checked} title={item.title}>
                <input type="checkbox" checked={item.checked} onChange={(e) => item.onToggle(e.target.checked)} /> {item.label}
              </label>
            ),
          )}
        </div>
      )}
    </div>
  );
}
