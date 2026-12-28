import { describe, expect, it } from 'vitest';
import { groupNamed, movedTools, renamedGroup, withGroup, withoutGroup } from '../src/tools/custom/groups';
import { onDemandServers, serverAbouts } from '../src/tools/match';
import type { CustomTool } from '../src/tools/custom/types';

const custom = (name: string, group?: string): CustomTool => ({ id: name, enabled: true, name, description: '', base: 'web.search', params: {}, ...(group && { group }) });

describe('the groups of custom tools (Settings → Custom tools)', () => {
  it('keeps what a group has of its own by its name, and nothing for one with nothing set', () => {
    const set = withGroup(undefined, 'Chat', { about: ' the team chat ' });
    expect(set).toEqual([{ name: 'Chat', about: 'the team chat' }]);
    expect(withGroup(set, 'Chat', { onDemand: true })).toEqual([{ name: 'Chat', about: 'the team chat', onDemand: true }]);
    expect(withGroup(set, 'Chat', { about: '' })).toEqual([]);
    expect(groupNamed(set, 'Chat')?.about).toBe('the team chat');
    expect(withoutGroup(set, 'Chat')).toEqual([]);
  });

  it('renames a group with what it has; into one that is there, that one\u2019s own stays', () => {
    const groups = [{ name: 'Chat', about: 'the team chat', onDemand: true }, { name: 'Docs', about: 'the wiki' }];
    expect(renamedGroup(groups, 'Chat', 'Talk')).toEqual([{ name: 'Docs', about: 'the wiki' }, { name: 'Talk', about: 'the team chat', onDemand: true }]);
    expect(renamedGroup(groups, 'Chat', 'Docs')).toEqual([{ name: 'Docs', about: 'the wiki', onDemand: true }]);
    expect(renamedGroup([], 'Chat', 'Talk')).toEqual([]);
  });

  it('moves a group\u2019s tools to another, or out of any', () => {
    const customs = [custom('chat.send', 'Chat'), custom('chat.read', ' Chat '), custom('wiki.find', 'Docs'), custom('alone')];
    expect(movedTools(customs, 'Chat', 'Talk').map((c) => [c.name, c.group])).toEqual([['chat.send', 'Talk'], ['chat.read', 'Talk']]);
    expect(movedTools(customs, 'Chat', undefined).map((c) => 'group' in c)).toEqual([false, false]);
  });

  it('is matched by what it is for, and left out of the matching while on demand', () => {
    const settings = { customToolGroups: [{ name: 'Chat', about: 'the team chat', onDemand: true }, { name: 'Docs' }], mcpServers: [] };
    expect([...serverAbouts(settings)]).toEqual([['custom:Chat', 'the team chat']]);
    expect([...onDemandServers(settings)]).toEqual(['custom:Chat']);
  });
});
