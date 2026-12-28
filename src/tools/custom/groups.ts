// What the groups of custom tools have of their own (Settings → Custom tools, a group's panel): what each is
// for and whether its tools go on demand, kept in the settings by the group's name (storage/settings-types
// CustomToolGroup), apart from the tools, which only name their group.
import type { CustomToolGroup } from '../../storage/settings-types';
import type { CustomTool } from './types';

const kept = (g: CustomToolGroup) => !!g.about?.trim() || !!g.onDemand;

// A group's own, by its name; none: nothing set.
export const groupNamed = (groups: CustomToolGroup[] | undefined, name: string) => (groups ?? []).find((g) => g.name === name);

// The groups with `name` changed so; one left with nothing set is not kept.
export function withGroup(groups: CustomToolGroup[] | undefined, name: string, change: Partial<Omit<CustomToolGroup, 'name'>>): CustomToolGroup[] {
  const now = { ...groupNamed(groups, name), name, ...change };
  const next: CustomToolGroup = { name, ...(now.about?.trim() && { about: now.about.trim() }), ...(now.onDemand && { onDemand: true }) };
  return [...(groups ?? []).filter((g) => g.name !== name), ...(kept(next) ? [next] : [])];
}

// The groups without `name`'s own (its tools left it).
export const withoutGroup = (groups: CustomToolGroup[] | undefined, name: string) => (groups ?? []).filter((g) => g.name !== name);

// The groups with `from` named `to`: into a group that is there already, what that one has set stays.
export function renamedGroup(groups: CustomToolGroup[] | undefined, from: string, to: string): CustomToolGroup[] {
  const moved = groupNamed(groups, from);
  const there = groupNamed(groups, to);
  const rest = withoutGroup(withoutGroup(groups, from), to);
  const next = { ...moved, ...there, name: to };
  return kept(next) ? [...rest, next] : rest;
}

// The tools of `from` put in `to` (none: in no group), to save.
export const movedTools = (customs: CustomTool[], from: string, to: string | undefined): CustomTool[] =>
  customs.filter((c) => (c.group?.trim() ?? '') === from).map(({ group: _group, ...c }) => ({ ...c, ...(to && { group: to }) }));
