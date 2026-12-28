// What an empty chat shows behind it (sidepanel/MentionsHelp): what can be mentioned to the chat's agent, by
// kind (site templates ::, skills /, tools $ by group, the agents it may ask @, saved conversations #, each MCP
// server's tools apart), and that as a tree from left to right: the agent, its kinds, their groups. Pure: the
// list and the diagram both draw from it.
import type { ToolInfo } from '../../core/protocol';
import { mcpServerOf } from '../../core/mcp-keys';
import { toolGroup } from '../../core/tool-groups';

export interface MapItem {
  token: string; // as written in the box
  title: string;
  off?: boolean; // a tool switched off: offered for that message only
}

export interface MapGroup {
  id: string;
  name: string;
  items: MapItem[];
  insert: string; // what a click on it writes in the box: what its mentions start with
}

export type MapKindId = 'templates' | 'skills' | 'tools' | 'agents' | 'history' | 'mcp';

export interface MapKind {
  id: MapKindId;
  title: string;
  how: string; // what a mention of the kind does
  trigger: string;
  groups: MapGroup[];
  count: number; // its mentions, all groups
  insert: string; // what a click on the kind writes in the box
}

export interface MapSources {
  templates: { name: string; description?: string; views: { name: string }[] }[];
  skills: { name: string; description: string }[];
  tools: ToolInfo[]; // those the chat's agent is offered
  disabledTools: string[];
  agents: { slug: string; title: string }[]; // those it may ask, by their slug
  conversations: { slug: string; title: string }[]; // the latest saved
  on: Record<'templates' | 'skills' | 'tools' | 'agents' | 'history', boolean>;
  toolLabel: (group: string) => string; // a group's name (ui/Tools toolGroupLabel)
}

// The longest start every name shares, cut after its last dot ("browser.find", "browser.read" → "browser.");
// one name, the whole of it.
export function sharedStart(names: string[]): string {
  if (names.length === 1) return names[0]!;
  let start = names[0] ?? '';
  for (const n of names) while (!n.startsWith(start)) start = start.slice(0, -1);
  return start.slice(0, start.lastIndexOf('.') + 1);
}

const toolGroups = (tools: ToolInfo[], disabled: string[], label: (group: string) => string): MapGroup[] =>
  Object.entries(Object.groupBy(tools, toolGroup)).map(([group, list]) => ({
    id: group,
    name: mcpServerOf(group) ?? label(group),
    items: list!.map((t) => ({ token: `$${t.name}`, title: t.description, off: disabled.includes(t.name) })),
    insert: `$${sharedStart(list!.map((t) => t.name))}`,
  }));

const one = (id: string, name: string, trigger: string, items: MapItem[]): MapGroup[] => (items.length ? [{ id, name, items, insert: trigger }] : []);

// The kinds with something to mention, in the order the list has always had.
export function mentionMap(s: MapSources): MapKind[] {
  const kinds: Omit<MapKind, 'count' | 'insert'>[] = [
    {
      id: 'templates', title: 'Site templates', how: '::site/view reads it from a tab of that site', trigger: '::',
      groups: s.on.templates ? one('templates', 'Site templates', '::', s.templates.map((t) => ({ token: `::${t.name}/`, title: `${t.description || t.name}\nViews: ${t.views.map((v) => v.name).join(', ')}` }))) : [],
    },
    { id: 'skills', title: 'Skills', how: '/skill loads it for that message', trigger: '/', groups: s.on.skills ? one('skills', 'Skills', '/', s.skills.map((k) => ({ token: `/${k.name}`, title: k.description }))) : [] },
    { id: 'tools', title: 'Tools', how: '$tool asks the model to use it (offered even if off)', trigger: '$', groups: s.on.tools ? toolGroups(s.tools.filter((t) => t.source !== 'mcp'), s.disabledTools, s.toolLabel) : [] },
    {
      id: 'agents', title: 'Agents', how: '@agent asks the model to ask that agent (agent.ask)', trigger: '@',
      groups: s.on.agents ? one('agents', 'Agents it may ask', '@', s.agents.map((a) => ({ token: `@${a.slug}`, title: a.title }))) : [],
    },
    {
      id: 'history', title: 'Saved conversations', how: '#title attaches that conversation to your message', trigger: '#',
      groups: s.on.history ? one('history', 'Latest', '#', s.conversations.map((c) => ({ token: `#${c.slug}`, title: c.title }))) : [],
    },
    { id: 'mcp', title: 'MCP', how: "$tool asks the model to use one of the server's tools", trigger: '$', groups: s.on.tools ? toolGroups(s.tools.filter((t) => t.source === 'mcp'), s.disabledTools, s.toolLabel) : [] },
  ];
  return kinds
    .filter((k) => k.groups.length)
    .map((k) => ({ ...k, count: k.groups.reduce((n, g) => n + g.items.length, 0), insert: k.groups.length === 1 ? k.groups[0]!.insert : k.trigger }));
}

// The kinds whose groups the diagram draws as leaves: those that have groups of their own.
const BRANCHED: MapKindId[] = ['tools', 'mcp'];

export const FOLD_AT = 4; // a kind shows this many leaves at most, the last "+N more", until unfolded

export type Leaf = { group: MapGroup } | { more: number; items: number } | { less: true };

// A kind's leaves: its groups, the biggest first; past FOLD_AT, the first ones and a "+N more" for the rest,
// or unfolded, all of them and "Show less".
export function leavesOf(kind: MapKind, unfolded: boolean): Leaf[] {
  if (!BRANCHED.includes(kind.id)) return [];
  const groups = [...kind.groups].sort((a, b) => b.items.length - a.items.length);
  if (groups.length <= FOLD_AT) return groups.map((group) => ({ group }));
  if (unfolded) return [...groups.map((group) => ({ group })), { less: true as const }];
  const rest = groups.slice(FOLD_AT - 1);
  return [...groups.slice(0, FOLD_AT - 1).map((group) => ({ group })), { more: rest.length, items: rest.reduce((n, g) => n + g.items.length, 0) }];
}

// Where each node goes: x and width in percent of the diagram's width (it follows the chat's), y and height in
// pixels (it grows downward). A kind is centred on its leaves; the agent on the whole.
export interface Box { x: number; y: number; w: number; h: number }
export interface TreeLayout {
  height: number;
  root: Box;
  kinds: { kind: MapKind; box: Box; leaves: { leaf: Leaf; box: Box }[] }[];
}

export const ROW = 24; // px a row takes
const NODE = 20; // px a kind's or a leaf's height
const ROOT = 46;
const COLS = { root: { x: 0, w: 23 }, kind: { x: 28, w: 35 }, leaf: { x: 67, w: 33 } };

export function treeLayout(kinds: MapKind[], unfolded: ReadonlySet<MapKindId>): TreeLayout {
  let y = 0;
  const placed = kinds.map((kind) => {
    const leaves = leavesOf(kind, unfolded.has(kind.id));
    const rows = Math.max(1, leaves.length);
    const top = y;
    y += rows * ROW;
    return {
      kind,
      box: { ...COLS.kind, y: top + (rows * ROW - NODE) / 2, h: NODE },
      leaves: leaves.map((leaf, i) => ({ leaf, box: { ...COLS.leaf, y: top + i * ROW + (ROW - NODE) / 2, h: NODE } })),
    };
  });
  const height = Math.max(y, ROOT);
  return { height, root: { ...COLS.root, y: (height - ROOT) / 2, h: ROOT }, kinds: placed };
}
