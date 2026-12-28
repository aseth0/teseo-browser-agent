// scripts/scan-secrets.sh, run on a folder as scripts/publish-public.sh does: it fails on what looks like a key,
// a token or a key file, saying where and never what, and passes a tree with none. Every stand-in is put
// together at run time, so that this file itself passes the scan of the files git tracks.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const script = path.resolve('scripts/scan-secrets.sh');
let dir: string;
const tree = (files: Record<string, string>) => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scan-secrets-'));
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), text);
  }
};
const scan = (): { code: number; said: string } => {
  try {
    execFileSync('sh', [script, dir], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    return { code: 0, said: '' };
  } catch (e) {
    const { status, stderr } = e as { status: number; stderr: string };
    return { code: status, said: stderr };
  }
};
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const join = (...parts: string[]) => parts.join('');
const shapes: Record<string, string> = {
  'private key': join('-----BEGIN RSA ', 'PRIVATE KEY-----'),
  'OpenAI-style key': join('sk-', 'proj-', 'a'.repeat(24)),
  'GitHub token': join('gh', 'p_', 'A1'.repeat(18)),
  'AWS access key': join('AK', 'IA', 'ABCDEFGHIJKLMNOP'),
  'Google API key': join('AI', 'za', 'x'.repeat(35)),
  'Groq key': join('gs', 'k_', 'b'.repeat(24)),
  'JSON Web Token': [join('ey', 'JhbGciOiJIUzI1NiJ9'), join('ey', 'JzdWIiOiIxIn0'), 'c2lnbmF0dXJlLXBhcnQ'].join('.'),
};

describe('scan-secrets.sh', () => {
  it('passes a tree with nothing that looks like a secret', () => {
    tree({ 'src/a.ts': "const apiKey = '';\nconst note = 'sk-test';\n", 'README.md': 'Set your key in Settings.\n' });
    expect(scan()).toEqual({ code: 0, said: '' });
  });

  for (const [name, value] of Object.entries(shapes)) {
    it(`fails on a ${name}, saying where and not what`, () => {
      tree({ 'docs/guide.md': 'One line.\n', 'tests/x.test.ts': `// a comment\nconst k = '${value}';\n` });
      const { code, said } = scan();
      expect(code).toBe(1);
      expect(said).toContain(`${name}: tests/x.test.ts:2`);
      expect(said).not.toContain(value);
    });
  }

  it('fails on a file that holds keys by its name, whatever it holds', () => {
    tree({ '.env': 'nothing\n', 'certs/key.pem': 'nothing\n', 'src/ok.ts': '' });
    const { code, said } = scan();
    expect(code).toBe(1);
    expect(said).toContain('by its name: .env');
    expect(said).toContain('by its name: certs/key.pem');
    expect(said).not.toContain('ok.ts');
  });

  it('does not take a longer word that holds a shape for one', () => {
    tree({ 'docs/a.md': `[ask about part of a page](${'ask-about-part-of-a-page'.repeat(2)}.md)\n` });
    expect(scan().code).toBe(0);
  });
});
