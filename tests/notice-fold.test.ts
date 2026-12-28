// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Message } from '../src/core/types';
import { fakeBrowser, fakeStorage } from './fakes/browser';

// The line a chat shows for a notice of an agent it started: folded, and opened it shows that agent's
// last answer, read from its saved conversation.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const storage = fakeStorage();
vi.mock('wxt/browser', () => ({ browser: fakeBrowser(storage) }));

const { ChatHistory } = await import('../src/ui/ChatMessages');
const { saveConversation } = await import('../src/history/store');

const notice = (noticeOf?: string): Message => ({
  role: 'user',
  parts: [{ type: 'text', text: 'The agent "Worker" has finished.', shown: 'Worker · Compare the prices answered', from: 'panel', noticeState: 'done', ...(noticeOf && { noticeOf }) }],
});

async function shown(message: Message): Promise<HTMLElement> {
  const box = document.createElement('div');
  await act(async () => createRoot(box).render(createElement(ChatHistory, { history: [message], results: new Map(), running: false, format: 'markdown' })));
  return box;
}

beforeEach(() => storage.reset());

describe("a started agent's notice in the chat", () => {
  it('is a fold: opened, it shows what that agent last answered', async () => {
    await saveConversation({ id: 'conv-1', createdAt: 1, updatedAt: 1, history: [
      { role: 'user', parts: [{ type: 'text', text: 'Compare the prices' }] },
      { role: 'assistant', parts: [{ type: 'text', text: 'The blue one is cheaper.' }] },
    ] });
    const box = await shown(notice('conv-1'));
    const fold = box.querySelector<HTMLDetailsElement>('details.msg-event')!;
    expect(fold.open).toBe(false);
    expect(fold.querySelector('summary')!.textContent).toContain('↳ Worker · Compare the prices answered');
    await act(async () => {
      fold.open = true;
      fold.dispatchEvent(new Event('toggle'));
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(fold.querySelector('.msg-event-answer')!.textContent).toBe('The blue one is cheaper.');
  });

  it('is a line alone when its conversation is not saved', async () => {
    const box = await shown(notice());
    expect(box.querySelector('details.msg-event')).toBeNull();
    expect(box.querySelector('div.msg-event')!.textContent).toContain('↳ Worker · Compare the prices answered');
  });
});
