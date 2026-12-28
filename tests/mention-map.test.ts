import { describe, expect, it } from 'vitest';
import type { ToolInfo } from '../src/core/protocol';
import { FOLD_AT, leavesOf, mentionMap, ROW, sharedStart, treeLayout, type MapSources } from '../src/entrypoints/sidepanel/mention-map';
import { toolGroupLabel } from '../src/ui/Tools';

const tool = (name: string, source: ToolInfo['source'] = 'browser', group?: string): ToolInfo =>
  ({ name, description: `Does ${name}`, inputSchema: { type: 'object' }, source, effect: 'read', ...(group && { group }) }) as ToolInfo;
const mcp = (server: string, name: string) => tool(`mcp.${server}.${name}`, 'mcp', `mcp:${server}`);

const allOn = { templates: true, skills: true, tools: true, agents: true, history: true };
const sources = (over: Partial<MapSources> = {}): MapSources => ({
  templates: [], skills: [], tools: [], disabledTools: [], agents: [], conversations: [], on: allOn, toolLabel: toolGroupLabel, ...over,
});

describe('sharedStart', () => {
  it('cuts the names’ common start after its last dot; one name is whole', () => {
    expect(sharedStart(['browser.find', 'browser.read'])).toBe('browser.');
    expect(sharedStart(['mcp.notes.echo', 'mcp.notes.add_note'])).toBe('mcp.notes.');
    expect(sharedStart(['web.search', 'webx.read'])).toBe('');
    expect(sharedStart(['speech.say'])).toBe('speech.say');
  });
});

describe('mentionMap', () => {
  it('lists only the kinds with something, in order, MCP servers apart from the tools', () => {
    const kinds = mentionMap(sources({
      skills: [{ name: 'summarize-page', description: 'Sums it up' }],
      tools: [tool('browser.find'), tool('browser.read'), tool('web.search', 'web'), mcp('notes', 'echo'), mcp('notes', 'add_note')],
      disabledTools: ['browser.read'],
    }));
    expect(kinds.map((k) => [k.id, k.trigger, k.count])).toEqual([['skills', '/', 1], ['tools', '$', 3], ['mcp', '$', 2]]);
    const tools = kinds[1]!;
    expect(tools.groups.map((g) => [g.name, g.insert])).toEqual([['Browser', '$browser.'], [toolGroupLabel('web'), '$web.search']]);
    expect(tools.groups[0]!.items.find((i) => i.token === '$browser.read')?.off).toBe(true);
    expect(tools.insert).toBe('$'); // several groups: the kind writes its trigger
    expect(kinds[2]!.groups[0]).toMatchObject({ name: 'notes', insert: '$mcp.notes.' });
    expect(kinds[0]!.insert).toBe('/'); // one group: its own
  });

  it('leaves out a kind switched off in the mentions', () => {
    const kinds = mentionMap(sources({ skills: [{ name: 'a', description: '' }], conversations: [{ slug: 'trip', title: 'Trip' }], on: { ...allOn, skills: false } }));
    expect(kinds.map((k) => k.id)).toEqual(['history']);
    expect(kinds[0]!.groups[0]!.items[0]!.token).toBe('#trip');
  });
});

describe('leaves and layout', () => {
  const many = mentionMap(sources({
    tools: ['a', 'b', 'c', 'd', 'e', 'f'].flatMap((g, i) => Array.from({ length: i + 1 }, (_, j) => tool(`${g}.t${j}`, 'browser', g))),
    skills: [{ name: 's', description: '' }],
  }));
  const tools = many.find((k) => k.id === 'tools')!;

  it('draws only tools and MCP with leaves, the biggest first, folded past FOLD_AT', () => {
    expect(leavesOf(many.find((k) => k.id === 'skills')!, false)).toEqual([]);
    const folded = leavesOf(tools, false);
    expect(folded).toHaveLength(FOLD_AT);
    expect(folded.slice(0, 3).map((l) => 'group' in l && l.group.id)).toEqual(['f', 'e', 'd']);
    expect(folded[3]).toEqual({ more: 3, items: 3 + 2 + 1 });
    expect(leavesOf(tools, true)).toHaveLength(7);
    expect(leavesOf(tools, true)[6]).toEqual({ less: true });
  });

  it('gives each kind as many rows as leaves, centres it on them and the agent on the whole', () => {
    const folded = treeLayout(many, new Set());
    expect(folded.height).toBe((1 + FOLD_AT) * ROW);
    const [skills, toolsBox] = folded.kinds;
    expect(skills!.box.y + skills!.box.h / 2).toBe(ROW / 2);
    expect(toolsBox!.box.y + toolsBox!.box.h / 2).toBe(ROW + (FOLD_AT * ROW) / 2);
    expect(folded.root.y + folded.root.h / 2).toBe(folded.height / 2);
    expect(treeLayout(many, new Set(['tools'])).height).toBe(8 * ROW);
  });
});
