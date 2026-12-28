// CHANGELOG.md, bundled into the What's new page (entrypoints/whats-new) at build time, read as its
// sections: one per `## <version>`, and `## Unreleased`. What comes before the first (the file's title
// and introduction) and any other `##` heading are left out.
import { compareVersions, parseVersion } from './update-check';

export const UNRELEASED = 'Unreleased';

export interface ChangelogSection {
  version: string; // "0.90.0", or UNRELEASED
  body: string; // its Markdown, without its heading
}

export function parseChangelog(md: string): ChangelogSection[] {
  const out: ChangelogSection[] = [];
  let current: { version: string | undefined; lines: string[] } | undefined;
  let fence = false; // inside a ``` block, a "## " line is not a heading
  const close = () => {
    const body = current?.lines.join('\n').trim();
    if (current?.version && body) out.push({ version: current.version, body });
  };
  for (const line of md.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    const head = !fence && /^##\s+(.+?)\s*#*\s*$/.exec(line);
    if (head) {
      close();
      // Its first word: "0.90.0", or "[0.90.0] - 2026-01-01" as some changelogs write it.
      const word = head[1]!.split(/\s/)[0]!.replace(/^\[(.+)\]$/, '$1');
      current = { version: /^unreleased$/i.test(word) ? UNRELEASED : parseVersion(word), lines: [] };
    } else current?.lines.push(line);
  }
  close();
  return out;
}

export interface ChangelogView {
  unreleased?: ChangelogSection; // a development build's only
  current?: ChangelogSection; // the installed version's, or the newest before it
  installedListed: boolean; // whether `current` is the installed version's own
  older: ChangelogSection[]; // newest first
}

// What the page shows: `dev` (a development build) adds the Unreleased section; a version newer than the
// installed one (none should be: each build bundles its own file) is left out.
export function changelogView(sections: ChangelogSection[], { installed, dev }: { installed: string | undefined; dev: boolean }): ChangelogView {
  const now = parseVersion(installed);
  const released = sections
    .filter((s) => s.version !== UNRELEASED && (!now || compareVersions(s.version, now) <= 0))
    .sort((a, b) => compareVersions(b.version, a.version));
  const unreleased = dev ? sections.find((s) => s.version === UNRELEASED) : undefined;
  const [current, ...older] = released;
  return {
    ...(unreleased && { unreleased }),
    ...(current && { current }),
    installedListed: !!current && !!now && compareVersions(current.version, now) === 0,
    older,
  };
}
