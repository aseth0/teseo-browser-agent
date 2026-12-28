// Settings → Custom tools → Tools: a box per group over the list, the tools of the one picked under it.
import { useRef, type KeyboardEvent } from 'react';
import { plural } from '../../core/util';
import type { CustomTool } from '../../tools/custom/types';
import { KINDS, kindsOf } from '../../tools/labels';
import { Label } from './Labels';

// What a box tells of its group: its tools, how many are on, the kinds among them, how many the
// filters show (`matching`), need a look, and are ticked for export.
export interface GroupBox {
  group: string; // "" for the tools in none
  total: number;
  on: number;
  kinds: string[]; // of KINDS, in their order
  matching: number;
  needLook: number;
  ticked: number;
}

// The group a tool is in ("" for none).
export const groupOf = (c: CustomTool) => c.group?.trim() ?? '';

// A box per group, in the order of `groups` (groupsOf: no group first).
export function groupBoxes(groups: string[], customs: CustomTool[], o: { shown: CustomTool[]; needsLook: (c: CustomTool) => boolean; ticked: Set<string> }): GroupBox[] {
  return groups.map((group) => {
    const tools = customs.filter((c) => groupOf(c) === group);
    const kinds = new Set(tools.flatMap(kindsOf));
    return {
      group,
      total: tools.length,
      on: tools.filter((c) => c.enabled).length,
      kinds: KINDS.filter((k) => k.id !== 'model' && kinds.has(k.id)).map((k) => k.id),
      matching: o.shown.filter((c) => groupOf(c) === group).length,
      needLook: tools.filter(o.needsLook).length,
      ticked: tools.filter((c) => o.ticked.has(c.id)).length,
    };
  });
}

// The group open: the one picked while it still has tools the filters show, else the first that has
// some (the first of all when none has).
export function openGroup(boxes: GroupBox[], picked: string | undefined): string {
  const there = boxes.find((b) => b.group === picked);
  if (there?.matching) return there.group;
  return (boxes.find((b) => b.matching) ?? boxes[0])?.group ?? '';
}

// From box `at`, the next (`step` 1) or previous (-1) one that can be opened, going round; none when
// no other can.
export function nextOpen(can: boolean[], at: number, step: number): number | undefined {
  for (let n = 1; n < can.length; n++) {
    const i = (((at + step * n) % can.length) + can.length) % can.length;
    if (can[i]) return i;
  }
  return undefined;
}

// The kinds' names on a box, shorter than in a row.
const KIND_CHIP: Record<string, string> = { derived: 'from a tool', http: 'request', script: 'script' };

// The boxes, as tabs over the list of the open one: a click or the arrow keys open another, in place.
// `filtered`: a filter is on, so each box counts its tools shown; one with none is dimmed and cannot
// be opened.
export function GroupBoxes({ boxes, open, onOpen, filtered, selecting, listId }: { boxes: GroupBox[]; open: string; onOpen: (group: string) => void; filtered: boolean; selecting: boolean; listId: string }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const can = boxes.map((b) => !filtered || b.matching > 0);
  // Left/Up and Right/Down to the previous and next box that can be opened (round), Home and End.
  const onKey = (e: KeyboardEvent, at: number) => {
    const openable = boxes.map((_, i) => i).filter((i) => can[i]);
    const step = ({ ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } as Record<string, number>)[e.key];
    const to = e.key === 'Home' ? openable[0]
      : e.key === 'End' ? openable.at(-1)
      : step ? nextOpen(can, at, step)
      : undefined;
    if (to === undefined) return;
    e.preventDefault();
    onOpen(boxes[to]!.group);
    refs.current[to]?.focus();
  };
  return (
    <div className="group-boxes" role="tablist" aria-label="Groups">
      {boxes.map((b, i) => {
        const chosen = b.group === open;
        return (
          <button key={b.group} ref={(el) => void (refs.current[i] = el)} type="button" role="tab" className="group-box"
            aria-selected={chosen} aria-controls={listId} tabIndex={chosen ? 0 : -1} disabled={!can[i]}
            onClick={() => onOpen(b.group)} onKeyDown={(e) => onKey(e, i)}>
            <span className="group-box-name" title={b.group || undefined}>{b.group || 'No group'}</span>
            <span className="group-box-count">
              {filtered ? `${b.matching} of ${plural(b.total, 'tool')}` : plural(b.total, 'tool')} · {b.on} on
            </span>
            <span className="group-box-chips">
              {b.kinds.map((k) => <Label key={k} color={KINDS.find((x) => x.id === k)!.color} text={KIND_CHIP[k] ?? k} />)}
              {b.needLook > 0 && <span className="badge accent" title="Changed by its source, or the tool it runs is missing">{b.needLook} to check</span>}
              {selecting && b.ticked > 0 && <span className="badge" title="Ticked to export">{b.ticked} ticked</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}
