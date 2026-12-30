// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { ConfirmationCards, opensUnfolded } from '../src/entrypoints/sidepanel/ConfirmCards';
import type { ActionDetail } from '../src/core/types';

// The card of an action to allow: one line for a plain action on a site, unfolded when there is something to read.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} disconnect() {} unobserve() {} } as unknown as typeof ResizeObserver;

const ELEMENT: ActionDetail = { label: 'Element', value: 'button#refund' };

function mount(confirmation: { tool?: string; summary: string; host: string; once?: true; details?: ActionDetail[] }) {
  const host = document.createElement('div');
  document.body.append(host);
  const respond = vi.fn();
  act(() => createRoot(host).render(createElement(ConfirmationCards, { agent: { confirmations: [{ kind: 'action', id: 'c', ...confirmation }], respond, respondAccess: vi.fn(), respondUser: vi.fn() } as never })));
  const button = (text: string) => [...host.querySelectorAll('button')].find((b) => b.textContent === text);
  return { host, respond, button, click: (text: string) => act(() => button(text)!.click()) };
}

describe("an action's card", () => {
  it('is one line for a plain action on a site: the tool, what it does, where; More unfolds its fields and the comment', () => {
    const card = mount({ tool: 'browser__click', summary: 'Click "Refund"', host: 'shop.example.com', details: [ELEMENT] });
    expect(card.host.querySelector('.confirm-head')!.textContent).toBe('browser.clickClick "Refund" · shop.example.comMore');
    expect(card.host.querySelector('dl')).toBeNull();
    expect(card.host.querySelector('[aria-label="Comment for the model"]')).toBeNull();
    card.click('More');
    expect([...card.host.querySelectorAll('dt')].map((d) => d.textContent)).toEqual(['Element']);
    expect(card.host.querySelector('[aria-label="Comment for the model"]')).not.toBeNull();
    card.click('Less');
    expect(card.host.querySelector('dl')).toBeNull();
    // Allowed once from Allow; the answers that last, behind On this site ▾; Deny last, in red.
    card.click('Allow');
    expect(card.respond).toHaveBeenCalledWith('c', 'allow', '', undefined);
    expect([...card.host.querySelectorAll('.row > button, .row > .split-button > button')].map((b) => b.textContent)).toEqual(['Allow', 'On this site ▾', 'Deny']);
    expect(card.host.querySelector('.split-button > button')!.getAttribute('title')).toBe('Allow on shop.example.com');
    expect(card.host.querySelector('.confirm-deny')!.classList.contains('danger')).toBe(true);
  });

  // In a narrow panel the folded text is cut to a few lines (ui/style.css, .confirm-head.folded): More must show it whole.
  it('is marked folded until More, so that only then a long text may be cut', () => {
    const card = mount({ tool: 'browser__navigate', summary: 'Open https://maps.example.com/dir/1', host: 'maps.example.com' });
    const folded = () => card.host.querySelector('.confirm-head')!.classList.contains('folded');
    expect(folded()).toBe(true);
    card.click('More');
    expect(folded()).toBe(false);
    card.click('Less');
    expect(folded()).toBe(true);
  });

  it('a read on another tab is allowed for that call alone: no site policy to choose on its card', () => {
    const card = mount({ tool: 'browser__get_page_text', summary: 'Read another tab with browser.get_page_text', host: 'mail.example.com', once: true });
    expect([...card.host.querySelectorAll('.row > button, .row > .split-button > button')].map((b) => b.textContent)).toEqual(['Allow', 'Deny']);
    card.click('Allow');
    expect(card.respond).toHaveBeenCalledWith('c', 'allow', '', undefined);
  });

  it('shows unfolded what should be read first', () => {
    const plain = { host: 'shop.example.com', details: [ELEMENT] };
    expect(opensUnfolded(plain)).toBe(false);
    expect(opensUnfolded({ ...plain, host: '' })).toBe(true); // not a site's action: confirmed every time
    expect(opensUnfolded({ ...plain, problem: 'Not saved' })).toBe(true);
    expect(opensUnfolded({ ...plain, details: [{ label: 'Script', value: 'x', code: true }] })).toBe(true);
    expect(opensUnfolded({ ...plain, details: [{ label: 'Changes', value: '+ a', diff: true }] })).toBe(true);
    expect(opensUnfolded({ ...plain, details: [{ label: 'Text', value: 'a\nb' }] })).toBe(true);
    expect(opensUnfolded({ ...plain, details: [{ label: 'Text', value: 'x'.repeat(81) }] })).toBe(true);
    expect(opensUnfolded({ ...plain, details: [{ label: 'Name', value: 'n', edit: { field: 'name', value: 'n' } }] })).toBe(true);
    expect(opensUnfolded({ ...plain, details: [{ label: 'text', value: 'hi', edit: { field: 'text', value: 'hi', kind: 'text' } }] })).toBe(true);
    const card = mount({ summary: 'Save the skill "x"', host: '', details: [ELEMENT] });
    expect(card.host.querySelector('dl')).not.toBeNull();
    expect(card.button('Less')).toBeDefined();
  });
});
