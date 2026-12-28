import { describe, expect, it, vi } from 'vitest';
import type { CallSeen, Tool } from '../src/core/types';
import { authorize, type Answer, type Decision, type PolicyDeps } from '../src/policy/engine';
import type { SitePolicy } from '../src/policy/store';
import { TOOL_SETTINGS } from './helpers';
import { text } from '../src/core/model-texts';

const ctx = { settings: TOOL_SETTINGS, tabId: 1, signal: new AbortController().signal };

function tool(effect: Tool['effect'], url?: string, tabOf?: Tool['tabOf']): Tool {
  return {
    name: 'browser.click', description: '', inputSchema: {}, source: 'browser', effect,
    describe: async () => ({ summary: 'Click button "Buy now"', url }),
    run: async () => ({ type: 'text', text: 'ok' }),
    ...(tabOf && { tabOf }),
  };
}

// Tab 1 (the panel's) is on shop.test; tab 2 is another open tab, on mail.test.
const TAB_URLS: Record<number, string> = { 1: 'https://shop.test/p/x1', 2: 'https://mail.test/inbox', 3: 'http://shop.test/p/x1', 4: 'http://localhost:8080/', 5: 'http://127.0.0.1/' };

function deps(policies: Record<string, SitePolicy> = {}, decision: Decision = 'allow', comment?: string) {
  const d = {
    getPolicy: vi.fn(async (host: string) => policies[host] ?? 'ask'),
    setPolicy: vi.fn(async () => {}),
    tabUrl: vi.fn(async (tabId?: number) => (tabId === undefined ? undefined : TAB_URLS[tabId])),
    confirm: vi.fn(async (_req: Parameters<PolicyDeps['confirm']>[0]) => ({ decision, comment })),
  } satisfies PolicyDeps;
  return d;
}

describe('authorize', () => {
  it('never asks for read tools', async () => {
    const d = deps();
    expect(await authorize(d, tool('read'), {}, ctx)).toEqual({});
    expect(d.confirm).not.toHaveBeenCalled();
  });

  it('asks by default, with the summary and the host of the current tab', async () => {
    const d = deps();
    expect(await authorize(d, tool('write'), {}, ctx)).toEqual({ approvedHost: 'shop.test' });
    expect(d.confirm).toHaveBeenCalledWith({ tool: 'browser.click', summary: 'Click button "Buy now"', host: 'shop.test' });
  });

  it('reports a denial so the model can adapt', async () => {
    expect(await authorize(deps({}, 'deny'), tool('write'), {}, ctx)).toEqual({ refused: 'the user denied this action' });
  });

  it("passes on the user's comment: as the reason of a denial, or with an allowed call", async () => {
    expect(await authorize(deps({}, 'deny', ' not that one, the Work project '), tool('write'), {}, ctx)).toEqual({
      refused: 'the user denied this action and commented: "not that one, the Work project"',
      comment: 'not that one, the Work project',
    });
    expect(await authorize(deps({}, 'allow', 'then open the first task'), tool('write'), {}, ctx)).toEqual({ comment: 'then open the first task', approvedHost: 'shop.test' });
    expect(await authorize(deps({}, 'always', '  '), tool('write'), {}, ctx)).toEqual({ approvedHost: 'shop.test' }); // blank: no comment
  });

  it('"always" switches the site to auto', async () => {
    const d = deps({}, 'always');
    expect(await authorize(d, tool('write'), {}, ctx)).toEqual({ approvedHost: 'shop.test' });
    expect(d.setPolicy).toHaveBeenCalledWith('shop.test', 'auto', 'site');
  });

  it('"session" allows the site for this conversation only', async () => {
    const d = deps({}, 'session');
    expect(await authorize(d, tool('write'), {}, ctx)).toEqual({ approvedHost: 'shop.test' });
    expect(d.setPolicy).toHaveBeenCalledWith('shop.test', 'auto', 'conversation');
  });

  it('a write confirmed every time (asksEachTime) asks on auto sites too, for that call alone; read-only still refuses it', async () => {
    const attach: Tool = { ...tool('write'), name: 'browser.attach_file', asksEachTime: true };
    for (const policy of ['auto', 'ask'] as const) {
      const d = deps({ 'shop.test': policy }, 'always');
      expect(await authorize(d, attach, {}, ctx)).toEqual({ approvedHost: 'shop.test' });
      expect(d.confirm).toHaveBeenCalledWith({ tool: 'browser.attach_file', summary: 'Click button "Buy now"', host: 'shop.test', once: true });
      expect(d.setPolicy).not.toHaveBeenCalled(); // "always" from the card is this call only
    }
    const ro = deps({ 'shop.test': 'read-only' });
    expect((await authorize(ro, attach, {}, ctx)).refused).toBeTruthy();
    expect(ro.confirm).not.toHaveBeenCalled();
  });

  it('auto sites run without asking; read-only sites refuse', async () => {
    const auto = deps({ 'shop.test': 'auto' });
    expect(await authorize(auto, tool('write'), {}, ctx)).toEqual({ approvedHost: 'shop.test' });
    expect(auto.confirm).not.toHaveBeenCalled();
    expect((await authorize(deps({ 'shop.test': 'read-only' }), tool('write'), {}, ctx)).refused).toMatch(/blocked on shop\.test/);
  });

  it('uses the URL the tool targets (navigate) instead of the current tab', async () => {
    const d = deps({ 'shop.test': 'auto' });
    expect(await authorize(d, tool('write', 'https://other.test/login'), {}, ctx)).toEqual({}); // it leaves the tab's site: none to check
    expect(d.confirm).toHaveBeenCalledWith(expect.objectContaining({ host: 'other.test' }));
  });
});

describe('authorize calls on another tab', () => {
  const onTab = (args: unknown) => (args as { tabId?: number }).tabId;

  it('judges a write tool by the site of the tab it targets, not the panel\'s', async () => {
    const d = deps({ 'shop.test': 'auto' });
    // The site it was allowed on goes with the call, to be checked again right before it acts.
    expect(await authorize(d, tool('write', undefined, onTab), { tabId: 2 }, ctx)).toEqual({ approvedHost: 'mail.test' });
    expect(d.confirm).toHaveBeenCalledWith(expect.objectContaining({ host: 'mail.test' }));
  });

  it('a read tool on the current tab never asks', async () => {
    const d = deps();
    expect(await authorize(d, tool('read', undefined, onTab), { tabId: 1 }, ctx)).toEqual({});
    expect(await authorize(d, tool('read', undefined, onTab), {}, ctx)).toEqual({});
    expect(d.confirm).not.toHaveBeenCalled();
  });

  it('a read tool on another tab asks, with that tab\'s host', async () => {
    const d = deps();
    expect(await authorize(d, tool('read', undefined, onTab), { tabId: 2 }, ctx)).toEqual({});
    expect(d.confirm).toHaveBeenCalledWith(expect.objectContaining({ host: 'mail.test' }));
    expect(await authorize(deps({}, 'deny'), tool('read', undefined, onTab), { tabId: 2 }, ctx)).toEqual({ refused: 'the user denied this action' });
  });

  // Allowing a read never lets the agent act on the site: no policy is kept, whatever the card answers.
  it('a read allowed on another tab is that call alone: the card offers no site policy, and none is kept', async () => {
    for (const decision of ['allow', 'session', 'always'] as Decision[]) {
      const d = deps({}, decision);
      const seen: CallSeen = {};
      expect(await authorize(d, tool('read', undefined, onTab), { tabId: 2 }, ctx, seen), decision).toEqual({});
      expect(d.confirm, decision).toHaveBeenCalledWith(expect.objectContaining({ host: 'mail.test', once: true }));
      expect(d.setPolicy, decision).not.toHaveBeenCalled();
      expect(seen.asked, decision).toBe('allow');
    }
  });

  it('a write on another tab still offers the site policy, and keeps the one chosen', async () => {
    const d = deps({}, 'always');
    await authorize(d, tool('write', undefined, onTab), { tabId: 2 }, ctx);
    expect(d.confirm.mock.calls[0]![0]).not.toHaveProperty('once');
    expect(d.setPolicy).toHaveBeenCalledWith('mail.test', 'auto', 'site');
  });

  it('a read on another tab runs without asking when its site is auto or read-only', async () => {
    for (const policy of ['auto', 'read-only'] as SitePolicy[]) {
      const d = deps({ 'mail.test': policy });
      expect(await authorize(d, tool('read', undefined, onTab), { tabId: 2 }, ctx)).toEqual({});
      expect(d.confirm).not.toHaveBeenCalled();
    }
  });
});

describe('authorize with "read freely"', () => {
  const onTab = (args: unknown) => (args as { tabId?: number }).tabId;

  it('the card of a read on another tab offers it, and choosing it sets the site to read freely', async () => {
    const d = deps({}, 'reads');
    const seen: CallSeen = {};
    expect(await authorize(d, tool('read', undefined, onTab), { tabId: 2 }, ctx, seen)).toEqual({});
    expect(d.confirm).toHaveBeenCalledWith(expect.objectContaining({ host: 'mail.test', once: true, reads: true }));
    expect(d.setPolicy).toHaveBeenCalledWith('mail.test', 'read-freely', 'site');
    expect(seen.asked).toBe('reads');
  });

  it('with it, a read on another tab does not ask', async () => {
    const d = deps({ 'mail.test': 'read-freely' });
    expect(await authorize(d, tool('read', undefined, onTab), { tabId: 2 }, ctx)).toEqual({});
    expect(await authorize(d, tool('read', undefined, onTab), { tabId: 2 }, ctx)).toEqual({});
    expect(d.confirm).not.toHaveBeenCalled();
  });

  it('with it, a write still asks, offering the site policies as under "ask"', async () => {
    for (const tabId of [2, 1]) {
      const d = deps({ 'mail.test': 'read-freely', 'shop.test': 'read-freely' }, 'always');
      const host = tabId === 2 ? 'mail.test' : 'shop.test';
      expect(await authorize(d, tool('write', undefined, onTab), { tabId }, ctx)).toEqual({ approvedHost: host });
      const asked = d.confirm.mock.calls[0]![0];
      expect(asked).toMatchObject({ host });
      expect(asked).not.toHaveProperty('once');
      expect(asked).not.toHaveProperty('reads');
      expect(d.setPolicy).toHaveBeenCalledWith(host, 'auto', 'site');
    }
  });

  it('is not offered, nor kept if answered, where the card is not of a read on another tab', async () => {
    // A write's card: "reads" is only this call.
    const write = deps({}, 'reads');
    await authorize(write, tool('write'), {}, ctx);
    expect(write.confirm.mock.calls[0]![0]).not.toHaveProperty('reads');
    expect(write.setPolicy).not.toHaveBeenCalled();
    // A read confirmed every time keeps asking, under read freely too, with no site policy to offer.
    const each: Tool = { ...tool('read', undefined, onTab), asksEachTime: true };
    const d = deps({ 'mail.test': 'read-freely' }, 'reads');
    await authorize(d, each, { tabId: 2 }, ctx);
    expect(d.confirm).toHaveBeenCalledWith(expect.not.objectContaining({ reads: true }));
    expect(d.setPolicy).not.toHaveBeenCalled();
    // A tool that always asks: no host, no policy.
    const always: Tool = { ...tool('read', undefined, onTab), alwaysAsk: true };
    const a = deps({ 'mail.test': 'read-freely' }, 'reads');
    await authorize(a, always, { tabId: 2 }, ctx);
    expect(a.confirm).toHaveBeenCalledWith(expect.objectContaining({ host: '' }));
    expect(a.setPolicy).not.toHaveBeenCalled();
  });

  it('does not reach a site\'s plain http pages, as "auto" does not', async () => {
    const d = deps({ 'shop.test': 'read-freely' });
    await authorize(d, tool('read', undefined, onTab), { tabId: 3 }, ctx);
    expect(d.confirm).toHaveBeenCalledWith(expect.objectContaining({ host: 'shop.test' }));
  });

  it('holds an agent to its sites all the same', async () => {
    const d = { ...deps({ 'mail.test': 'read-freely' }), agent: { name: 'Shop', allows: (host: string) => host === 'shop.test' } };
    expect(await authorize(d, tool('read', undefined, onTab), { tabId: 2 }, ctx)).toMatchObject({ refused: expect.any(String) });
    expect(d.confirm).not.toHaveBeenCalled();
  });

  it('leaves the other levels as they were', async () => {
    // ask: a read on another tab asks; auto and read-only: it runs; writes: ask, act, refused.
    const ask = deps();
    await authorize(ask, tool('read', undefined, onTab), { tabId: 2 }, ctx);
    expect(ask.confirm).toHaveBeenCalledTimes(1);
    const auto = deps({ 'mail.test': 'auto' });
    expect(await authorize(auto, tool('write', undefined, onTab), { tabId: 2 }, ctx)).toEqual({ approvedHost: 'mail.test' });
    expect(auto.confirm).not.toHaveBeenCalled();
    expect(await authorize(deps({ 'mail.test': 'read-only' }), tool('write', undefined, onTab), { tabId: 2 }, ctx)).toMatchObject({ refused: expect.any(String) });
    const asked = deps({}, 'session');
    await authorize(asked, tool('write', undefined, onTab), { tabId: 2 }, ctx);
    expect(asked.setPolicy).toHaveBeenCalledWith('mail.test', 'auto', 'conversation');
  });
});

describe('authorize on plain http', () => {
  it("does not act without asking on a site's http pages, though its policy is auto", async () => {
    const d = deps({ 'shop.test': 'auto' });
    expect(await authorize(d, tool('write'), {}, { ...ctx, tabId: 3 })).toEqual({ approvedHost: 'shop.test' });
    expect(d.confirm).toHaveBeenCalledWith(expect.objectContaining({ host: 'shop.test' }));
    const opened = deps({ 'shop.test': 'auto' });
    await authorize(opened, tool('write', 'http://shop.test/cart'), {}, ctx);
    expect(opened.confirm).toHaveBeenCalled();
  });

  it('keeps auto on https, and on http on this machine', async () => {
    for (const tabId of [1, 4, 5]) {
      const d = deps({ 'shop.test': 'auto', 'localhost:8080': 'auto', '127.0.0.1': 'auto' });
      await authorize(d, tool('write'), {}, { ...ctx, tabId });
      expect(d.confirm).not.toHaveBeenCalled();
    }
  });

  it('still refuses writes on a read-only site', async () => {
    expect(await authorize(deps({ 'shop.test': 'read-only' }), tool('write'), {}, { ...ctx, tabId: 3 })).toMatchObject({ refused: expect.any(String) });
  });
});

describe('authorize read tools that ask for some calls', () => {
  const readFull: Tool = { ...tool('read'), name: 'history.read', alwaysAsk: (args) => (args as { full?: boolean }).full === true, describe: async () => ({ summary: 'Read a conversation in full' }) };

  it('confirms those calls without a host, whatever the site policy, and lets the others through', async () => {
    const d = deps({ 'shop.test': 'auto' });
    expect(await authorize(d, readFull, { full: true }, ctx)).toEqual({});
    expect(d.confirm).toHaveBeenCalledWith({ tool: 'history.read', summary: 'Read a conversation in full', host: '' });
    expect(await authorize(deps({}, 'deny'), readFull, { full: true }, ctx)).toEqual({ refused: 'the user denied this action' });
    const quiet = deps();
    expect(await authorize(quiet, readFull, { id: 'x' }, ctx)).toEqual({});
    expect(quiet.confirm).not.toHaveBeenCalled();
  });
});

describe('authorize tools that always ask', () => {
  const saveSkill: Tool = { ...tool('write'), name: 'skills.save', alwaysAsk: true, describe: async () => ({ summary: 'Save the skill "x"' }) };

  it('asks whatever the site policy, without a host (so no "always on this site")', async () => {
    for (const policy of ['auto', 'read-only'] as SitePolicy[]) {
      const d = deps({ 'shop.test': policy });
      expect(await authorize(d, saveSkill, {}, ctx)).toEqual({});
      expect(d.confirm).toHaveBeenCalledWith({ tool: 'skills.save', summary: 'Save the skill "x"', host: '' });
      expect(d.setPolicy).not.toHaveBeenCalled();
    }
    expect(await authorize(deps({ 'shop.test': 'auto' }, 'deny'), saveSkill, {}, ctx)).toEqual({ refused: 'the user denied this action' });
  });
});

describe('authorize a save the user edited', () => {
  const details = [{ label: 'Description', value: 'Old', edit: { field: 'description', value: 'Old' } }, { label: 'Pinned', value: 'No' }];
  const withEdits = vi.fn(async (args: unknown, edits: Record<string, string>) => {
    if (edits.description === '') throw new Error('Not saved:\n- Give a description.');
    return { ...(args as object), ...edits };
  });
  const save: Tool = { ...tool('write'), name: 'skills.save', alwaysAsk: true, describe: async () => ({ summary: 'Save the skill "x"', details }), withEdits };
  const answering = (...answers: Answer[]) => {
    const d = deps();
    answers.forEach((a) => d.confirm.mockResolvedValueOnce(a as never));
    return d;
  };

  it('runs with the edited arguments, and says what changed', async () => {
    const d = answering({ decision: 'allow', edits: { description: 'New', pinned: 'Yes' } });
    expect(await authorize(d, save, { name: 'x', description: 'Old' }, ctx)).toEqual({ args: { name: 'x', description: 'New' }, edited: [{ label: 'Description', diff: '− Old\n+ New' }] });
    expect(withEdits).toHaveBeenLastCalledWith({ name: 'x', description: 'Old' }, { description: 'New' }, ctx);
  });

  it('ignores values left as proposed, and the edits of a denial', async () => {
    expect(await authorize(answering({ decision: 'allow', edits: { description: 'Old' } }), save, {}, ctx)).toEqual({});
    expect(await authorize(answering({ decision: 'deny', edits: { description: 'New' } }), save, {}, ctx)).toEqual({ refused: 'the user denied this action' });
  });

  it('asks again, saying why, with their values, when the edited one cannot be saved', async () => {
    const d = answering({ decision: 'allow', edits: { description: '' } }, { decision: 'allow', edits: { description: 'Fixed' } });
    expect(await authorize(d, save, {}, ctx)).toMatchObject({ args: { description: 'Fixed' } });
    expect(d.confirm).toHaveBeenNthCalledWith(2, { tool: 'skills.save', summary: 'Save the skill "x"', details, host: '', problem: 'Not saved:\n- Give a description.', edited: { description: '' } });
  });
});

describe('what a conversation kept, read by an agent held to its sites', () => {
  it('is read with no tab, on no site: a cut result read on, the session references', async () => {
    const { readMoreTool } = await import('../src/tools/read-more');
    const { sessionTools } = await import('../src/tools/session-tools');
    const held = { ...deps(), agent: { name: 'jira', allows: async () => false } };
    for (const t of [readMoreTool(), ...sessionTools()]) {
      // Allowed, with the agent's sites for a tool that shows what is open on others (browser.list_tabs).
      expect(await authorize(held, t, {}, { ...ctx, tabId: undefined })).toEqual({ onlySites: held.agent.allows });
    }
    // Browser, held to no site, gets none.
    expect(await authorize(deps(), readMoreTool(), {}, { ...ctx, tabId: undefined })).toEqual({});
    // A tool of a page is still refused there.
    // With no tab at all it is told so; on a page that is not its own, that the site is not its own.
    expect((await authorize(held, tool('read'), {}, { ...ctx, tabId: undefined })).refused).toBe(text('error.no_active_tab'));
    expect((await authorize(held, tool('read'), {}, ctx)).refused).toContain('jira');
  });
});
