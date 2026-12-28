import { describe, expect, it } from 'vitest';
import { pageToggleOf } from '../src/entrypoints/sidepanel/usePageSelection';

describe('the page button with no page', () => {
  it('shows off and cannot be switched on, whatever the setting', () => {
    for (const on of [true, false]) {
      const t = pageToggleOf(on, { access: 'none' });
      expect(t.pressed).toBe(false);
      expect(t.disabled).toBe(true);
      expect(t.label).toContain('no page');
    }
  });
  it('None in the tab picker: off and greyed out, and says why', () => {
    expect(pageToggleOf(true, { access: 'none', unassigned: true })).toEqual({ pressed: false, disabled: true, label: 'Attach the active page to each message: off, the chat has no page (None in its tab picker)' });
  });
  it('follows the setting once the chat has a page', () => {
    expect(pageToggleOf(true, { access: 'ok' })).toEqual({ pressed: true, disabled: false, label: 'Attach the active page to each message: on' });
    expect(pageToggleOf(false, { access: 'restricted' })).toMatchObject({ pressed: false, disabled: false });
  });
});
