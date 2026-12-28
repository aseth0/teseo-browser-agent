// The scripts that run in web pages (entrypoints/page-*.ts) never touch browser.storage: where the browser
// can, storage.local is closed to them (background/page-values), and what they need comes by message. Every
// module their imports reach, but the type-only ones, is read here: none may name the storage API.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '..');
const ENTRIES = fs.readdirSync(path.join(ROOT, 'src/entrypoints')).filter((f) => /^page-.*\.ts$/.test(f)).map((f) => path.join(ROOT, 'src/entrypoints', f));

// Comments and the text of strings left out, so that a comment saying "storage" is no finding.
const codeOf = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\\])\/\/.*$/gm, '$1');

// The modules a module imports at run time (static, dynamic, re-exports), resolved to files; packages left out.
function importsOf(file: string): string[] {
  const code = codeOf(fs.readFileSync(file, 'utf8'));
  const specs = new Set<string>();
  for (const m of code.matchAll(/^\s*(?:import|export)\s+(?!type\s)([^;]*?)\s+from\s+['"]([^'"]+)['"]/gm)) {
    const names = m[1]!;
    // `import { type A, type B } from …` erased whole
    const braces = /^\{([^}]*)\}$/.exec(names.trim());
    if (braces && braces[1]!.split(',').map((n) => n.trim()).filter(Boolean).every((n) => n.startsWith('type '))) continue;
    specs.add(m[2]!);
  }
  for (const m of code.matchAll(/^\s*import\s+['"]([^'"]+)['"]/gm)) specs.add(m[1]!);
  for (const m of code.matchAll(/\bimport\(\s*['"]([^'"]+)['"]\s*\)/g)) specs.add(m[1]!);
  // Assets (CSS as text, ?raw) are no code.
  return [...specs].filter((s) => s.startsWith('.') && !s.includes('?') && !/\.(css|svg|json|html)$/.test(s)).map((s) => resolve(path.dirname(file), s));
}

function resolve(dir: string, spec: string): string {
  const base = path.resolve(dir, spec);
  for (const f of [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')]) if (fs.existsSync(f) && fs.statSync(f).isFile()) return f;
  throw new Error(`cannot resolve ${spec} from ${dir}`);
}

function reached(entry: string): Set<string> {
  const seen = new Set<string>();
  const next = [entry];
  while (next.length) {
    const file = next.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    next.push(...importsOf(file));
  }
  return seen;
}

const STORAGE = /\b(?:browser|chrome)\s*\.\s*storage\b|(?:^|[^\w$])storage\s*\.\s*(?:local|session|sync|managed|onChanged)\b|\{[^}]*\bstorage\b[^}]*\}\s*=\s*(?:browser|chrome)\b/;

describe('the scripts that run in web pages', () => {
  it('are found', () => {
    expect(ENTRIES.map((f) => path.basename(f)).sort()).toEqual(expect.arrayContaining(['page-agent.ts', 'page-keys.ts', 'page-widget.ts']));
  });

  for (const entry of ENTRIES) {
    it(`${path.basename(entry)} reaches no module that touches browser.storage`, () => {
      const offenders = [...reached(entry)].filter((f) => STORAGE.test(codeOf(fs.readFileSync(f, 'utf8')))).map((f) => path.relative(ROOT, f));
      expect(offenders).toEqual([]);
    });
  }

  it('the check finds a module that does', () => {
    expect(STORAGE.test(codeOf("const a = await browser.storage.local.get('k');"))).toBe(true);
    expect(STORAGE.test(codeOf('browser.storage.onChanged.addListener(f);'))).toBe(true);
    expect(STORAGE.test(codeOf('const { storage } = browser; storage.local.set({});'))).toBe(true);
    expect(STORAGE.test(codeOf('// browser.storage.local is closed to pages'))).toBe(false);
    const area = path.join(ROOT, 'src/storage/area.ts');
    expect(reached(area).has(area)).toBe(true);
  });
});
