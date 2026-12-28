import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { changelogView, parseChangelog, UNRELEASED } from '../src/core/changelog';
import { openedState, whatsNewOn, whatsNewStep, type WhatsNewState } from '../src/core/whats-new';

// The What's new page: when it opens (core/whats-new) and what it shows (core/changelog).

describe('whatsNewStep', () => {
  const at = (state: WhatsNewState | undefined, installed: string, more: Partial<Parameters<typeof whatsNewStep>[0]> = {}) =>
    whatsNewStep({ state, installed, on: true, ...more });

  it('opens once under a newer release, and keeps it as seen and pending until it opened', () => {
    expect(at({ seen: '0.90.0' }, '0.91.0')).toEqual({ save: { seen: '0.91.0', pending: '0.91.0' }, open: '0.91.0' });
    // 0.10.0 is newer than 0.9.0: numbers, not text.
    expect(at({ seen: '0.9.0' }, '0.10.0').open).toBe('0.10.0');
    // Once opened, the same version opens nothing more.
    expect(at(openedState({ seen: '0.91.0', pending: '0.91.0' }), '0.91.0')).toEqual({});
  });

  it('opens nothing for the same release: a reload, another branch or commit of it', () => {
    expect(at({ seen: '0.90.0' }, '0.90.0')).toEqual({});
    // onInstalled says "update" on every reload of an unpacked build, the same version included.
    expect(at({ seen: '0.90.0' }, '0.90.0', { event: { reason: 'update', previousVersion: '0.90.0' } })).toEqual({});
    // 0.90 is 0.90.0.
    expect(at({ seen: '0.90' }, '0.90.0')).toEqual({});
  });

  it('opens nothing on a downgrade, keeps the highest, and does not open again on the way back up', () => {
    expect(at({ seen: '0.91.0' }, '0.89.0')).toEqual({});
    expect(at({ seen: '0.91.0' }, '0.89.0', { event: { reason: 'update', previousVersion: '0.91.0' } })).toEqual({});
    expect(at({ seen: '0.91.0' }, '0.91.0', { event: { reason: 'update', previousVersion: '0.89.0' } })).toEqual({});
  });

  it('on a fresh install keeps the version and opens nothing; the worker alone waits for onInstalled', () => {
    expect(at(undefined, '0.91.0', { event: { reason: 'install' } })).toEqual({ save: { seen: '0.91.0' } });
    expect(at(undefined, '0.91.0')).toEqual({});
    expect(at({}, '0.91.0')).toEqual({});
  });

  it('with nothing kept yet, an update from an older release opens it; from the same or a newer, keeps the highest', () => {
    expect(at(undefined, '0.91.0', { event: { reason: 'update', previousVersion: '0.90.0' } })).toEqual({ save: { seen: '0.91.0', pending: '0.91.0' }, open: '0.91.0' });
    expect(at(undefined, '0.90.0', { event: { reason: 'update', previousVersion: '0.90.0' } })).toEqual({ save: { seen: '0.90.0' } });
    expect(at(undefined, '0.89.0', { event: { reason: 'update', previousVersion: '0.91.0' } })).toEqual({ save: { seen: '0.91.0' } });
    // An update with no previous version: as an install.
    expect(at(undefined, '0.91.0', { event: { reason: 'update' } })).toEqual({ save: { seen: '0.91.0' } });
  });

  it('switched off: opens nothing but keeps the version, so turning it on later opens no old page', () => {
    expect(at({ seen: '0.90.0' }, '0.91.0', { on: false })).toEqual({ save: { seen: '0.91.0' } });
    expect(at({ seen: '0.91.0' }, '0.91.0', { on: true })).toEqual({});
    expect(at(undefined, '0.91.0', { on: false, event: { reason: 'update', previousVersion: '0.90.0' } })).toEqual({ save: { seen: '0.91.0' } });
  });

  it('a page still pending (no window yet) opens later, unless turned off meanwhile or the version changed', () => {
    const pending = { seen: '0.91.0', pending: '0.91.0' };
    expect(at(pending, '0.91.0')).toEqual({ open: '0.91.0' });
    expect(at(pending, '0.91.0', { on: false })).toEqual({ save: { seen: '0.91.0' } });
    expect(at(pending, '0.90.0')).toEqual({ save: { seen: '0.91.0' } });
  });

  it('a version it cannot read opens nothing', () => {
    expect(at({ seen: '0.90.0' }, 'not a version')).toEqual({});
    expect(whatsNewStep({ state: { seen: '0.90.0' }, installed: undefined, on: true })).toEqual({});
    // A kept value it cannot read counts as nothing kept.
    expect(at({ seen: 'junk' }, '0.91.0', { event: { reason: 'install' } })).toEqual({ save: { seen: '0.91.0' } });
  });

  it('the setting is on unless turned off', () => {
    expect(whatsNewOn(undefined)).toBe(true);
    expect(whatsNewOn({})).toBe(true);
    expect(whatsNewOn({ whatsNew: true })).toBe(true);
    expect(whatsNewOn({ whatsNew: false })).toBe(false);
  });
});

const MD = `# Changelog

Intro text.

## Unreleased

### Added
- **Something new.** Not out yet.

## 0.10.0

### Fixed
- A fix.

\`\`\`
## not a heading
\`\`\`

## [0.9.0] - 2026-01-01

### Changed
- A change.

## Notes

Not a version: left out.

## 0.8.0
`;

describe('parseChangelog', () => {
  const sections = parseChangelog(MD);

  it('reads each version and Unreleased, without the introduction, headings in code or other sections', () => {
    expect(sections.map((s) => s.version)).toEqual([UNRELEASED, '0.10.0', '0.9.0']);
    expect(sections[0]!.body).toBe('### Added\n- **Something new.** Not out yet.');
    expect(sections[1]!.body).toContain('## not a heading');
    expect(sections[2]!.body).not.toContain('Not a version');
  });

  it('leaves out a version with nothing under it', () => {
    expect(sections.some((s) => s.version === '0.8.0')).toBe(false);
  });

  // A release commit has no Unreleased section: its first is the version.
  it('reads the repository\'s own CHANGELOG.md: Unreleased or the version first, and the version in package.json', () => {
    const own = parseChangelog(fs.readFileSync(path.resolve('CHANGELOG.md'), 'utf8'));
    const { version } = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf8')) as { version: string };
    expect([UNRELEASED, version]).toContain(own[0]?.version);
    expect(own.some((s) => s.version === version)).toBe(true);
  });
});

describe('changelogView', () => {
  const sections = parseChangelog(MD);

  it('shows the installed version first, the earlier ones newest first, and Unreleased only in a development build', () => {
    const release = changelogView(sections, { installed: '0.10.0', dev: false });
    expect(release.unreleased).toBeUndefined();
    expect(release.current?.version).toBe('0.10.0');
    expect(release.installedListed).toBe(true);
    expect(release.older.map((s) => s.version)).toEqual(['0.9.0']);
    expect(changelogView(sections, { installed: '0.10.0', dev: true }).unreleased?.version).toBe(UNRELEASED);
  });

  it('leaves out versions newer than the installed one; one not listed shows the newest before it', () => {
    const v = changelogView(sections, { installed: '0.9.5', dev: false });
    expect(v.current?.version).toBe('0.9.0');
    expect(v.installedListed).toBe(false);
    expect(v.older).toEqual([]);
  });
});
