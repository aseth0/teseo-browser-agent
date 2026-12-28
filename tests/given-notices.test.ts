// What a chat is given to send by itself (sidepanel/given): outside the Agents Panel, the notices of the
// agents it started in the background, in order; dropped when another conversation is opened.
import { beforeEach, describe, expect, it } from 'vitest';
import { changed, dropNotices, given, givenNotice, isNoticeState, subscribe } from '../src/entrypoints/sidepanel/given';
import { noticeFor } from '../src/manager/notices';

beforeEach(() => {
  given.queue = [];
});

describe('the notices a chat is given', () => {
  it('queues each in order, marked as a notice of an agent started in the background, and tells who listens', () => {
    let told = 0;
    const off = subscribe(() => void told++);
    givenNotice({ text: 'A', shown: 'a', state: 'done', conversation: 'c9' });
    givenNotice({ text: 'B', shown: 'b', state: 'failed' });
    off();
    expect(given.queue).toEqual([{ text: 'A', shown: 'a', state: 'done', conversation: 'c9', notice: true, aside: true }, { text: 'B', shown: 'b', state: 'failed', notice: true, aside: true }]);
    expect(told).toBe(2);
  });
  it('another conversation drops them, not what the Agents Panel gave the chat', () => {
    given.queue = [{ text: 'task', shown: 'task' }];
    givenNotice({ text: 'A', shown: 'a', state: 'done' });
    dropNotices();
    expect(given.queue).toEqual([{ text: 'task', shown: 'task' }]);
    const before = given.version;
    dropNotices();
    changed();
    expect(given.version).toBe(before + 1); // nothing to drop: no one told by it
  });
  it('only what a notice tells colours its line', () => {
    expect((['done', 'failed', 'waiting', 'working', 'stopped'] as const).filter(isNoticeState)).toEqual(['done', 'failed', 'waiting']);
  });
});

describe('the notice of an agent started in a chat', () => {
  const row = { row: 'r1', agent: 'Worker', conversation: 'c9' };
  it('says a card is answered in the chat, not in a row', () => {
    expect(noticeFor({ ...row, state: 'waiting' }, 'Book the room', true)).toEqual({
      text: 'The agent "Worker" (row r1, conversation c9) is waiting for the user (a card to answer in this chat, or its step limit reached).',
      shown: 'Worker · Book the room is waiting for you',
      notice: true,
    });
    expect(noticeFor({ row: 'r1', agent: 'Worker', state: 'waiting' }, undefined, true).text).toBe('The agent "Worker" (row r1) is waiting for the user (a card to answer in this chat, or its step limit reached).');
  });
  it('is the Agents Panel\'s when it finished or failed', () => {
    expect(noticeFor({ ...row, state: 'done' }, 'Compare', true)).toEqual(noticeFor({ ...row, state: 'done' }, 'Compare'));
    expect(noticeFor({ ...row, state: 'failed' }, 'Compare', true).text).toContain('stopped with an error');
  });
});
