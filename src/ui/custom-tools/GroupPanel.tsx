// Settings → Custom tools → Tools: the open group's own, under its box: its name (renaming it moves its
// tools), what it is for, whether its tools go on demand, and ungrouping it. What it is for and on demand
// are kept in the settings by the group's name (tools/custom/groups).
import { useState } from 'react';
import { plural } from '../../core/util';
import { groupNamed, movedTools, renamedGroup, withGroup, withoutGroup } from '../../tools/custom/groups';
import { customToolStore } from '../../tools/custom/store';
import type { CustomTool } from '../../tools/custom/types';
import { Switch } from '../Collection';
import { InlineConfirm } from '../InlineConfirm';
import { useSettingsContext } from '../settings-context';

// A text committed when the field is left (or with Enter, `single`): `typed` only while it is edited.
function Committed({ label, value, placeholder, single, onCommit }: { label: string; value: string; placeholder?: string; single?: boolean; onCommit: (value: string) => void }) {
  const [typed, setTyped] = useState<string>();
  const commit = () => {
    if (typed !== undefined && typed.trim() !== value) onCommit(typed.trim());
    setTyped(undefined);
  };
  return single
    ? <input className="narrow-input" aria-label={label} value={typed ?? value} onChange={(e) => setTyped(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
    : <textarea rows={2} aria-label={label} placeholder={placeholder} value={typed ?? value} onChange={(e) => setTyped(e.target.value)} onBlur={commit} />;
}

export function GroupPanel({ group, customs, onRenamed }: { group: string; customs: CustomTool[]; onRenamed: (name: string) => void }) {
  const { settings, update } = useSettingsContext();
  const own = groupNamed(settings.customToolGroups, group);
  const count = customs.filter((c) => (c.group?.trim() ?? '') === group).length;
  const set = (change: { about?: string; onDemand?: boolean }) => update((prev) => ({ ...prev, customToolGroups: withGroup(prev.customToolGroups, group, change) }));
  const rename = (to: string) => {
    if (!to) return; // a group has a name: Ungroup takes its tools out
    update((prev) => ({ ...prev, customToolGroups: renamedGroup(prev.customToolGroups, group, to) }));
    void customToolStore.saveMany(movedTools(customs, group, to));
    onRenamed(to);
  };
  const ungroup = () => {
    update((prev) => ({ ...prev, customToolGroups: withoutGroup(prev.customToolGroups, group) }));
    void customToolStore.saveMany(movedTools(customs, group, undefined));
  };
  return (
    <details className="group-panel">
      <summary>Group {group}{own?.onDemand ? ' · on demand' : ''}{own?.about ? ' · says what it is for' : ''}</summary>
      <ul className="switch-rows" aria-label={`Group ${group}`}>
        <li>
          <div><strong>Name</strong><span className="hint">Renaming it moves its {plural(count, 'tool')}; a name another group has joins them.</span></div>
          <Committed key={group} single label={`${group}: name`} value={group} onCommit={rename} />
        </li>
        <li>
          <div><strong>Its tools on demand</strong><span className="hint">The model gets one line for the group (its name, what it is for and its tools' names) and loads it when a task needs it (tools.load), instead of every tool's definition in every request.</span></div>
          <Switch checked={!!own?.onDemand} label={`${group}: its tools on demand`} onChange={(on) => set({ onDemand: on })} />
        </li>
        <li className="mcp-about">
          <div>
            <strong>What it is for</strong>
            <span className="hint">Optional, in your words and language. Tool matching compares it with your message along with its tools; the model reads it only where the group's tools are listed for it to load (on demand, held by Only matching, or by name).</span>
          </div>
          <Committed key={group} label={`${group}: what it is for`} placeholder="e.g. send and read messages of the team chat" value={own?.about ?? ''} onCommit={(about) => set({ about })} />
        </li>
      </ul>
      <div className="row">
        <InlineConfirm question={`Take its ${plural(count, 'tool')} out of the group?`} action="Ungroup" label={`Confirm: ungroup ${group}`} onConfirm={ungroup}>
          {(ask) => <button onClick={ask}>Ungroup</button>}
        </InlineConfirm>
      </div>
    </details>
  );
}
