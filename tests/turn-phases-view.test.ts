// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { TurnPhase } from '../src/core/phases';
import type { ChatView } from '../src/storage/settings-types';
import { ChatActionsContext, ChatViewContext } from '../src/ui/chat/contexts';
import { TurnPhases } from '../src/ui/chat/TurnPhases';

// Layers' phases of the turn, as Settings → Appearance → Layers → Phases of the turn sets them:
// folded into one line once the turn ended (the default), open, or not shown.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const phases = [
  { id: 'a', kind: 'setup', label: 'Starting the agent', at: 1000, ms: 3 },
  { id: 'b', kind: 'model', label: 'Model call 1', at: 1003, ms: 4400 },
] as TurnPhase[];

let root: Root | undefined;
afterEach(() => act(() => root?.unmount()));

function show(view: ChatView, running = false, pickPhasesView?: (v: string) => void) {
  const host = document.createElement('div');
  root = createRoot(host);
  const phasesBox = createElement(TurnPhases, { phases, running, typed: 'Find the price' });
  act(() => root!.render(createElement(ChatActionsContext.Provider, { value: { busy: false, pickPhasesView } }, createElement(ChatViewContext.Provider, { value: view }, phasesBox))));
  return host;
}
const button = (host: HTMLElement, name: string) => [...host.querySelectorAll<HTMLButtonElement>('.segmented button')].find((b) => b.textContent === name)!;
const head = (host: HTMLElement) => host.querySelector<HTMLButtonElement>('.turn-phases-head');
const rows = (host: HTMLElement) => host.querySelectorAll('.phase').length;

describe('the phases of a turn in Layers', () => {
  it('are folded into one line once the turn ended, by default', () => {
    const host = show({});
    expect(head(host)?.getAttribute('aria-expanded')).toBe('false');
    expect(rows(host)).toBe(0);
  });

  it('start open when set to expanded, and still fold with a click', () => {
    const host = show({ phases: 'expanded' });
    expect(head(host)?.getAttribute('aria-expanded')).toBe('true');
    expect(rows(host)).toBe(2);
    act(() => head(host)!.click());
    expect(rows(host)).toBe(0);
  });

  it('stay folded while the turn runs when set to collapsed, and open with a click', () => {
    const host = show({ phases: 'collapsed' }, true);
    expect(head(host)?.getAttribute('aria-expanded')).toBe('false');
    expect(rows(host)).toBe(0);
    act(() => head(host)!.click());
    expect(rows(host)).toBe(2);
  });

  it('are open while the turn runs when set to expanded', () => {
    expect(rows(show({ phases: 'expanded' }, true))).toBe(2);
  });

  it('are not shown when hidden, running or not', () => {
    expect(show({ phases: 'hidden' }).querySelector('.turn-phases')).toBeNull();
    act(() => root?.unmount());
    expect(show({ phases: 'hidden' }, true).querySelector('.turn-phases')).toBeNull();
  });
});

describe('the phases of a turn as a List or a Flow', () => {
  it('start as the list, with the switch on List', () => {
    const host = show({ phases: 'expanded' });
    expect(button(host, 'List').getAttribute('aria-pressed')).toBe('true');
    expect(rows(host)).toBe(2);
  });

  it('draw the flow when Flow is picked, remember it, and go back to the list', async () => {
    const pick = vi.fn();
    const host = show({ phases: 'expanded' }, false, pick);
    act(() => button(host, 'Flow').click());
    expect(pick).toHaveBeenCalledWith('flow');
    expect(rows(host)).toBe(0);
    await vi.waitFor(() => expect(host.querySelector('.turn-phases-flow svg')).not.toBeNull());
    expect(host.querySelector('.turn-phases-flow')?.textContent).toContain('You: Find the price');
    expect(host.querySelector('.zoom-controls')).not.toBeNull();
    act(() => button(host, 'List').click());
    expect(pick).toHaveBeenLastCalledWith('list');
    expect(rows(host)).toBe(2);
  });

  it('start as the view last picked, and as the list for one this build does not know', async () => {
    const host = show({ phases: 'expanded', phasesView: 'flow' });
    expect(button(host, 'Flow').getAttribute('aria-pressed')).toBe('true');
    await vi.waitFor(() => expect(host.querySelector('.turn-phases-flow svg')).not.toBeNull());
    act(() => root?.unmount());
    const other = show({ phases: 'expanded', phasesView: 'grid' as ChatView['phasesView'] });
    expect(button(other, 'List').getAttribute('aria-pressed')).toBe('true');
  });

  it('show no switch while folded', () => {
    expect(show({}).querySelector('.segmented')).toBeNull();
  });
});
