// Projects of the Agents Panel (projects/store): the store, a conversation's project and each project's own
// retention (history/store), and the panel's sessions by project and by state (manager/).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser, fakeSecretDb, fakeStorage } from './fakes/browser';
import type { Session } from '../src/manager/sessions';

const storage = fakeStorage();
const secrets = fakeSecretDb();
vi.mock('../src/storage/secret-db', () => secrets);
vi.mock('wxt/browser', () => ({ browser: fakeBrowser(storage) }));

const { listConversations, saveConversation, setPinned, setProject } = await import('../src/history/store');
const { DEFAULT_KEEP, PROJECT_COLORS, deleteProject, listProjects, markOf, projectOf, projectsOf, saveProject, tidyProject } = await import('../src/projects/store');
const { byState, inProject } = await import('../src/manager/sessions');
const { rowsReducer } = await import('../src/manager/rows');
const { restoredOf, savedOf } = await import('../src/manager/saved');
const { chatUrl } = await import('../src/manager/protocol');
const { memoryFor, memoryStore, newMemoryItem } = await import('../src/memory/store');
const { memoryTools } = await import('../src/memory/tools');
const { buildSystemPrompt } = await import('../src/context/request');
const { historyTools } = await import('../src/history/tools');
const { TOOL_SETTINGS } = await import('./helpers');

beforeEach(() => {
  storage.reset();
  secrets.data.clear();
});

const conv = (id: string, updatedAt: number, projectId?: string) =>
  saveConversation({ id, createdAt: 1, updatedAt, ...(projectId && { projectId }), history: [{ role: 'user', parts: [{ type: 'text', text: id }] }] });

describe('projects: the store', () => {
  it('a name gives its mark; a project is tidied as kept', () => {
    expect(markOf('  billing migration')).toBe('B');
    expect(markOf('«9 lives»')).toBe('9');
    expect(markOf('')).toBe('?');
    const p = tidyProject({ name: '  Docs  ', color: 'red', keepCount: 0 });
    expect(p).toMatchObject({ name: 'Docs', mark: 'D', color: PROJECT_COLORS[0], keepCount: DEFAULT_KEEP });
    expect(tidyProject({ name: 'Docs', mark: '📚', color: PROJECT_COLORS[2], keepCount: 3 })).toMatchObject({ mark: '📚', color: PROJECT_COLORS[2], keepCount: 3 });
    expect(p).not.toHaveProperty('agentId'); // none: Browser
    expect(tidyProject({ name: 'Docs', agentId: 'writer' }).agentId).toBe('writer');
    expect(tidyProject({ name: 'Docs', description: '  The handbook.  ', memory: 'internal' })).toMatchObject({ description: 'The handbook.', memory: 'internal' });
    expect(p).not.toHaveProperty('description');
    expect(p).not.toHaveProperty('memory');
    expect(p).not.toHaveProperty('inactive'); // none: active
    expect(tidyProject({ name: 'Docs', inactive: true }).inactive).toBe(true);
    expect(tidyProject({ name: 'Docs', inactive: 'yes' as unknown as true })).not.toHaveProperty('inactive');
  });

  it('saves a new one last, changes one where it is, and deletes one', async () => {
    const a = await saveProject({ name: 'One' });
    const b = await saveProject({ name: 'Two' });
    expect(b.color).toBe(PROJECT_COLORS[1]); // the next colour of the palette
    await saveProject({ ...a, name: 'First' });
    expect((await listProjects()).map((p) => p.name)).toEqual(['First', 'Two']);
    await deleteProject(a.id);
    expect((await listProjects()).map((p) => p.id)).toEqual([b.id]);
    await expect(saveProject({ name: '  ' })).rejects.toThrow('needs a name');
  });

  it('reads only what has the shape of a project; a project no longer there is none', () => {
    expect(projectsOf([{ id: 'p', name: 'Kept' }, { name: 'No id' }, 'x', null])).toHaveLength(1);
    expect(projectsOf('nothing')).toEqual([]);
    const projects = projectsOf([{ id: 'p', name: 'Kept' }]);
    expect(projectOf({ projectId: 'p' }, projects)?.name).toBe('Kept');
    expect(projectOf({ projectId: 'gone' }, projects)).toBeUndefined();
    expect(projectOf({}, projects)).toBeUndefined();
  });
});

describe('projects: conversations', () => {
  it("a conversation keeps the project its first save gives; setProject moves it", async () => {
    await conv('a', 2, 'p1');
    await conv('a', 3, 'p2'); // a later save says another: not taken
    expect((await listConversations())[0]!.projectId).toBe('p1');
    await setProject('a', 'p2');
    expect((await listConversations())[0]!.projectId).toBe('p2');
    await setProject('a', undefined);
    expect((await listConversations())[0]!.projectId).toBeUndefined();
  });

  it('setProject moves the conversations its agent started in the background with it', async () => {
    await conv('chat', 2);
    await saveConversation({ id: 'bg', createdAt: 1, updatedAt: 3, startedBy: 'chat', history: [{ role: 'user', parts: [{ type: 'text', text: 'bg' }] }] });
    await conv('other', 4);
    await setProject('chat', 'p1');
    const of = async (id: string) => (await listConversations()).find((c) => c.id === id)?.projectId;
    expect([await of('chat'), await of('bg'), await of('other')]).toEqual(['p1', 'p1', undefined]);
    await setProject('chat', undefined);
    expect(await of('bg')).toBeUndefined();
  });

  it("each project keeps its own latest conversations, apart from the history's count", async () => {
    const p = await saveProject({ name: 'Small', keepCount: 2 });
    await conv('p0', 10, p.id);
    await setPinned('p0', true); // never deleted, nor counted
    for (let i = 1; i < 4; i++) await conv(`p${i}`, 10 + i, p.id);
    for (let i = 0; i < 3; i++) await conv(`free${i}`, 20 + i);
    await saveConversation({ id: 'last', createdAt: 1, updatedAt: 30, history: [{ role: 'user', parts: [{ type: 'text', text: 'last' }] }] }, { keepCount: 2 });
    const left = (await listConversations()).map((c) => c.id).sort();
    expect(left).toEqual(['free2', 'last', 'p0', 'p2', 'p3']);
  });

  it('a save in the middle of a turn deletes nothing', async () => {
    const p = await saveProject({ name: 'Small', keepCount: 1 });
    await conv('a', 1, p.id);
    await saveConversation({ id: 'b', createdAt: 1, updatedAt: 2, projectId: p.id, history: [{ role: 'user', parts: [{ type: 'text', text: 'b' }] }] }, {}, { midTurn: true });
    expect(await listConversations()).toHaveLength(2);
  });

  it("one of a project that is gone follows the history's count again", async () => {
    await conv('old', 1, 'gone');
    await conv('new', 2);
    await saveConversation({ id: 'newest', createdAt: 1, updatedAt: 3, history: [{ role: 'user', parts: [{ type: 'text', text: 'n' }] }] }, { keepCount: 2 });
    expect((await listConversations()).map((c) => c.id)).toEqual(['newest', 'new']);
  });
});

describe('projects: the panel', () => {
  const session = (id: string, state: Session['state'], projectId?: string, row = true): Session =>
    ({ id, title: id, state, pinned: false, at: 1, children: [], watches: [], scripts: [], ...(row && { row: { key: id, tabId: 1 } }), ...(projectId && { projectId }) });

  it('lists those of a project, or every one', () => {
    const all = [session('a', 'done', 'p'), session('b', 'done'), session('c', 'done', 'q')];
    expect(inProject(all, 'p').map((s) => s.id)).toEqual(['a']);
    expect(inProject(all, undefined)).toBe(all);
  });

  it('groups the sessions by what each needs, the history after', () => {
    const child = session('child', 'waiting');
    const all = [session('done', 'done'), session('work', 'working'), session('wait', 'waiting'), session('fail', 'failed'), { ...session('parent', 'done'), children: [child] }, session('watch', 'watching', undefined, false), session('saved', 'saved', undefined, false)];
    const s = byState(all, '', 10);
    expect(s.needsYou.map((x) => x.id).sort()).toEqual(['fail', 'parent', 'wait']); // one whose agent started one that waits, too
    expect(s.working.map((x) => x.id).sort()).toEqual(['watch', 'work']);
    expect(s.done.map((x) => x.id)).toEqual(['done']);
    expect(s.historyCount).toBe(1);
    expect(byState(all, 'work', 10).needsYou).toEqual([]);
  });

  it("a row keeps its project: in its chat's address, among those kept, and for the rows its agent starts", () => {
    expect(chatUrl(3, undefined, undefined, { key: 'k', project: 'p 1' })).toBe('sidepanel.html?tab=3&manager&row=k&project=p%201');
    let s = rowsReducer({ rows: [] }, { type: 'add', row: { key: 'a', tabId: 1, projectId: 'p' } });
    s = rowsReducer(s, { type: 'add', row: { key: 'b', tabId: 2, parent: 'a' } });
    expect(s.rows.map((r) => r.projectId)).toEqual(['p', 'p']);
    const kept = savedOf([{ key: 'a', tabId: 1, conversationId: 'c', projectId: 'p' }]);
    expect(kept[0]).toMatchObject({ projectId: 'p' });
    expect(restoredOf(kept, new Set(['c']))[0]).toMatchObject({ projectId: 'p', stopped: true });
  });
});

describe('projects: what the model is told', () => {
  const settings = { providers: [], systemPrompt: 'Be brief.', history: { enabled: false }, memory: { enabled: true } };
  const prompt = (project?: { name: string; description?: string; memory?: 'internal' }) => buildSystemPrompt({ settings, skills: [], templates: [], project });

  it('its name and what the user says about it, in a chat of the project only', () => {
    expect(prompt()).not.toContain('## Project');
    const told = prompt({ name: 'Docs cleanup', description: 'The handbook, page by page.' });
    expect(told).toContain('## Project: Docs cleanup\nThis conversation is part of the user\'s project "Docs cleanup"');
    expect(told).toContain('What the user says about it:\nThe handbook, page by page.');
    expect(told).toContain('A memory item you save here is marked with the project.');
    expect(told).not.toContain('only the memory items of this project');
    expect(prompt({ name: 'Docs cleanup' })).not.toContain('What the user says about it');
    expect(prompt({ name: 'Docs cleanup', memory: 'internal' })).toContain('You are given only the memory items of this project.');
  });
});

describe('projects: memory', () => {
  const ctx = { settings: TOOL_SETTINGS, signal: new AbortController().signal };
  const tool = (name: string) => memoryTools().find((t) => t.name === name)!;
  const said = (r: { type: string; text?: string }) => (r.type === 'text' ? r.text ?? '' : '');
  const item = (id: string, title: string, projectId?: string) => ({ ...newMemoryItem([], { title, text: `${title}: use the blue stapler.`, ...(projectId && { projectId }) }), id, updatedAt: 1 });

  it("a project's items come first; with internal memory, only they", () => {
    const all = [item('m-1', 'Outside'), item('m-2', 'Inside', 'p'), item('m-3', 'Elsewhere', 'q')];
    expect(memoryFor(all, undefined).map((m) => m.id)).toEqual(['m-1', 'm-2', 'm-3']);
    expect(memoryFor(all, undefined, { id: 'p' }).map((m) => m.id)).toEqual(['m-2', 'm-1', 'm-3']);
    expect(memoryFor(all, undefined, { id: 'p', memory: 'internal' }).map((m) => m.id)).toEqual(['m-2']);
  });

  it('what a session of a project saves is marked with it; searches and lists say each item\'s project', async () => {
    const p = await saveProject({ name: 'Docs cleanup' });
    const inProject = { ...ctx, project: p };
    await memoryStore.saveMany([item('m-1', 'Stapler outside'), item('m-2', 'Stapler elsewhere', 'gone')]);
    const save = tool('memory.save');
    const card = await save.describe!({ title: 'Stapler inside', text: 'Stapler inside: use the blue stapler.' }, inProject);
    expect(card.details).toContainEqual({ label: 'Project', value: 'Docs cleanup' });
    const done = said(await save.run({ title: 'Stapler inside', text: 'Stapler inside: use the blue stapler.' }, inProject));
    const id = done.match(/m-\w+/)![0];
    expect((await memoryStore.load()).find((m) => m.id === id)!.projectId).toBe(p.id);
    // Outside any project: every one, in the usual order, the project's saying so.
    const outside = said(await tool('memory.search').run({ query: 'stapler' }, ctx));
    expect(outside).toContain(`- ${id} (every site): Stapler inside [project: Docs cleanup]`);
    expect(outside).toContain('- m-2 (every site): Stapler elsewhere\n'.trimEnd()); // its project is gone: none
    expect(outside).not.toContain('Stapler elsewhere [project');
    // In the project: its own first.
    const lines = (text: string) => text.split('\n').filter((l) => l.startsWith('- ')).map((l) => l.slice(2, 2 + id.length).trim());
    expect(lines(said(await tool('memory.search').run({ query: 'stapler' }, inProject)))[0]).toBe(id);
    expect(lines(said(await tool('memory.list').run({}, inProject)))[0]).toBe(id);
    expect(said(await tool('memory.read').run({ id }, ctx))).toContain('Stapler inside [project: Docs cleanup]');
    // Internal memory: only its own, the rest not even read.
    const internal = { ...ctx, project: { ...p, memory: 'internal' as const } };
    expect(lines(said(await tool('memory.list').run({}, internal)))).toEqual([id]);
    expect(said(await tool('memory.read').run({ id: 'm-1' }, internal))).toContain('No memory item has the id');
  });
});

describe('projects: searching by project', () => {
  const ctx = { settings: TOOL_SETTINGS, signal: new AbortController().signal };
  const said = (r: { type: string; text?: string }) => (r.type === 'text' ? r.text ?? '' : '');
  const search = (args: object, extra: object = {}) => historyTools().find((t) => t.name === 'history.search')!.run(args, { ...ctx, ...extra }).then(said);
  const ids = (text: string) => text.split('\n').filter((l) => l.startsWith('- ')).map((l) => l.slice(2, 10));
  const talk = (id: string, updatedAt: number, words: string, projectId?: string) =>
    saveConversation({ id, createdAt: 1, updatedAt, ...(projectId && { projectId }), history: [{ role: 'user', parts: [{ type: 'text', text: words }] }, { role: 'assistant', parts: [{ type: 'text', text: 'Done.' }] }] });

  it('history.search: each match says its project; project lists only its own, the latest without words; in a project its own come first', async () => {
    const p = await saveProject({ name: 'Docs cleanup' });
    await talk('aaaaaaaa-1', 10, 'Fix the broken links of the handbook', p.id);
    await talk('bbbbbbbb-1', 20, 'Fix the broken links of the shop, every broken links page');
    await talk('cccccccc-1', 30, 'Rename the glossary pages', p.id);
    const all = await search({ query: 'broken links' });
    expect(ids(all).sort()).toEqual(['aaaaaaaa', 'bbbbbbbb']);
    expect(all).toContain('[project: Docs cleanup]');
    expect(all.split('\n').find((l) => l.startsWith('- bbbbbbbb'))).not.toContain('[project');
    expect(ids(await search({ query: 'broken links', project: 'docs cleanup' }))).toEqual(['aaaaaaaa']);
    expect(ids(await search({ query: '', project: 'Docs cleanup' }))).toEqual(['cccccccc', 'aaaaaaaa']);
    expect(ids(await search({ query: 'broken links' }, { project: p }))[0]).toBe('aaaaaaaa');
    await expect(search({ query: 'links', project: 'Nope' })).rejects.toThrow('No project is named "Nope". The projects: "Docs cleanup".');
    const empty = await saveProject({ name: 'Empty' });
    expect(await search({ query: '', project: empty.name })).toBe('The project "Empty" has no saved conversation.');
  });

  it('memory.search and memory.list: project lists only its items', async () => {
    const p = await saveProject({ name: 'Docs cleanup' });
    const item = (id: string, projectId?: string) => ({ ...newMemoryItem([], { title: `Stapler ${id}`, text: 'Use the blue stapler.', ...(projectId && { projectId }) }), id, updatedAt: 1 });
    await memoryStore.saveMany([item('m-1'), item('m-2', p.id)]);
    const tool = (name: string) => memoryTools().find((t) => t.name === name)!;
    const found = said(await tool('memory.search').run({ query: 'stapler', project: 'Docs cleanup' }, ctx));
    expect(found).toContain('m-2');
    expect(found).not.toContain('m-1');
    const listed = said(await tool('memory.list').run({ project: 'Docs cleanup' }, ctx));
    expect(listed).toContain('m-2');
    expect(listed).not.toContain('m-1');
    await expect(tool('memory.list').run({ project: 'Nope' }, ctx)).rejects.toThrow('No project is named "Nope"');
  });
});
