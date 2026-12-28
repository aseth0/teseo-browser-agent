// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import type { PlanStep } from '../src/tools/user/shapes';

// The page bar's plan button: off with no plan, lit while it is under way, ✓ once done; its panel, and taking it away.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock('wxt/browser', () => ({ browser: {} }));
const { PlanButton } = await import('../src/entrypoints/sidepanel/UserCards');

const steps: PlanStep[] = [{ title: 'Open the page', status: 'done' }, { title: 'Pick the size', status: 'in_progress' }, { title: 'Pay', status: 'pending' }];

async function mount(props: Parameters<typeof PlanButton>[0]) {
  const box = document.createElement('div');
  document.body.append(box);
  await act(async () => createRoot(box).render(createElement(PlanButton, props)));
  const button = box.querySelector<HTMLButtonElement>('.plan-button > button')!;
  return { box, button };
}

describe('the plan button', () => {
  it('is off with no plan, and with the plan taken away', async () => {
    for (const plan of [undefined, { steps, dismissed: true }]) {
      const { button } = await mount({ plan, underWay: false, onDismiss: vi.fn() });
      expect(button.disabled).toBe(true);
      expect(button.title).toBe('Plan: none in this conversation');
    }
  });

  it('is lit with how far it is while under way, and opens the plan', async () => {
    const { box, button } = await mount({ plan: { steps }, underWay: true, onDismiss: vi.fn() });
    expect(button.className).toBe('icon-button lit');
    expect(button.title).toBe('Plan · 1/3 done');
    expect(button.querySelector('.plan-button-count')!.textContent).toBe('1/3');
    await act(async () => button.click());
    const panel = box.querySelector('.popover-panel.plan')!;
    expect(panel.querySelector('.plan-head')!.textContent).toBe(' Plan · 1/3 done');
    expect([...panel.querySelectorAll('.plan-step')].map((s) => `${s.className}:${s.textContent!.trim()}`)).toEqual(['plan-step done:Open the page', 'plan-step in_progress:Pick the size', 'plan-step pending:Pay']);
    await act(async () => void document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
    expect(box.querySelector('.popover-panel.plan')).toBeNull();
  });

  it('draws its steps as a faint flow behind the list, hidden from screen readers', async () => {
    const { box, button } = await mount({ plan: { steps }, underWay: true, onDismiss: vi.fn() });
    await act(async () => button.click());
    const flow = box.querySelector('.plan-list > svg.plan-flow')!;
    expect(flow.getAttribute('aria-hidden')).toBe('true');
    expect([...flow.querySelectorAll('rect')].map((r) => r.getAttribute('class'))).toEqual(['plan-flow-node done', 'plan-flow-node in_progress', 'plan-flow-node pending']);
    expect([...flow.querySelectorAll('path')].map((p) => p.getAttribute('class'))).toEqual(['plan-flow-edge done', 'plan-flow-edge']);
  });

  it("shows the plan's goal under its head, and a step's detail under its title", async () => {
    const detailed = [{ ...steps[0]!, detail: 'From the search, by its name.' }, ...steps.slice(1)];
    const { box, button } = await mount({ plan: { steps: detailed, goal: 'Buy the shirt in M.' }, underWay: true, onDismiss: vi.fn() });
    await act(async () => button.click());
    expect(box.querySelector('.plan-goal')!.textContent).toBe('Buy the shirt in M.');
    const details = [...box.querySelectorAll('.plan-step')].map((s) => s.querySelector('.plan-step-detail')?.textContent);
    expect(details).toEqual(['From the search, by its name.', undefined, undefined]);
    expect(box.querySelector<HTMLElement>('.plan-step-detail')!.title).toBe('From the search, by its name.');
  });

  it('is quiet with ✓ once every step is done, and still opens', async () => {
    const all = steps.map((s) => ({ ...s, status: 'done' as const }));
    const { box, button } = await mount({ plan: { steps: all }, underWay: false, onDismiss: vi.fn() });
    expect(button.className).toBe('icon-button');
    expect(button.querySelector('.plan-button-count')!.textContent).toBe('✓');
    await act(async () => button.click());
    expect(box.querySelector('.popover-panel.plan')).not.toBeNull();
  });

  it('its close button takes the plan away and closes the panel', async () => {
    const onDismiss = vi.fn();
    const { box, button } = await mount({ plan: { steps }, underWay: true, onDismiss });
    await act(async () => button.click());
    await act(async () => box.querySelector<HTMLButtonElement>('[aria-label="Remove the plan"]')!.click());
    expect(onDismiss).toHaveBeenCalledOnce();
    expect(box.querySelector('.popover-panel.plan')).toBeNull();
  });
});
