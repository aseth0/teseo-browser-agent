// Settings → Tools → On demand "Every tool but the core ones, by name" ('names') and "…, called through
// tools.call" ('proxy'): the core tools (those the system prompt, the context blocks and the replies name)
// go in full; every other tool the agent is offered is listed by name only, under its group, in tools.load's
// description, which loads one or several by name (`tools`), the best for a few words (`query`), or whole
// groups (`groups`).
// - 'names': a loaded tool is offered from the next step on, for the rest of the conversation: its definition
//   goes after tools.load, the tools loaded in the order they were (before the page's own), so that what goes
//   before them stays the same from request to request (the server's prompt cache breaks once per load).
// - 'proxy': tools.load's reply gives each tool's definition and tools.call runs it by its name: the tools
//   offered never change, so the cache never breaks for it.
// Either way a call to a tool listed and not loaded runs all the same (a reply may name one), and loads it.
// What a conversation loaded is kept with tools.load's result (Part `loaded`), so its next turns offer it.
import type { HeldTools, LoopOptions } from '../core/agent-loop';
import { stripMarks, text } from '../core/model-texts';
import { mcpServerOf } from '../core/mcp-keys';
import { customGroupOf, toolGroup, toolGroupLabel } from '../core/tool-groups';
import { toolNamed, toWireName, ToolRegistry } from '../core/tool-registry';
import type { Message, Tool, ToolMatch } from '../core/types';
import type { OnDemandMode, Settings } from '../storage/settings-types';
import { onDemandMode } from '../storage/settings-select';
import { fields } from './define';
import { beforePage, CREATE_GROUP, groupLine, LOAD_TOOL, loadedGroups, skillsLine, trimmedTool, withSkillsNote, type OnDemandGroup } from './load';
import { queryTools, QUERY_MAX } from './load-query';

export const CALL_TOOL = 'tools.call';
export const byName = (mode: OnDemandMode) => mode === 'names' || mode === 'proxy';

// The tools that always go in full: those the system prompt, the context blocks or the replies name (and the
// built-in skills use), with the page's own (WebMCP), the agents' (agent.ask, agent.start, agent.wait, agent.send) and the session's.
export const CORE_TOOLS = [
  'browser.navigate', 'browser.click', 'browser.type', 'browser.select', 'browser.press_key', 'browser.scroll', 'browser.find', 'browser.find_in_dom',
  'browser.read_page', 'browser.get_page_text', 'browser.get_structured_data', 'browser.screenshot',
  'devtools.click', 'devtools.type', 'devtools.press_key', 'devtools.scroll', 'devtools.screenshot',
  'user.ask', 'user.plan', 'user.notify', 'chat.compact',
  'memory.search', 'memory.save', 'memory.read', 'memory.list',
  'web.search', 'skills.load', 'skills.read_reference', 'templates.run', 'history.search', 'history.read',
  'agent.ask', 'agent.start', 'agent.wait', 'agent.send', 'room.assign', 'room.board', 'room.comment', 'room.decline', 'room.blocked', 'tools.read_more', 'speech.say', 'tools.load', 'tools.call', // not LOAD_TOOL: tools/load imports this module
];
const CORE = new Set(CORE_TOOLS);
export const isCore = (t: Pick<Tool, 'name' | 'source'>) => CORE.has(t.name) || t.source === 'webmcp' || t.name.startsWith('session.');

type Listed = Pick<Tool, 'name' | 'source' | 'group'>;

// The groups listed by name: every tool of `tools` not core, not already in a group on demand (`claimed`: the
// tools that create things, the servers on demand) nor of a server "Always offered" (`always`, by group), by
// its group.
export function namedGroups(tools: Listed[], claimed: ReadonlySet<string>, always: ReadonlySet<string>): OnDemandGroup[] {
  const by = new Map<string, string[]>();
  for (const t of tools) {
    const id = toolGroup(t);
    if (isCore(t) || claimed.has(t.name) || always.has(id)) continue;
    by.set(id, [...(by.get(id) ?? []), t.name]);
  }
  return [...by].map(([id, names]) => ({ id, tools: names, what: () => toolGroupLabel(id), derived: true }));
}

// The groups on demand for a turn: those of the agent (tools/load onDemandGroups) and those your message did
// not match (Only matching, tools/match heldGroups). By name, the groups Only matching offered go in full, and
// those it held are listed with the others of their group.
export function turnGroups(groups: OnDemandGroup[], held: OnDemandGroup[], match: ToolMatch | undefined, settings: Settings): OnDemandGroup[] {
  if (!byName(onDemandMode(settings))) return [...groups, ...held];
  const offered = new Set((match?.groups ?? []).filter((g) => (g.mode ?? match!.mode) === 'matching' && g.outcome !== 'held' && g.outcome !== 'unmatched').map((g) => g.id));
  const out = groups.filter((g) => !(g.derived && offered.has(g.id)));
  for (const h of held) {
    const at = out.findIndex((g) => g.id === h.id);
    if (at < 0) out.push({ ...h, derived: true });
    else out[at] = { ...out[at]!, tools: [...new Set([...out[at]!.tools, ...h.tools])] };
  }
  return out;
}

// The tools a conversation loaded by name (and those that ran listed by name), in the order it did.
export function loadedNames(history: Message[]): string[] {
  const out: string[] = [];
  for (const m of history) for (const p of m.parts) if (p.type === 'tool_result' && !p.isError) for (const n of p.loaded ?? []) if (!out.includes(n)) out.push(n);
  return out;
}

// A group's name in the list: a server's, with what it is for (Settings → MCP servers); else as Settings → Tools names it.
function namesLabel(id: string, settings: Settings): string {
  const server = mcpServerOf(id);
  if (!server) {
    // A custom tools' group, with what it is for (Settings → Custom tools).
    const own = customGroupOf(id);
    const said = own === undefined ? undefined : settings.customToolGroups?.find((g) => g.name === own)?.about?.trim();
    return said ? text('tools.load_names_group_about', { label: toolGroupLabel(id), about: said }) : toolGroupLabel(id);
  }
  const about = settings.mcpServers?.find((s) => s.name === server)?.about?.trim();
  return about ? text('tools.load_names_mcp_about', { server, about }) : text('tools.load_names_mcp', { server });
}

interface Plan {
  groups: OnDemandGroup[]; // with the tools offered only, each listed once
  listed: string[]; // every tool listed, by dotted name
  out: string[]; // left out of their place: those listed, but the tools your message mentions
  loaded: string[]; // of those, the loaded ones, in the order they were
  trimmed: Map<string, string>; // a tool offered trimmed, by the group whose loading untrims it
}

function plan<T extends Listed>(tools: T[], history: Message[], mentioned: string[], groups: OnDemandGroup[]): Plan | undefined {
  const offered = new Set(tools.map((t) => t.name));
  const seen = new Set<string>();
  const kept = groups.flatMap((g) => {
    const names = g.tools.filter((n) => offered.has(n) && !seen.has(n));
    for (const n of names) seen.add(n);
    return names.length ? [{ ...g, tools: names }] : [];
  });
  if (!kept.length) return undefined;
  const listed = kept.flatMap((g) => g.tools);
  const byGroup = loadedGroups(history);
  const loaded = [...loadedNames(history), ...kept.filter((g) => byGroup.has(g.id)).flatMap((g) => g.tools)].filter((n, i, all) => listed.includes(n) && all.indexOf(n) === i && !mentioned.includes(n));
  const trimmed = new Map(kept.filter((g) => !byGroup.has(g.id)).flatMap((g) => (g.trimmed ?? []).filter((n) => offered.has(n)).map((n) => [n, g.id] as const)));
  return { groups: kept, listed, out: listed.filter((n) => !mentioned.includes(n)), loaded, trimmed };
}

// tools.load's description: a line per group, the tools that create things by their own lines.
function description(mode: OnDemandMode, groups: OnDemandGroup[], settings: Settings): string {
  const lines = groups.map((g) =>
    g.id.startsWith(`${CREATE_GROUP}-`)
      ? groupLine(g.id, g.what(), g.skills)
      : text('tools.load_names_group', { id: g.id, label: namesLabel(g.id, settings), tools: g.tools.map(toWireName).join(', ') }),
  );
  // Not marked: tool definitions are listed in the panel and are not colored anywhere.
  return stripMarks(text(mode === 'proxy' ? 'tools.load_proxy_description' : 'tools.load_names_description', { groups: withSkillsNote(lines, groups) }));
}

// A tool's definition, as tools.load's reply gives it through tools.call.
function definition(tool: Tool): string {
  const spec = new ToolRegistry().with([tool]).specs()[0]!;
  return text('tools.load_definition', { name: spec.name, description: stripMarks(spec.description), schema: JSON.stringify(spec.inputSchema) });
}

const strings = (v: unknown) => (Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string') : typeof v === 'string' ? [v] : []);

interface LoadDeps {
  mode: OnDemandMode;
  groups: OnDemandGroup[];
  tools: () => Tool[]; // every tool listed, as they are
  settings: Settings;
  onLoad: (names: string[]) => void;
}

function loadTool({ mode, groups, tools, settings, onLoad }: LoadDeps): Tool {
  const ids = groups.map((g) => g.id);
  const listed = groups.flatMap((g) => g.tools);
  return {
    name: LOAD_TOOL,
    description: description(mode, groups, settings),
    inputSchema: {
      type: 'object',
      properties: {
        tools: { type: 'array', items: { type: 'string' }, description: stripMarks(text('tools.load_param_tools')) },
        query: { type: 'string', description: stripMarks(text('tools.load_param_query', { count: String(QUERY_MAX) })) },
        groups: { type: 'array', items: { type: 'string', enum: ids }, description: stripMarks(text('tools.load_param_groups')) },
      },
    },
    source: 'agent',
    effect: 'read',
    run: async (args, ctx) => {
      const asked = fields(args);
      const named = toolNamed(listed);
      const written = strings(asked.tools);
      const unknown = written.filter((w) => !named(w));
      const byGroups = strings(asked.groups).flatMap((id) => groups.find((g) => g.id === id)?.tools ?? []);
      const query = typeof asked.query === 'string' ? asked.query.trim() : '';
      if (!written.length && !byGroups.length && !query) throw new Error(`Give tools (their names), a query or groups: choose from the list in ${toWireName(LOAD_TOOL)}'s description.`);
      const all = tools();
      const found = query ? await queryTools(query, all, ctx.settings ?? settings, ctx.conversationId) : [];
      const names = [...new Set([...written.flatMap((w) => named(w) ?? []), ...byGroups, ...found])];
      const notLoaded = unknown.length ? `\nNot loaded, not tools you can load: ${unknown.join(', ')}.` : '';
      if (!names.length) {
        if (query) return { type: 'text', text: text('result.tools_query_none', { query }) + notLoaded };
        throw new Error(`No such tool to load: ${unknown.join(', ')}. Choose from the list in ${toWireName(LOAD_TOOL)}'s description.`);
      }
      onLoad(names);
      // The skills that come with a group of the tools that create things, once one of its tools is loaded.
      const skills = [...new Set(groups.filter((g) => g.skills?.length && g.tools.some((n) => names.includes(n))).flatMap((g) => g.skills!))];
      const wire = names.map(toWireName).join(', ');
      const onlyQuery = query && !written.length && !byGroups.length;
      const reply =
        mode === 'proxy'
          ? text(onlyQuery ? 'result.tools_query_proxy' : 'result.tools_loaded_proxy', { query, definitions: names.flatMap((n) => all.find((t) => t.name === n) ?? []).map(definition).join('\n\n') })
          : text(onlyQuery ? 'result.tools_query' : 'result.tools_loaded_names', { query, tools: wire });
      return { type: 'text', text: reply + skillsLine(skills) + notLoaded, loaded: names };
    },
  };
}

// A call as the chat shows it: through tools.call, the tool it names with its arguments.
export function shownCall(name: string, args: unknown): { name: string; args: unknown } {
  if (name !== toWireName(CALL_TOOL) || !args || typeof args !== 'object' || typeof (args as { name?: unknown }).name !== 'string') return { name, args };
  const { name: called, arguments: given } = args as { name: string; arguments?: unknown };
  let shown = given ?? {};
  if (typeof given === 'string') {
    try {
      shown = JSON.parse(given);
    } catch {
      shown = given;
    }
  }
  return { name: toWireName(called), args: shown };
}

function callTool(): Tool {
  return {
    name: CALL_TOOL,
    description: stripMarks(text('tools.call_description')),
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: stripMarks(text('tools.call_param_name')) },
        arguments: { type: 'object', description: stripMarks(text('tools.call_param_arguments')) },
      },
      required: ['name'],
    },
    source: 'agent',
    effect: 'write',
    // The loop runs the tool it names (core/tool-exec): this runs only when it names itself.
    run: async () => {
      throw new Error(`Give the name of a tool ${toWireName(LOAD_TOOL)} listed.`);
    },
  };
}

// The tools a request is offered, by name (for the previews, as withNamed offers them to the run).
export function offeredNamed<T extends Pick<Tool, 'name' | 'source' | 'group' | 'inputSchema'>>(tools: T[], history: Message[], groups: OnDemandGroup[], settings: Settings): (T | Tool)[] {
  const mode = onDemandMode(settings);
  const p = plan(tools, history, [], groups);
  if (!p) return tools;
  const byName = new Map(tools.map((t) => [t.name, t]));
  const kept = tools.filter((t) => !p.out.includes(t.name)).map((t) => (p.trimmed.has(t.name) ? trimmedTool(t, p.trimmed.get(t.name)!) : t));
  const load = loadTool({ mode, groups: p.groups, tools: () => [], settings, onLoad: () => undefined });
  const after = mode === 'proxy' ? [load, callTool()] : [load, ...p.loaded.map((n) => byName.get(n)!)];
  return [...kept.filter((t) => t.source !== 'webmcp'), ...after, ...kept.filter((t) => t.source === 'webmcp')];
}

export function withNamed(opts: LoopOptions, history: Message[], mentioned: string[], groups: OnDemandGroup[]): LoopOptions {
  const { settings } = opts.tools.context;
  const mode = onDemandMode(settings);
  const all = opts.tools.registry.list();
  const p = plan(all, history, mentioned, groups);
  if (!p) return opts;
  const byName = new Map(all.map((t) => [t.name, t]));
  const tool = (n: string) => byName.get(n)!;
  let loaded = [...p.loaded]; // offered (by name: in full; through tools.call: by it)
  let asked: string[] = []; // loaded in this run, offered from the next step
  const onLoad = (names: string[]) => (asked = [...asked, ...names.filter((n) => !loaded.includes(n) && !asked.includes(n))]);
  const load = loadTool({ mode, groups: p.groups, tools: () => p.listed.map(tool), settings, onLoad });
  const trimmed = [...p.trimmed].map(([n, id]) => trimmedTool(tool(n), id));
  const own = (n: string) => !loaded.includes(n) || mode === 'proxy';
  const held: HeldTools = { tools: new ToolRegistry().with(p.out.filter(own).map(tool)), used: (n) => onLoad([n]), ...(mode === 'proxy' && { call: toWireName(CALL_TOOL) }) };
  const after = () => (mode === 'proxy' ? [load, callTool()] : [load, ...loaded.map(tool)]);
  const { refresh } = opts.tools;
  return {
    ...opts,
    tools: {
      ...opts.tools,
      held,
      // A trimmed tool keeps its place (ToolRegistry.with replaces it there).
      registry: beforePage(opts.tools.registry.without(p.out).with(trimmed), after()),
      refresh: async (tools) => {
        const page = refresh ? await refresh(tools) : undefined;
        if (!asked.length) return page;
        // Untrimmed once a group that comes with it is loaded (templates.run's drafts, with the templates').
        const untrimmed = [...p.trimmed].filter(([, id]) => p.groups.find((g) => g.id === id)?.tools.some((n) => asked.includes(n))).map(([n]) => n);
        for (const n of untrimmed) p.trimmed.delete(n);
        loaded = [...loaded, ...asked];
        asked = [];
        held.tools = new ToolRegistry().with(p.out.filter(own).map(tool));
        // Through tools.call the tools offered stay as they were.
        if (mode === 'proxy' && !untrimmed.length) return page;
        const base = (page ?? tools).without([LOAD_TOOL, CALL_TOOL, ...loaded]).with(untrimmed.map(tool));
        return beforePage(base, after());
      },
    },
  };
}
