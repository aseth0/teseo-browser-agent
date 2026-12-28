// The empty chat's diagram of what can be mentioned (sidepanel/mention-map): the agent on the left, a branch per
// kind, the tools' and the MCP servers' groups as leaves. Each node is a button: a click writes in the message box
// what its mentions start with ("$browser.", "/"), and the box's own list of suggestions opens on them; "+N more"
// unfolds a kind's other groups. The lines are drawn under the buttons and hidden from screen readers.
import { useState } from 'react';
import { treeLayout, type Box, type Leaf, type MapKind, type MapKindId } from './mention-map';
import { plural } from '../../core/util';

interface Props {
  kinds: MapKind[];
  agent: string; // its label (icon and name)
  model?: string;
  onWrite: (text: string) => void;
}

const place = (b: Box) => ({ left: `${b.x}%`, width: `${b.w}%`, top: b.y, height: b.h });
const mid = (b: Box) => b.y + b.h / 2;
// A curve from the right edge of one box to the left edge of another, in the SVG's units (x %, y px).
const curve = (from: Box, to: Box) => {
  const x1 = from.x + from.w, x2 = to.x, y1 = mid(from), y2 = mid(to), dx = (x2 - x1) / 2;
  return `M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`;
};
// The kinds the tree names otherwise than the list.
const TREE_NAMES: Partial<Record<MapKindId, string>> = { agents: 'Agents it may ask', mcp: 'MCP servers' };
const mentions = (n: number) => plural(n, 'mention');

export function MentionTree({ kinds, agent, model, onWrite }: Props) {
  const [unfolded, setUnfolded] = useState<ReadonlySet<MapKindId>>(new Set());
  const fold = (id: MapKindId, open: boolean) => setUnfolded((u) => {
    const next = new Set(u);
    if (open) next.add(id);
    else next.delete(id);
    return next;
  });
  const layout = treeLayout(kinds, unfolded);
  const leafButton = (kind: MapKind, leaf: Leaf, box: Box) => {
    if ('group' in leaf) {
      const g = leaf.group;
      return (
        <button key={g.id} className="mention-tree-node leaf" style={place(box)} title={`${g.name}: ${mentions(g.items.length)}\nWrites ${g.insert} in the message box`}
          aria-label={`${g.name}, ${mentions(g.items.length)}: write ${g.insert}`} onClick={() => onWrite(g.insert)}>
          <span className="mention-tree-name">{g.name}</span><span className="mention-tree-count">{g.items.length}</span>
        </button>
      );
    }
    if ('more' in leaf) {
      return (
        <button key="more" className="mention-tree-node leaf more" style={place(box)} aria-expanded={false} aria-label={`${leaf.more} more groups of ${kind.title}, ${mentions(leaf.items)}`} onClick={() => fold(kind.id, true)}>
          <span className="mention-tree-name">+{leaf.more} more</span><span className="mention-tree-count">{leaf.items}</span>
        </button>
      );
    }
    return (
      <button key="less" className="mention-tree-node leaf more" style={place(box)} aria-expanded={true} aria-label={`Fewer groups of ${kind.title}`} onClick={() => fold(kind.id, false)}>
        <span className="mention-tree-name">Show less</span>
      </button>
    );
  };
  return (
    <div className="mention-tree" role="group" aria-label={`What ${agent} can be told to use`} style={{ height: layout.height }}>
      <svg className="mention-tree-lines" viewBox={`0 0 100 ${layout.height}`} preserveAspectRatio="none" aria-hidden="true">
        {layout.kinds.map(({ kind, box, leaves }) => (
          <g key={kind.id} className={`mention-kind-${kind.id}`}>
            <path className="kind" d={curve(layout.root, box)} />
            {leaves.map(({ box: leaf }, i) => <path key={i} d={curve(box, leaf)} />)}
          </g>
        ))}
      </svg>
      <div className="mention-tree-node root" style={place(layout.root)} title={model ? `${agent}\n${model}` : agent}>
        <strong>{agent}</strong>
        {model && <span className="mention-tree-model">{model}</span>}
      </div>
      {layout.kinds.map(({ kind, box, leaves }) => (
        <div key={kind.id} className={`mention-kind-${kind.id}`}>
          <button className="mention-tree-node kind" style={place(box)} title={`${kind.title}: ${kind.how}\nWrites ${kind.insert} in the message box`}
            aria-label={`${kind.title}, ${mentions(kind.count)}: write ${kind.insert}`} onClick={() => onWrite(kind.insert)}>
            <span className="mention-tree-trigger">{kind.trigger}</span>
            <span className="mention-tree-name">{TREE_NAMES[kind.id] ?? kind.title}</span>
            <span className="mention-tree-count">{kind.count}</span>
          </button>
          {leaves.map(({ leaf, box: leafBox }) => leafButton(kind, leaf, leafBox))}
        </div>
      ))}
    </div>
  );
}
