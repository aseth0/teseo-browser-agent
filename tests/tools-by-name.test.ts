import { describe, expect, it, vi } from 'vitest';

vi.mock('wxt/browser', async () => (await import('./fakes/browser')).emptyBrowser());
const { CREATE_TOOLS } = await import('../src/core/builder-ids');
const { runAgentLoop } = await import('../src/core/agent-loop');
const { stripMarks, text } = await import('../src/core/model-texts');
const { ToolRegistry, toWireName } = await import('../src/core/tool-registry');
const { LOAD_TOOL, offeredOnDemand, onDemandGroups, onDemandNames, withOnDemand } = await import('../src/tools/load');
const { CALL_TOOL, loadedNames, shownCall, turnGroups } = await import('../src/tools/load-names');
const { byWords } = await import('../src/tools/load-query');
const { matchGroups } = await import('../src/tools/match');
const { onDemandMode, onDemandPatch } = await import('../src/storage/settings-select');
const { collect, loop, scripted } = await import('./helpers');
type Message = import('../src/core/types').Message;
type Tool = import('../src/core/types').Tool;
type Settings = import('../src/storage/settings-types').Settings;
type LoopOptions = import('../src/core/agent-loop').LoopOptions;
type OnDemandMode = import('../src/storage/settings-types').OnDemandMode;

// Settings → Tools → On demand by name: the core tools in full, the others listed by name and loaded one by one.
const tool = (name: string, description = name, source: Tool['source'] = 'browser', group?: string): Tool => ({ name, description, inputSchema: { type: 'object', properties: {} }, source, ...(group && { group }), effect: 'read', run: async () => ({ type: 'text', text: `ran ${name}` }) });
const TOOLS = [
  tool('browser.click'),
  tool('browser.read_page'),
  tool('browser.wait_for', 'Waits until text appears on the page or is gone.'),
  tool('browser.list_tabs', 'Lists the open tabs.'),
  tool('web.search', 'Searches the web.', 'web'),
  tool('web.read', 'Reads a web page by its address.', 'web'),
  tool('mcp.notes.add_note', 'Adds a note.', 'mcp', 'mcp:notes'),
  tool('mcp.notes.find_notes', 'Finds notes by words.', 'mcp', 'mcp:notes'),
  tool('mcp.always.ping', 'Pings.', 'mcp', 'mcp:always'),
  tool('page.do', 'Does a page thing.', 'webmcp'),
];
const registry = (tools: Tool[]) => {
  const r = new ToolRegistry();
  for (const t of tools) r.register(t);
  return r;
};
const as = (mode: OnDemandMode): Settings => ({ providers: [], systemPrompt: '', tools: { onDemand: mode }, mcpServers: [{ name: 'notes', enabled: true, about: 'my notebook' }, { name: 'always', enabled: true, matching: 'always' }] }) as unknown as Settings;
const ask: Message = { role: 'user', parts: [{ type: 'text', text: 'wait for the page' }] };
const optsFor = (mode: OnDemandMode, provider = scripted([]), tools = TOOLS): LoopOptions => loop(provider, registry(tools), { tools: { context: { settings: as(mode) } } });
const names = (o: LoopOptions) => o.tools.registry.list().map((t) => t.name);
const groupsOf = (mode: OnDemandMode, tools = TOOLS) => onDemandGroups(as(mode), tools, { create: true });
const loadOf = (o: LoopOptions) => o.tools.registry.get(toWireName(LOAD_TOOL))!;
const ctx = (mode: OnDemandMode) => ({ settings: as(mode), signal: new AbortController().signal });
const results = (events: { type: string; message?: Message }[]) => events.flatMap((e) => (e.type === 'message' && e.message!.role === 'tool' ? e.message!.parts : []));

describe('the on demand setting', () => {
  it('reads the switch older builds wrote, which wins when off, and writes it too', () => {
    const base = { providers: [], systemPrompt: '' } as unknown as Settings;
    expect(onDemandMode(base)).toBe('create');
    expect(onDemandMode({ ...base, tools: { createOnDemand: false } })).toBe('off');
    expect(onDemandMode({ ...base, tools: { onDemand: 'names' } })).toBe('names');
    expect(onDemandMode({ ...base, tools: { onDemand: 'names', createOnDemand: false } })).toBe('off');
    expect(onDemandPatch(base, 'proxy')).toEqual({ tools: { onDemand: 'proxy', createOnDemand: true } });
    expect(onDemandPatch(base, 'off')).toEqual({ tools: { onDemand: 'off', createOnDemand: false } });
  });
});

describe('tools by name', () => {
  it('list every tool but the core ones by group, not a server always offered nor the page\'s own', () => {
    const groups = groupsOf('names');
    expect(groups.map((g) => [g.id, g.tools])).toEqual([
      ['browser', ['browser.wait_for', 'browser.list_tabs']],
      ['web', ['web.read']],
      ['mcp:notes', ['mcp.notes.add_note', 'mcp.notes.find_notes']],
    ]);
    // As they were with the other choices.
    expect(groupsOf('create')).toEqual([]);
  });

  it('offer the core tools and tools.load, which lists the others by name under their group', () => {
    const sent = withOnDemand(optsFor('names'), [ask], [], groupsOf('names'));
    expect(names(sent)).toEqual(['browser.click', 'browser.read_page', 'web.search', 'mcp.always.ping', LOAD_TOOL, 'page.do']);
    const description = loadOf(sent).description;
    expect(description).toContain(stripMarks(text('tools.load_names_group', { id: 'browser', label: 'Browser', tools: 'browser__wait_for, browser__list_tabs' })));
    expect(description).toContain(stripMarks(text('tools.load_names_group', { id: 'mcp:notes', label: text('tools.load_names_mcp_about', { server: 'notes', about: 'my notebook' }), tools: 'mcp__notes__add_note, mcp__notes__find_notes' })));
    // A group of custom tools is listed with what it is for (Settings → Custom tools), whether on demand or not.
    const chat = [...TOOLS, tool('chat.send', 'Sends a message.', 'custom', 'custom:Chat')];
    for (const onDemand of [false, true]) {
      const settings = { ...as('names'), customToolGroups: [{ name: 'Chat', about: 'the team chat', onDemand }] };
      const withChat = withOnDemand(loop(scripted([]), registry(chat), { tools: { context: { settings } } }), [ask], [], onDemandGroups(settings, chat, { create: true }));
      expect(loadOf(withChat).description).toContain('- custom:Chat: Chat (the team chat): chat__send');
      expect(names(withChat)).not.toContain('chat.send');
    }
    // A tool your message mentions goes in full, in its place, and stays listed.
    const mentioned = withOnDemand(optsFor('names'), [ask], ['web.read'], groupsOf('names'));
    expect(names(mentioned)).toContain('web.read');
    expect(loadOf(mentioned).description).toContain('web__read');
  });

  it('load a tool by its name, offered from the next step after tools.load, kept with the result', async () => {
    const provider = scripted([
      [{ type: 'tool-call', id: 'c1', name: 'tools__load', args: { tools: ['browser__wait_for'] } }, { type: 'done', stopReason: 'tool_calls' }],
      [{ type: 'tool-call', id: 'c2', name: 'browser__wait_for', args: {} }, { type: 'done', stopReason: 'tool_calls' }],
      [{ type: 'text-delta', text: 'Done' }, { type: 'done', stopReason: 'stop' }],
    ]);
    const events = await collect(runAgentLoop([ask], withOnDemand(optsFor('names', provider), [ask], [], groupsOf('names')), new AbortController().signal));
    const offered = provider.requests.map((r) => (r.tools ?? []).map((t) => t.name));
    expect(offered[0]).not.toContain('browser__wait_for');
    // Appended after tools.load, before the page's own: what goes before stays as it was.
    expect(offered[1]).toEqual([...offered[0]!.slice(0, -1), 'browser__wait_for', 'page__do']);
    expect(provider.requests[1]!.tools!.find((t) => t.name === 'tools__load')!.description).toBe(provider.requests[0]!.tools!.find((t) => t.name === 'tools__load')!.description);
    const [loaded, ran] = results(events);
    expect(loaded).toMatchObject({ content: text('result.tools_loaded_names', { tools: 'browser__wait_for' }), loaded: ['browser.wait_for'] });
    expect(ran).toMatchObject({ content: 'ran browser.wait_for' });
  });

  it('offer in the next turns what a conversation loaded, in the order it did', () => {
    const history: Message[] = [
      ask,
      { role: 'assistant', parts: [{ type: 'tool_call', id: 'a', name: 'tools__load', args: { tools: ['web__read'] } }] },
      { role: 'tool', parts: [{ type: 'tool_result', toolCallId: 'a', content: 'ok', loaded: ['web.read'] }] },
      { role: 'assistant', parts: [{ type: 'tool_call', id: 'b', name: 'tools__load', args: { tools: ['browser__list_tabs'] } }] },
      { role: 'tool', parts: [{ type: 'tool_result', toolCallId: 'b', content: 'ok', loaded: ['browser.list_tabs'] }] },
      { role: 'assistant', parts: [{ type: 'tool_call', id: 'c', name: 'tools__load', args: { tools: ['browser__wait_for'] } }] },
      { role: 'tool', parts: [{ type: 'tool_result', toolCallId: 'c', content: 'failed', isError: true, loaded: ['browser.wait_for'] }] },
      ask,
    ];
    expect(loadedNames(history)).toEqual(['web.read', 'browser.list_tabs']);
    const sent = withOnDemand(optsFor('names'), history, [], groupsOf('names'));
    expect(names(sent)).toEqual(['browser.click', 'browser.read_page', 'web.search', 'mcp.always.ping', LOAD_TOOL, 'web.read', 'browser.list_tabs', 'page.do']);
    // The tools menu tags as on demand only those still to load.
    expect(onDemandNames(groupsOf('names'), history)).toEqual(['browser.wait_for', 'mcp.notes.add_note', 'mcp.notes.find_notes']);
    // The previews offer them as the run does.
    expect(offeredOnDemand(TOOLS, history, groupsOf('names'), as('names')).map((t) => t.name)).toEqual(names(sent));
  });

  it('load the best matches for a few words, and say when none match', async () => {
    const sent = withOnDemand(optsFor('names'), [ask], [], groupsOf('names'));
    const reply = await loadOf(sent).run({ query: 'notes by words' }, ctx('names'));
    // The best first, then those near it.
    expect(reply).toMatchObject({ loaded: ['mcp.notes.find_notes', 'mcp.notes.add_note'] });
    expect((reply as { text: string }).text).toBe(text('result.tools_query', { query: 'notes by words', tools: 'mcp__notes__find_notes, mcp__notes__add_note' }));
    expect(await loadOf(sent).run({ query: 'zebra' }, ctx('names'))).toEqual({ type: 'text', text: text('result.tools_query_none', { query: 'zebra' }) });
    await expect(loadOf(sent).run({}, ctx('names'))).rejects.toThrow('Give tools');
    // Unknown names are said; the others still load.
    expect(await loadOf(sent).run({ tools: ['web__read', 'nope'], groups: ['browser'] }, ctx('names'))).toMatchObject({ loaded: ['web.read', 'browser.wait_for', 'browser.list_tabs'], text: expect.stringContaining('Not loaded, not tools you can load: nope.') });
    await expect(loadOf(sent).run({ tools: ['nope'] }, ctx('names'))).rejects.toThrow('No such tool to load: nope');
  });

  it.each(['names', 'proxy'] as const)('load several tools by their names in one call (%s), one unknown among them stopping no other', async (mode) => {
    const provider = scripted([
      [{ type: 'tool-call', id: 'c1', name: 'tools__load', args: { tools: ['web__read', 'nope', 'mcp__notes__add_note', 'browser__wait_for'] } }, { type: 'done', stopReason: 'tool_calls' }],
      [{ type: 'text-delta', text: 'Done' }, { type: 'done', stopReason: 'stop' }],
    ]);
    const events = await collect(runAgentLoop([ask], withOnDemand(optsFor(mode, provider), [ask], [], groupsOf(mode)), new AbortController().signal));
    const [loaded] = results(events) as { content: string; loaded: string[]; isError?: boolean }[];
    expect(loaded!.isError).toBeFalsy();
    expect(loaded!.loaded).toEqual(['web.read', 'mcp.notes.add_note', 'browser.wait_for']);
    expect(loaded!.content).toContain('Not loaded, not tools you can load: nope.');
    const wire = ['web__read', 'mcp__notes__add_note', 'browser__wait_for'];
    if (mode === 'proxy') for (const n of wire) expect(loaded!.content).toContain(`## ${n}\n`);
    else {
      expect(loaded!.content).toContain(text('result.tools_loaded_names', { tools: wire.join(', ') }));
      expect(provider.requests[1]!.tools!.map((t) => t.name).filter((n) => wire.includes(n))).toEqual(wire);
    }
    // The model sees a list of names, and is told to give them all in one call.
    const { description } = provider.requests[0]!.tools!.find((t) => t.name === 'tools__load')!;
    expect(description).toContain('`tools` takes a list (["name_1", "name_2", …])');
    expect(description).toContain('in one call, not one tool at a time');
    const schema = provider.requests[0]!.tools!.find((t) => t.name === 'tools__load')!.inputSchema as { properties: Record<string, unknown> };
    expect(schema.properties.tools).toMatchObject({ type: 'array', items: { type: 'string' }, description: 'A list of exact names, as listed: every tool the task needs, all in one call.' });
  });

  it('rank each tool on its own by words, those near the best', () => {
    const groups = matchGroups(TOOLS, new Set(), { every: true });
    expect(byWords('read a web page', groups)[0]).toBe('web.read');
  });

  it('run a tool listed and not loaded when the model calls it all the same, and load it', async () => {
    const provider = scripted([
      [{ type: 'tool-call', id: 'c1', name: 'browser__list_tabs', args: {} }, { type: 'done', stopReason: 'tool_calls' }],
      [{ type: 'text-delta', text: 'Done' }, { type: 'done', stopReason: 'stop' }],
    ]);
    const events = await collect(runAgentLoop([ask], withOnDemand(optsFor('names', provider), [ask], [], groupsOf('names')), new AbortController().signal));
    expect(results(events)[0]).toMatchObject({ content: 'ran browser.list_tabs', loaded: ['browser.list_tabs'] });
    expect(provider.requests[1]!.tools!.map((t) => t.name)).toContain('browser__list_tabs');
  });

  it('only for the tools the agent is offered: one switched off is neither listed nor run', async () => {
    const without = TOOLS.filter((t) => t.name !== 'web.read');
    const sent = withOnDemand(optsFor('names', scripted([]), without), [ask], [], groupsOf('names', without));
    expect(loadOf(sent).description).not.toContain('web__read');
    await expect(loadOf(sent).run({ tools: ['web__read'] }, ctx('names'))).rejects.toThrow('No such tool');
  });

  it('turn: the groups Only matching offered go in full, those it held are listed with their group', () => {
    const match = { mode: 'matching' as const, threshold: 40, always: [], groups: [{ id: 'web', label: 'Web', match: 80, outcome: 'matched' as const }, { id: 'history', label: 'History', match: 0, outcome: 'held' as const }] };
    const held = [{ id: 'history', tools: ['history.search'], what: () => 'History' }];
    const groups = turnGroups(groupsOf('names'), held, match, as('names'));
    expect(groups.map((g) => g.id)).toEqual(['browser', 'mcp:notes', 'history']);
    // Not by name: as before, both kinds.
    expect(turnGroups(groupsOf('create'), held, match, as('create'))).toEqual(held);
  });
});

describe('tools through tools.call', () => {
  it('give each definition in the reply, call it through tools.call, and never change the tools offered', async () => {
    const provider = scripted([
      [{ type: 'tool-call', id: 'c1', name: 'tools__load', args: { tools: ['web__read'] } }, { type: 'done', stopReason: 'tool_calls' }],
      [{ type: 'tool-call', id: 'c2', name: 'tools__call', args: { name: 'web__read', arguments: '{}' } }, { type: 'done', stopReason: 'tool_calls' }],
      [{ type: 'text-delta', text: 'Done' }, { type: 'done', stopReason: 'stop' }],
    ]);
    const sent = withOnDemand(optsFor('proxy', provider), [ask], [], groupsOf('proxy'));
    expect(names(sent)).toEqual(['browser.click', 'browser.read_page', 'web.search', 'mcp.always.ping', LOAD_TOOL, CALL_TOOL, 'page.do']);
    expect(loadOf(sent).description).toContain(stripMarks(text('tools.load_proxy_description', { groups: '' })).slice(0, 40));
    const events = await collect(runAgentLoop([ask], sent, new AbortController().signal));
    const [loaded, ran] = results(events);
    const definition = text('tools.load_definition', { name: 'web__read', description: 'Reads a web page by its address.', schema: '{"type":"object","properties":{}}' });
    expect(loaded).toMatchObject({ content: text('result.tools_loaded_proxy', { definitions: definition }), loaded: ['web.read'] });
    expect(ran).toMatchObject({ content: 'ran web.read' });
    const offered = provider.requests.map((r) => JSON.stringify(r.tools));
    expect(new Set(offered).size).toBe(1);
  });

  it('show a call through it as the tool it names', () => {
    expect(shownCall('tools__call', { name: 'web__read', arguments: '{"url":"https://example.com"}' })).toEqual({ name: 'web__read', args: { url: 'https://example.com' } });
    expect(shownCall('web__read', { url: 'x' })).toEqual({ name: 'web__read', args: { url: 'x' } });
  });
});

describe('the tools that create things, by name', () => {
  it('keep their own lines and skills, and a group counts as loaded once one of its tools is', () => {
    const all = [...TOOLS, ...CREATE_TOOLS.map((n) => tool(n, n, 'skill'))];
    const groups = groupsOf('names', all);
    expect(groups.slice(0, 5).map((g) => g.id)).toEqual(['create-skills', 'create-templates', 'create-tools', 'create-actions', 'create-agents']);
    const sent = withOnDemand(optsFor('names', scripted([]), all), [ask], [], groups);
    expect(loadOf(sent).description).toContain(stripMarks(text('tools.load_group', { id: 'create-skills', what: text('tools.load_create_skills') })));
    const history: Message[] = [ask, { role: 'tool', parts: [{ type: 'tool_result', toolCallId: 'x', content: 'ok', loaded: ['skills.save'] }] }];
    expect(onDemandNames(groups, history)).not.toContain('skills.delete');
  });
});
