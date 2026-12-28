// The conversations of the agents a chat's agent started in the background, under the one that started
// them in a list (history/started).
import { describe, expect, it } from 'vitest';
import { underStarter } from '../src/history/started';

const c = (id: string, startedBy?: string) => ({ id, ...(startedBy && { startedBy }) });
const ids = (list: { id: string }[]) => list.map((x) => x.id).join(' ');

describe('conversations under the one that started them', () => {
  it('puts each right under its starter, after those started before, the rest as they were', () => {
    expect(ids(underStarter([c('k2', 'p'), c('x'), c('k1', 'p'), c('p'), c('y')]))).toBe('x p k2 k1 y');
  });
  it('leaves one whose starter is not listed where it is', () => {
    expect(ids(underStarter([c('k', 'gone'), c('x')]))).toBe('k x');
  });
  it('loses none in a loop, or one that names itself', () => {
    expect(ids(underStarter([c('a', 'b'), c('b', 'a'), c('s', 's')])).split(' ').sort()).toEqual(['a', 'b', 's']);
  });
  it('gives an empty list back', () => {
    expect(underStarter([])).toEqual([]);
  });
});
