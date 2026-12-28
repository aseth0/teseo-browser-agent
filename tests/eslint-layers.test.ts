// eslint-rules/layers.mjs: a folder of src/ imports values only from its own layer or below; types are free;
// every folder of src/ is in a layer.
import fs from 'node:fs';
import path from 'node:path';
import { RuleTester } from 'eslint';
import tseslint from 'typescript-eslint';
import { describe, expect, it } from 'vitest';
import layers, { LAYERS } from '../eslint-rules/layers.mjs';

RuleTester.describe = describe;
RuleTester.it = it;
const tester = new RuleTester({ languageOptions: { parser: tseslint.parser } });
const src = '/repo/src';
const at = (file: string, code: string) => ({ code, filename: `${src}/${file}`, options: [{ src }] });

tester.run('layers/downward-only', layers.rules['downward-only'], {
  valid: [
    at('ui/a.ts', "import { x } from '../core/util';"),
    at('tools/a.ts', "import { x } from '../memory/store';"), // features, beside each other
    at('content/a.ts', "import { x } from './secret-shapes';"),
    at('core/a.ts', "import type { X } from '../background/session';"),
    at('core/a.ts', "import { type X, type Y } from '../watches/store';"),
    at('storage/a.ts', "export type { X } from '../mcp/config';"),
    at('widget/ui/a.ts', "import CSS from '../../look/tokens.css?raw';"),
    at('ui/a.ts', "import { x } from 'react';"),
    { code: "import { x } from './core/a';", filename: `${src}/globals.d.ts`, options: [{ src }] },
  ],
  invalid: [
    { ...at('core/a.ts', "import { x } from '../background/session';"), errors: [{ messageId: 'upward' }] },
    { ...at('storage/a.ts', "import { x, type Y } from '../speech/settings';"), errors: [{ messageId: 'upward' }] },
    { ...at('content/a.ts', "export { x } from '../recording/recording';"), errors: [{ messageId: 'upward' }] },
    { ...at('widget/ui/a.ts', "import { x } from '../../ui/enter';"), errors: [{ messageId: 'upward' }] },
    { ...at('page/a.ts', "const m = import('../tools/http');"), errors: [{ messageId: 'upward' }] },
    { ...at('tools/a.ts', "import { x } from '../nowhere/a';"), errors: [{ messageId: 'unplaced' }] },
    { ...at('nowhere/a.ts', 'export const x = 1;'), errors: [{ messageId: 'unplaced' }] },
  ],
});

describe('the layers', () => {
  it('place every folder of src/, once', () => {
    const folders = fs.readdirSync(path.resolve('src'), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort();
    const placed = LAYERS.flatMap((l) => l.folders);
    expect([...placed].sort()).toEqual(folders);
    expect(new Set(placed).size).toBe(placed.length);
  });
});
