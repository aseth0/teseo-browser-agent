// scheduled.list and scheduled.create, and a task that runs once.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser, fakeSecretDb, fakeStorage } from './fakes/browser';
import type { ToolContext } from '../src/core/types';
import type { ScheduledTask } from '../src/scheduled/types';

const storage = fakeStorage();
const secrets = fakeSecretDb();
vi.mock('../src/storage/secret-db', () => secrets);
vi.mock('wxt/browser', () => ({ browser: fakeBrowser(storage) }));
const { scheduledTools, whenFrom, SCHEDULED_CREATE, SCHEDULED_LIST } = await import('../src/scheduled/model-tools');
const { taskStore, putRun, changeState, stopLeftRuns, loadRuns } = await import('../src/scheduled/store');
const { nextRunAt, oncePast, taskProblems, whenText } = await import('../src/scheduled/schedule');
const { agentStore } = await import('../src/agents/profiles');

beforeEach(() => {
  storage.reset();
  secrets.data.clear();
});

// Local times, away from a change of summer time: March 2026, the 2nd a Monday.
const at = (day: number, h: number, m = 0) => new Date(2026, 2, day, h, m).getTime();
const ctx = { settings: {}, conversationId: 'c1' } as unknown as ToolContext;
const tools = () => Object.fromEntries(scheduledTools().map((t) => [t.name, t]));

describe('a task that runs once', () => {
  it('runs at its date and time, and not again', () => {
    const once = { kind: 'once' as const, at: '2026-03-03T09:30' };
    expect(nextRunAt(once, at(2, 10))).toBe(at(3, 9, 30));
    expect(nextRunAt(once, at(3, 9, 30))).toBeUndefined();
    expect(whenText(once)).toBe('Once, on 2026-03-03 at 09:30');
    expect(oncePast(once, at(3, 10))).toBe(true);
    expect(oncePast(once, at(3, 9))).toBe(false);
  });
  it('needs a real date and time', () => {
    const task = { name: 'x', check: { kind: 'none' as const }, then: { kind: 'tell' as const } };
    expect(taskProblems({ ...task, when: { kind: 'once', at: '2026-02-30T09:00' } })).toEqual(['The date and time are YYYY-MM-DDTHH:MM, on a real day.']);
    expect(taskProblems({ ...task, when: { kind: 'once', at: '2026-03-03T09:00' } })).toEqual([]);
  });
  it('a When this version does not know reads as such, and never runs', () => {
    const later = { kind: 'lunar', phase: 'full' } as unknown as ScheduledTask['when'];
    expect(whenText(later)).toBe('At a time this version does not know');
    expect(nextRunAt(later, at(2, 10))).toBeUndefined();
  });
});

describe('when, as the model gives it', () => {
  it('one of at, in_minutes, cron or start; or, edited on the card, a text', () => {
    expect(whenFrom({ at: '2026-03-03T09:30' }, at(2, 10))).toEqual({ when: { kind: 'once', at: '2026-03-03T09:30' } });
    expect(whenFrom({ in_minutes: 30 }, at(2, 10, 0))).toEqual({ when: { kind: 'once', at: '2026-03-02T10:30' } });
    expect(whenFrom({ cron: '0 9 * * 1-5' }, at(2, 10))).toEqual({ when: { kind: 'cron', cron: '0 9 * * 1-5' } });
    expect(whenFrom({ start: true }, at(2, 10))).toEqual({ when: { kind: 'start' } });
    expect(whenFrom({ cron: '0 9 * * *', edited: 'start' }, at(2, 10))).toEqual({ when: { kind: 'start' } });
    expect(whenFrom({ edited: '2026-03-04 08:00' }, at(2, 10))).toEqual({ when: { kind: 'once', at: '2026-03-04T08:00' } });
  });
  it('refuses a time past, a line too often, and two at once', () => {
    expect(whenFrom({ at: '2026-03-02T09:00' }, at(2, 10)).problem).toBe('2026-03-02T09:00 has passed (it is now 2026-03-02T10:00): choose a later time.');
    expect(whenFrom({ cron: '* * * * *' }, at(2, 10)).problem).toMatch(/more often than once every 5 minutes/);
    expect(whenFrom({ at: '2026-03-03T09:00', cron: '0 9 * * *' }, at(2, 10)).problem).toBe('when takes one of at, in_minutes, cron or start.');
    expect(whenFrom({ in_minutes: 0 }, at(2, 10)).problem).toBe('in_minutes is 1 at least.');
  });
});

describe('scheduled.create', () => {
  it('is confirmed every time, its card editable, and the task its agent asks before acting', async () => {
    const create = tools()[SCHEDULED_CREATE]!;
    expect(create.effect).toBe('write');
    expect(create.alwaysAsk).toBe(true);
    const args = { name: 'Remind me', when: { in_minutes: 60 }, then: 'agent', message: 'Check the order status.' };
    const card = await create.describe!(args, ctx);
    expect(card.summary).toBe('Schedule the task "Remind me"');
    expect(card.details?.filter((d) => d.edit).map((d) => d.edit!.field)).toEqual(['name', 'when.edited', 'message', 'agent']);
    // Changed on the card: when, and the message.
    const edited = await create.withEdits!(args, { 'when.edited': '0 9 * * 1-5', message: 'Check it again.' }, ctx);
    const reply = await create.run(edited, ctx);
    const [task] = await taskStore.load();
    expect(task).toMatchObject({ name: 'Remind me', enabled: true, createdBy: 'model', when: { kind: 'cron', cron: '0 9 * * 1-5' }, check: { kind: 'none' }, then: { kind: 'agent', message: 'Check it again.', mode: 'ask' } });
    expect(reply.type === 'text' && reply.text).toMatch(new RegExp(`^Scheduled "Remind me" \\(id ${task!.id}\\): At 09:00, Monday to Friday\\. Next run: \\d{4}-\\d\\d-\\d\\d 09:00\\. It runs only while the browser is open`));
  });
  it('refuses before asking what cannot be scheduled', async () => {
    const create = tools()[SCHEDULED_CREATE]!;
    await expect(create.describe!({ name: '', when: { at: '2020-01-01T09:00' }, then: 'agent' }, ctx)).rejects.toThrow(/Give the task a name\.[\s\S]*has passed[\s\S]*needs a message/);
    await expect(create.describe!({ name: 'x', when: { start: true }, then: 'agent', message: 'go', agent: 'Nobody' }, ctx)).rejects.toThrow('No agent is named "Nobody". Agents: Browser.');
  });
  it('a tell task, with an agent named', async () => {
    await agentStore.save({ id: 'shop', enabled: true, name: 'Shopper', description: '', instructions: '', tools: [], skills: [], templates: [], sites: {} } as never);
    const create = tools()[SCHEDULED_CREATE]!;
    await create.run({ name: 'Ping', when: { start: true }, then: 'tell' }, ctx);
    await create.run({ name: 'Shop', when: { start: true }, then: 'agent', message: 'Look', agent: 'shopper' }, ctx);
    const [ping, shop] = await taskStore.load();
    expect(ping!.then).toEqual({ kind: 'tell' });
    expect(shop!.then).toMatchObject({ kind: 'agent', agentId: 'shop', mode: 'ask' });
  });
});

describe('scheduled.list', () => {
  it('each task in a line; with id, its last runs', async () => {
    const list = tools()[SCHEDULED_LIST]!;
    expect(list.effect).toBe('read');
    expect(await list.run({}, ctx)).toMatchObject({ text: 'The user has no scheduled tasks.' });
    const task: ScheduledTask = { id: 't1', enabled: true, name: 'Desk price', when: { kind: 'cron', cron: '0 9 * * 1-5' }, check: { kind: 'none' }, then: { kind: 'agent', message: 'Is it cheaper?', mode: 'ask' }, createdAt: 0 };
    await taskStore.save(task);
    await changeState('t1', (s) => ({ ...s, nextAt: new Date(2099, 0, 5, 9, 0).getTime() }));
    await putRun('t1', { id: 'r1', at: at(2, 9), trigger: 'timer', outcome: 'done', before: 'a', after: 'b' });
    const all = await list.run({}, ctx);
    expect(all).toMatchObject({ text: "The user's scheduled tasks (1):\n- t1 · Desk price · on · when: At 09:00, Monday to Friday · does: wakes Browser with: \"Is it cheaper?\" · next run: 2099-01-05 09:00 · last run: 2026-03-02 09:00, done" });
    const one = await list.run({ id: 't1' }, ctx);
    expect(one.type === 'text' && one.text.split('\n').slice(1)).toEqual(['Its last runs, newest first:', '- 2026-03-02 09:00: done, changed']);
    expect(await list.run({ id: 'nope' }, ctx)).toMatchObject({ isError: true });
  });
});

describe('runs a gone worker left going', () => {
  it('are stopped, saying why; the others stay', async () => {
    await putRun('t', { id: 'done', at: 1, trigger: 'timer', outcome: 'done' });
    await putRun('t', { id: 'busy', at: 2, trigger: 'timer', outcome: 'working' });
    await putRun('u', { id: 'asks', at: 3, trigger: 'now', outcome: 'waiting' });
    expect(await stopLeftRuns('gone')).toBe(2);
    const runs = await loadRuns();
    expect(runs.t!.map((r) => r.outcome)).toEqual(['stopped', 'done']);
    expect(runs.u![0]).toMatchObject({ outcome: 'stopped', error: 'gone' });
    expect(await stopLeftRuns('gone')).toBe(0);
  });
});
