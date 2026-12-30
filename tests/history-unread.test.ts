import { describe, expect, it } from 'vitest';
import { asRead, asUnread, noticeHappening, scriptHappening, turnHappening, unreadOf, watchHappening, withHappening, type Happening } from '../src/history/unread';
import type { Message } from '../src/core/types';

// Whether a saved conversation is unread, and what happened in it since it was last on screen.
const user = (text: string): Message => ({ role: 'user', parts: [{ type: 'text', text }] });
const answer = (text: string, more: Partial<Message> = {}): Message => ({ role: 'assistant', parts: [{ type: 'text', text }], ...more });
const happened = (at: number, kind: Happening['kind'] = 'answer', text = 'Two are late.'): Happening => ({ at, kind, text });

describe('a conversation is unread', () => {
  it('never, while nothing is known of it (one saved by a build before this)', () => {
    expect(unreadOf(undefined)).toBeUndefined();
    expect(unreadOf({ readAt: 5 })).toBeUndefined();
  });

  it('once something happens while it is not on screen, saying what', () => {
    expect(unreadOf(withHappening({ readAt: 5 }, happened(10)))).toEqual({ text: 'Two are late.', failed: false });
    expect(unreadOf(withHappening(undefined, happened(10, 'failed', 'No answer: 500')))).toEqual({ text: 'No answer: 500', failed: true });
  });

  it('not when it happens on screen, nor once it was on screen since', () => {
    expect(unreadOf(withHappening(undefined, happened(10), true))).toBeUndefined();
    expect(unreadOf(asRead(withHappening(undefined, happened(10)), 11))).toBeUndefined();
    // The clock went back, or the same moment: what was on screen was read all the same.
    expect(unreadOf(asRead(withHappening(undefined, happened(10)), 9))).toBeUndefined();
  });

  it('not for something from before it was last on screen, told late', () => {
    const read = withHappening(undefined, happened(20, 'answer', 'New'), true);
    expect(withHappening(read, happened(15, 'answer', 'Old'))).toEqual(read);
  });

  it('when marked by hand, until it is read, with what last happened in it if known', () => {
    expect(unreadOf(asUnread(undefined))).toEqual({ failed: false });
    const marked = asUnread(withHappening(undefined, happened(10), true));
    expect(unreadOf(marked)).toEqual({ text: 'Two are late.', failed: false });
    expect(unreadOf(asRead(marked, 30))).toBeUndefined();
  });

  it('and stays as it was when read again: nothing to write', () => {
    const read = asRead(withHappening(undefined, happened(10)), 11);
    expect(asRead(read, 50)).toBe(read);
  });
});

describe('what happened', () => {
  it('keeps the task or the watch that ended over the answer it woke, and a failure over both', () => {
    const ended = withHappening(undefined, happened(10, 'watch', 'The watch ended: time is up'));
    const answered = withHappening(ended, happened(20, 'answer', 'The export is ready.'));
    expect(answered.last).toEqual(happened(20, 'watch', 'The watch ended: time is up'));
    expect(withHappening(answered, happened(30, 'failed', 'No answer')).last).toEqual(happened(30, 'failed', 'No answer'));
    // Once read, the next answer is its own news.
    expect(withHappening(asRead(ended, 11), happened(20, 'answer', 'Next.')).last!.text).toBe('Next.');
  });

  it('is what the model notified, kept over the answer that follows', () => {
    expect(noticeHappening({ title: 'Export ready', message: 'It has 12 rows.' }, '', 5)).toEqual(happened(5, 'notice', 'Export ready: It has 12 rows.'));
    expect(noticeHappening({ title: 'Export ready' }, '2 more', 5).text).toBe('Export ready · 2 more');
    const told = withHappening(undefined, happened(10, 'notice', 'Export ready'));
    expect(withHappening(told, happened(20, 'answer', 'I told you.')).last).toEqual(happened(20, 'notice', 'Export ready'));
  });

  it("is the beginning of the turn's answer, on one line and without its Markdown", () => {
    expect(turnHappening([user('Hi'), answer('## Result\n\n**Two** of `three` are [late](https://example.com/a).')], '', 7)).toEqual(happened(7, 'answer', 'Result Two of three are late.'));
    const long = turnHappening([user('Hi'), answer('word '.repeat(100))], '', 7)!.text;
    expect(long.length).toBeLessThanOrEqual(160);
    expect(long.endsWith('…')).toBe(true);
  });

  it("is not an older turn's answer when this one said nothing", () => {
    expect(turnHappening([user('Hi'), answer('Old'), user('Again')], '', 7)).toEqual(happened(7, 'answer', ''));
  });

  it('is why the turn failed; and nothing when the user stopped it', () => {
    expect(turnHappening([user('Hi'), answer('Hal', { stopped: true })], 'HTTP 500\nserver error', 7)).toEqual(happened(7, 'failed', 'HTTP 500 server error'));
    expect(turnHappening([user('Hi'), answer('Hal', { stopped: true })], '', 7)).toBeUndefined();
  });

  it('is how a script ended, or what it woke the chat with; not that it was stopped', () => {
    expect(scriptHappening({ tool: 'orders.review', state: 'done' }, 7)).toEqual(happened(7, 'script', 'The script orders.review ended'));
    expect(scriptHappening({ tool: 'orders.review', state: 'failed', error: 'No orders' }, 7)!.text).toBe('The script orders.review failed: No orders');
    expect(scriptHappening({ tool: 'orders.review', state: 'cut' }, 7)!.text).toBe('The script orders.review was cut short');
    expect(scriptHappening({ tool: 'orders.review', state: 'running' }, 7, 'Order 7 is late')!.text).toBe('The script orders.review: Order 7 is late');
    expect(scriptHappening({ tool: 'orders.review', state: 'stopped' }, 7)).toBeUndefined();
  });

  it('is how a watch ended, on one line', () => {
    expect(watchHappening('the tab was closed', 7)).toEqual(happened(7, 'watch', 'The watch ended: the tab was closed'));
    expect(watchHappening('"In\nstock"', 7, true).text).toBe('The watch saw a change: "In stock"');
  });
});
