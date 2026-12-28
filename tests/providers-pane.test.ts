// @vitest-environment jsdom
import { act, createElement, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import type { ProviderConfig, Settings } from '../src/storage/settings';

// Settings → Providers: the pane shows the provider picked, nothing of the one before; the context
// window is kept only as a whole number of tokens.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock('wxt/browser', async () => (await import('./fakes/browser')).inertBrowser());
vi.mock('../src/ui/useCollection', () => ({ useCollection: () => [] }));
const { ProvidersSection, RETYPE } = await import('../src/ui/ProvidersSettings');

const provider = (id: string, name: string): ProviderConfig => ({ id, name, baseURL: '', apiKey: '', defaultModel: '' }) as ProviderConfig;

async function show(providers = [provider('a', 'Alpha'), provider('b', 'Beta')]) {
  const onChange = vi.fn();
  const box = document.body.appendChild(document.createElement('div'));
  // As the settings page does: what the section changes comes back to it.
  const Page = () => {
    const [settings, setSettings] = useState({ providers, activeProviderId: 'a' } as Settings);
    return createElement(ProvidersSection, { settings, onChange: (change) => { onChange(change); setSettings((s) => (typeof change === 'function' ? change(s) : { ...s, ...change })); } });
  };
  await act(async () => createRoot(box).render(createElement(Page)));
  const field = (label: string) => box.querySelector<HTMLInputElement>(`[aria-label="${label}"]`)!;
  const type = (el: HTMLInputElement, value: string) =>
    act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
  return { box, onChange, field, type };
}

describe('Settings → Providers', () => {
  it('an invalid draft of one provider does not show for another', async () => {
    const { box, field, type } = await show();
    await type(field('Extra headers (JSON, optional)'), '{"api-key":');
    expect(box.textContent).toContain('invalid JSON object');
    await act(async () => [...box.querySelectorAll<HTMLButtonElement>('[aria-label="Providers"] button')].find((b) => b.textContent?.startsWith('Beta'))!.click());
    expect(field('Name').value).toBe('Beta');
    expect(field('Extra headers (JSON, optional)').value).toBe('');
    expect(box.textContent).not.toContain('invalid JSON object');
  });

  it('the context window: only a whole number of tokens, at least 1', async () => {
    const { field, type, onChange } = await show();
    const windowOf = () => (onChange.mock.lastCall![0] as { providers: ProviderConfig[] }).providers[0]!.contextWindow;
    for (const [typed, kept] of [['-5', undefined], ['0.5', undefined], ['0', undefined], ['', undefined], ['32000.7', 32000], ['128000', 128000]] as const) {
      await type(field('Context window, tokens'), typed);
      expect(windowOf(), typed).toBe(kept);
    }
  });

  // The key and the headers' values are for the server they were typed for (providers/server).
  const keyed = (): ProviderConfig => ({ ...provider('a', 'Alpha'), baseURL: 'https://api.example.com/v1', apiKey: 'sk-mine', extraHeaders: { 'X-Org': 'org-1', 'api-key': '{{apiKey}}' } });
  const saved = (onChange: ReturnType<typeof vi.fn>) => (onChange.mock.lastCall![0] as { providers: ProviderConfig[] }).providers[0]!;

  it('the base URL typed on the same server keeps the key and the header values', async () => {
    const { box, field, type, onChange } = await show([keyed()]);
    await type(field('Base URL'), 'https://api.example.com/v2');
    expect(saved(onChange)).toMatchObject({ baseURL: 'https://api.example.com/v2', apiKey: 'sk-mine', extraHeaders: { 'X-Org': 'org-1', 'api-key': '{{apiKey}}' } });
    expect(box.textContent).not.toContain(RETYPE);
  });

  it('the base URL typed onto another server empties the key and the header values, and says so', async () => {
    for (const typed of ['https://api.example.co/v1', 'http://api.example.com/v1', 'https://api.example.com:8443/v1', 'https://api.example.com.evil.test/v1', 'https://api.example.co', '']) {
      const { box, field, type, onChange } = await show([keyed()]);
      await type(field('Base URL'), typed);
      expect(saved(onChange), typed).toMatchObject({ baseURL: typed, apiKey: '', extraHeaders: { 'X-Org': '', 'api-key': '{{apiKey}}' } });
      expect(box.textContent, typed).toContain(RETYPE);
      box.remove();
    }
  });

  it('a first address typed after the key keeps it: there was no server to leave', async () => {
    const { box, field, type, onChange } = await show([{ ...keyed(), baseURL: '' }]);
    await type(field('Base URL'), 'https://api.example.com/v1');
    expect(saved(onChange)).toMatchObject({ apiKey: 'sk-mine', extraHeaders: { 'X-Org': 'org-1' } });
    expect(box.textContent).not.toContain(RETYPE);
  });
});
