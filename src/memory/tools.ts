// The tools on memory (memory/store): search, list and read the items of the agent running, and save or
// delete one, which the user reviews every time (a card with the whole item; for a change, what
// changes). Reading touches no site (`siteless`): an agent held to its sites reads its own items from any
// page, a full-tab chat too; saving and deleting are confirmed every time, so they need no site either.
import { countArg, fields, optBoolean } from '../tools/define';
import { agentNameById, agentStore, type AgentProfile } from '../agents/profiles';
import { text } from '../core/model-texts';
import type { ActionDescription, Tool, ToolContext } from '../core/types';
import { listArg, reviewedDeleteTool, reviewedSaveTool, withChanges } from '../tools/reviewed-save';
import { agentIdsByNames, memoryProblems, searchMemoryAbove } from './items';
import { BROWSER_AGENT } from '../agents/registry';
import { MEMORY_DELETE, MEMORY_LIST, MEMORY_READ, MEMORY_SAVE, MEMORY_SEARCH } from '../core/memory-names';
import { listProjects, projectNamed, projectOf, PROJECT_ARG, type Project } from '../projects/store';
import { domainOf, latestFirst, loadMemory, MAX_TITLE, memoryFor, memoryLabel, projectFirst, memorySites, memoryStore, newMemoryItem, onDomain, sitesFrom, type MemoryItem } from './store';

const MAX_RESULTS = 10;
const LIST_PAGE = 20; // items memory.list lists unless told
const MAX_LIST = 50;

const agentName = (agents: AgentProfile[], id: string) => agentNameById(agents, id) ?? id;
const domainsText = (m: MemoryItem) => (m.domains.length ? memorySites(m).join(', ') : text('memory.any_site'));
const agentsText = (m: MemoryItem, agents: AgentProfile[]) => (m.agents.length ? m.agents.map((id) => agentName(agents, id)).join(', ') : text('memory.any_agent'));

// Those of the project a `project` argument names; none given: every one.
const ofProject = (items: MemoryItem[], projects: Project[], name: unknown) => {
  if (typeof name !== 'string' || !name.trim()) return items;
  const { id } = projectNamed(projects, name);
  return items.filter((m) => m.projectId === id);
};

const idOf = (args: unknown) => String(fields(args).id ?? '').trim();
const mine = async (ctx: ToolContext) => memoryFor(await loadMemory(), ctx.agentId, ctx.project);
// An item's title as the model is shown it: with its project, while that one exists.
const titled = (m: MemoryItem, projects: Project[]) => {
  const project = projectOf(m, projects);
  return project ? text('memory.of_project', { memory_title: memoryLabel(m), project: project.name }) : memoryLabel(m);
};

interface Draft {
  item: MemoryItem;
  existing?: MemoryItem;
  agents: AgentProfile[];
  problems: string[];
  project?: Project; // the one it is saved in, or was
}

// The item a memory.save call would store: new, or a change of the one with that id (what it does
// not say stays as it was), and what keeps it from being saved.
async function draftItem(raw: unknown, ctx: ToolContext): Promise<Draft> {
  const args = fields(raw);
  const pinned = optBoolean(args.pinned);
  const [all, agents] = await Promise.all([loadMemory(), agentStore.load()]);
  const problems: string[] = [];
  const id = idOf(raw);
  // Only one of its own: another agent's internal item is not the agent's to change.
  const existing = id ? memoryFor(all, ctx.agentId, ctx.project).find((m) => m.id === id) : undefined;
  if (id && !existing) problems.push(`No memory item has the id "${id}".`);
  // Not given: an update keeps its own; empty: none, so its text's first line stands in (memoryLabel).
  const title = args.title === undefined ? existing?.title : String(args.title).trim() || undefined;
  if (!id && !title) problems.push('A new item needs a title.');
  const body = args.text === undefined ? (existing?.text ?? '') : String(args.text).trim();
  const { domains, paths } = args.domains === undefined ? { domains: existing?.domains ?? [], paths: existing?.paths } : sitesFrom(listArg(args.domains));
  let agentIds = existing?.agents ?? [];
  if (args.agents !== undefined) {
    const named = agentIdsByNames(agents, listArg(args.agents));
    agentIds = named.ids;
    problems.push(...named.missing.map((name) => `No agent is named "${name}".`));
  } else if (!existing && (ctx.agentId && ctx.agentId !== BROWSER_AGENT ? agents.find((a) => a.id === ctx.agentId)?.memory : ctx.settings.browserAgent?.memory) === 'internal') {
    agentIds = [ctx.agentId ?? BROWSER_AGENT]; // an agent with internal memory keeps what it saves to itself
  }
  const now = Date.now();
  const item: MemoryItem = existing
    ? { ...existing, title, text: body, pinned: pinned ?? existing.pinned, domains, paths, agents: agentIds, updatedAt: now }
    : newMemoryItem(all, { title, text: body, pinned: pinned === true, domains, ...(paths && { paths }), agents: agentIds, source: 'model', ...(ctx.conversationId && { conversationId: ctx.conversationId }), ...(ctx.project && { projectId: ctx.project.id }) });
  return { item, existing, agents, problems: [...problems, ...memoryProblems(item)], project: projectOf(item, await listProjects()) };
}

// The card the user reviews: the item whole, and for an update what changes.
function itemDescription({ item, existing, agents, project }: Draft): ActionDescription {
  return withChanges(itemCard(item, agents, Boolean(existing), project), existing && itemCard(existing, agents, true, project));
}

function itemCard(item: MemoryItem, agents: AgentProfile[], update: boolean, project?: Project): ActionDescription {
  return {
    summary: update ? `Update the memory item ${item.id}` : 'Save to memory',
    details: [
      { label: 'Title', value: memoryLabel(item) },
      { label: 'Text', value: item.text },
      { label: 'Pinned', value: item.pinned ? (item.domains.length ? 'Yes: sent whole while one of its sites is open' : 'Yes: sent whole with every request') : 'No' },
      { label: 'Sites', value: item.domains.length ? `${memorySites(item).join(', ')} (reaches the model while one is open)` : 'Every site' },
      { label: 'Agents', value: item.agents.length ? item.agents.map((id) => agentName(agents, id)).join(', ') : 'Every agent' },
      ...(project ? [{ label: 'Project', value: project.name }] : []),
    ],
  };
}

export function memoryTools(): Tool[] {
  return [
    {
      name: MEMORY_SEARCH,
      description:
        "Searches the user's memory items and lists the best matches first (by relevance), each with its id, domains and title (memory__read gives the whole text). Put words in quotes for an exact phrase.",
      inputSchema: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Words to look for; "a phrase in quotes" must appear as written' },
          limit: { type: 'number', description: `How many to list (default 5, at most ${MAX_RESULTS})` },
          project: { type: 'string', description: PROJECT_ARG },
        },
        required: ['query'],
      },
      source: 'memory',
      effect: 'read',
      siteless: true,
      run: async (args, ctx) => {
        const { query: asked, limit, project } = fields(args);
        const query = String(asked ?? '');
        const n = countArg(limit, 5, MAX_RESULTS);
        // By relevance; in a project, its own matches before the rest.
        const projects = await listProjects();
        const ranked = searchMemoryAbove(ofProject(await mine(ctx), projects, project), query, ctx.settings.memory?.minMatch ?? 0);
        const found = (ctx.project ? projectFirst(ranked, ctx.project) : ranked).slice(0, n);
        if (!found.length) return { type: 'text', text: text('result.memory_no_match', { query }) };
        const results = found.map((m) => text('result.memory_result_line', { memory_id: m.id, memory_domains: domainsText(m), memory_title: titled(m, projects) }));
        return { type: 'text', text: text('result.memory_results', { query, results: results.join('\n') }) };
      },
    },
    {
      name: MEMORY_LIST,
      description:
        'Lists the memory items you are given, latest first: each with its id, whether it is pinned, its sites and its title. ' +
        `Optional: site (a host: the items linked to it, a path of it too, and those for every site), pinned (true: only pinned; false: only the others), offset and limit (default ${LIST_PAGE}, at most ${MAX_LIST}).`,
      inputSchema: {
        type: 'object',
        properties: {
          site: { type: 'string', description: 'A host, e.g. "example.com"' },
          pinned: { type: 'boolean' },
          offset: { type: 'number', description: 'How many to skip (default 0)' },
          limit: { type: 'number', description: `How many to list (default ${LIST_PAGE}, at most ${MAX_LIST})` },
          project: { type: 'string', description: PROJECT_ARG },
        },
      },
      source: 'memory',
      effect: 'read',
      siteless: true,
      run: async (args, ctx) => {
        const { site, pinned: asked, offset: from, limit, project } = fields(args);
        const projects = await listProjects();
        const host = site ? domainOf(String(site)) : undefined;
        const pinned = optBoolean(asked);
        const latest = ofProject(await mine(ctx), projects, project)
          .filter((m) => (host === undefined || !m.domains.length || onDomain(m, host)) && (pinned === undefined || m.pinned === pinned))
          .sort(latestFirst);
        const listed = ctx.project ? projectFirst(latest, ctx.project) : latest; // in a project, its own first
        const offset = Math.max(0, Math.round(Number(from) || 0));
        const page = listed.slice(offset, offset + countArg(limit, LIST_PAGE, MAX_LIST));
        if (!page.length) return { type: 'text', text: text('result.memory_list_empty') };
        const items = page.map((m) => text('result.memory_list_line', { memory_id: m.id, pinned: m.pinned ? 'yes' : 'no', memory_domains: domainsText(m), memory_title: titled(m, projects) }));
        const next = offset + page.length;
        const list = text('result.memory_list', { from: String(offset + 1), to: String(next), total: String(listed.length), items: items.join('\n') });
        const more = listed.length - next;
        return { type: 'text', text: more ? `${list}\n${text('result.memory_list_more', { count: String(more), offset: String(next) })}` : list };
      },
    },
    {
      name: MEMORY_READ,
      description: 'Reads a memory item in full by its id.',
      inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
      source: 'memory',
      effect: 'read',
      siteless: true,
      run: async (args, ctx) => {
        const id = idOf(args);
        const m = (await mine(ctx)).find((x) => x.id === id);
        if (!m) return { type: 'text', text: text('result.memory_not_found', { memory_id: id }), isError: true };
        const [agents, projects] = await Promise.all([agentStore.load(), listProjects()]);
        return {
          type: 'text',
          text: text(m.title?.trim() ? 'result.memory_read' : 'result.memory_read_untitled', { memory_id: m.id, memory_title: titled(m, projects), pinned: m.pinned ? 'yes' : 'no', memory_domains: domainsText(m), memory_agents: agentsText(m, agents), memory_text: m.text }),
        };
      },
    },
    reviewedSaveTool(
      {
        name: MEMORY_SAVE,
        description:
          'Saves a memory item: a rule or fact the user wants kept across conversations. Without id: a new one (title and text required); ' +
          'with id: that item updated, what you leave out unchanged. ' +
          'If an item already covers this, or this contradicts or outdates it, update that item instead of adding another. The user reviews it before it is saved.',
        inputSchema: {
          type: 'object',
          properties: {
            id: { type: 'string', description: 'The item to update; none: a new one' },
            title: { type: 'string', description: `A short title (at most ${MAX_TITLE} characters) that says what the item is about: the index and searches show only it` },
            text: { type: 'string', description: 'One rule or fact, in full' },
            pinned: { type: 'boolean', description: 'Sent in full with every request; with domains, while one of them is open' },
            domains: {
              type: 'array',
              items: { type: 'string' },
              description: 'Sites: a host, e.g. "example.com" (its subdomains too), or a host with a path, * for any characters, e.g. "example.com/docs/*" (only on pages whose path matches; a ?query or #part counts only if written); none: every site',
            },
            agents: { type: 'array', items: { type: 'string' }, description: 'Agent names ("Browser" too) that see it; none: as your memory is set (only you with internal memory, every agent with external)' },
          },
        },
        source: 'memory',
      },
      {
        draft: draftItem,
        review: itemDescription,
        save: async ({ item }) => {
          await memoryStore.save(item);
          return text('result.memory_saved', { memory_id: item.id, memory_title: memoryLabel(item) });
        },
        edit: {
          isUpdate: ({ existing }) => Boolean(existing),
          fields: ({ item }) => [
            { field: 'title', label: 'Title', value: item.title ?? '' },
            { field: 'text', label: 'Text', value: item.text, lines: 'text' },
            { field: 'domains', label: 'Sites', value: memorySites(item).join('\n'), lines: 'list' },
          ],
        },
      },
    ),
    reviewedDeleteTool({
      name: MEMORY_DELETE,
      description: 'Deletes a memory item by id. The user confirms it first.',
      inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
      source: 'memory',
    }, {
      find: async (args, ctx) => {
        const id = idOf(args);
        const m = (await mine(ctx)).find((x) => x.id === id);
        if (!m) throw new Error(text('result.memory_not_found', { memory_id: id }));
        return m;
      },
      review: (m) => ({ summary: `Delete the memory item ${m.id}`, details: [{ label: 'Title', value: memoryLabel(m) }, { label: 'Text', value: m.text }] }),
      remove: async (m) => {
        await memoryStore.remove(m.id);
        return text('result.memory_deleted', { memory_id: m.id });
      },
    }),
  ];
}
