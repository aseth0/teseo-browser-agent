// A build with a provider's key from the environment (wxt.config.ts EXTERNAL_MODEL_API_KEY) is for the
// machine it was built on: never zipped, and marked beside its version. The key here is a stand-in.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Wxt } from 'wxt';
import config from '../wxt.config';

type Manifest = { version: string; version_name?: string; action?: { default_title?: string } };
const hooks = config.hooks as unknown as {
  'zip:start': (wxt: Wxt) => void;
  'build:manifestGenerated': (wxt: Wxt, manifest: Manifest) => void;
};
const chrome = { config: { browser: 'chrome' } } as unknown as Wxt;
const manifest = (): Manifest => ({ version: '1.2.3', action: {} });

afterEach(() => vi.unstubAllEnvs());

describe('a build with a key from the environment', () => {
  it('is never zipped', () => {
    vi.stubEnv('EXTERNAL_MODEL_API_KEY', 'sk-test-stand-in');
    expect(() => hooks['zip:start'](chrome)).toThrow(/never zipped/);
  });

  it('says so beside its version and on the icon', () => {
    vi.stubEnv('EXTERNAL_MODEL_API_KEY', 'sk-test-stand-in');
    const m = manifest();
    hooks['build:manifestGenerated'](chrome, m);
    expect(m.version_name).toMatch(/^1\.2\.3 \(.*with a key\)$/);
    expect(m.action?.default_title).toMatch(/with a key$/);
  });
});

describe('a build without one', () => {
  it('is zipped', () => {
    vi.stubEnv('EXTERNAL_MODEL_API_KEY', '');
    expect(() => hooks['zip:start'](chrome)).not.toThrow();
  });

  it('says nothing of a key', () => {
    vi.stubEnv('EXTERNAL_MODEL_API_KEY', '');
    const m = manifest();
    hooks['build:manifestGenerated'](chrome, m);
    // The words the keyed build adds, not "key" alone: the version's name carries the branch's.
    expect(m.version_name ?? '').not.toContain('with a key');
    expect(m.action?.default_title ?? '').not.toContain('with a key');
  });
});
