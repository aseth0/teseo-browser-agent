// Projects (the Agents Panel): each gathers the sessions of one piece of work. Only in this browser
// (storage.local): its name, the letter or emoji and colour of its box, the agent its sessions start
// with, and how many of its saved conversations are kept (history/store's retention). A conversation says its project by its id
// (ConversationMeta.projectId); one that names a project no longer here counts as having none.
import { browser } from 'wxt/browser';
import { isObject } from '../core/util';
import { storageList } from '../storage/area';
import { serialized } from '../storage/serial';
import { watchKey } from '../storage/watch';

export interface Project {
  id: string;
  name: string;
  mark: string; // what its box shows: a letter or an emoji
  color: string; // one of PROJECT_COLORS
  keepCount: number; // its latest conversations kept (pinned ones apart)
  description?: string; // what it is about, in the user's words: the model is told it in the project's sessions
  memory?: 'internal'; // its sessions are given only the memory items saved in it (none: those of outside too)
  agentId?: string; // the agent a session started in it begins with (none: Browser); the chat can still pick another
  inactive?: true; // out of the Agents Panel's sidebar (its Projects page lists it apart); none: active. Nothing else changes
  createdAt: number;
}

export const PROJECT_COLORS = ['#8b5cf6', '#0ea5e9', '#22c55e', '#f59e0b', '#ef4444', '#ec4899'] as const;
export const DEFAULT_KEEP = 10;
export const NAME_MAX = 40;
export const DESCRIPTION_MAX = 2000;
const KEY = 'projects';

// What a box shows for a name with no mark given: its first letter or digit, in capitals.
export const markOf = (name: string): string => ([...name.trim()].find((c) => /[\p{L}\p{N}]/u.test(c)) ?? '?').toUpperCase();

// A project as kept, from what was typed: its name trimmed and cut, one mark (the name's first letter
// when none), a colour of the palette, and a count kept from 1 up.
export function tidyProject(p: Pick<Project, 'name'> & Partial<Project>, taken: readonly Project[] = []): Project {
  const name = p.name.trim().slice(0, NAME_MAX);
  const mark = [...(p.mark ?? '').trim()].slice(0, 2).join('') || markOf(name);
  const color = PROJECT_COLORS.find((c) => c === p.color) ?? PROJECT_COLORS[taken.length % PROJECT_COLORS.length]!;
  const keepCount = Number.isInteger(p.keepCount) && p.keepCount! >= 1 ? p.keepCount! : DEFAULT_KEEP;
  const agentId = typeof p.agentId === 'string' && p.agentId ? p.agentId : undefined;
  const description = typeof p.description === 'string' ? p.description.trim().slice(0, DESCRIPTION_MAX) : '';
  return { id: p.id ?? crypto.randomUUID(), name, mark, color, keepCount, ...(description && { description }), ...(p.memory === 'internal' && { memory: 'internal' as const }), ...(agentId && { agentId }), ...(p.inactive === true && { inactive: true as const }), createdAt: p.createdAt ?? Date.now() };
}

// Those that can be read: one of another shape (another build's) is left out.
export const projectsOf = (v: unknown): Project[] =>
  (Array.isArray(v) ? v : []).filter((p): p is Project => isObject(p) && typeof p.id === 'string' && typeof p.name === 'string' && !!p.name.trim()).map((p) => tidyProject(p));

export const listProjects = async (): Promise<Project[]> => projectsOf(await storageList<unknown>('local', KEY));

const serial = serialized('projects');
const write = (change: (list: Project[]) => Project[]) => serial(async () => browser.storage.local.set({ [KEY]: change(await listProjects()) }));

// A new one (no id) goes last; one that exists is changed where it is. A name is needed.
export async function saveProject(p: Pick<Project, 'name'> & Partial<Project>): Promise<Project> {
  if (!p.name.trim()) throw new Error('A project needs a name.');
  let saved!: Project;
  await write((list) => {
    saved = tidyProject(p, list);
    return list.some((o) => o.id === saved.id) ? list.map((o) => (o.id === saved.id ? saved : o)) : [...list, saved];
  });
  return saved;
}

// Active (in the panel's sidebar) or not; all else of it stays as it is.
export const setProjectActive = (id: string, active: boolean): Promise<void> =>
  write((list) => list.map((p) => (p.id !== id ? p : active ? (({ inactive: _was, ...rest }) => rest)(p) : { ...p, inactive: true as const })));

// Its conversations stay in the history, as those of no project.
export const deleteProject = (id: string): Promise<void> => write((list) => list.filter((p) => p.id !== id));

export const onProjectsChanged = (cb: () => void): (() => void) => watchKey('local', KEY, () => cb());

// The project a tool's `project` argument names (case and outer spaces ignored), or why none: said to the model.
export function projectNamed(projects: readonly Project[], name: string): Project {
  const asked = name.trim().toLowerCase();
  const found = projects.find((p) => p.name.toLowerCase() === asked);
  if (found) return found;
  throw new Error(projects.length ? `No project is named "${name.trim()}". The projects: ${projects.map((p) => `"${p.name}"`).join(', ')}.` : `No project is named "${name.trim()}": there are no projects.`);
}
export const PROJECT_ARG = "A project's name: only what is of it";

// What a run is told of its project (core/types ToolContext, context/request): none outside any.
export type RunProject = Pick<Project, 'id' | 'name' | 'description' | 'memory'>;

// The project a conversation or a session is of, among those that exist.
export const projectOf = (of: { projectId?: string }, projects: readonly Project[]): Project | undefined =>
  of.projectId ? projects.find((p) => p.id === of.projectId) : undefined;
