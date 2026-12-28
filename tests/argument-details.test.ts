import { describe, expect, it } from 'vitest';
import { argsWithEdits, argumentDetails, editProblem } from '../src/core/argument-details';

const schema = {
  type: 'object',
  properties: {
    project: { type: 'string' },
    title: { type: 'string' },
    description: { type: 'string' },
    priority: { type: 'string', enum: ['low', 'medium', 'high', 'urgent'] },
    estimate: { type: 'number' },
    notify: { type: 'boolean' },
    labels: { type: 'array', items: { type: 'string' } },
    changes: { type: 'object', properties: { assignee: { type: 'object' }, priority: { type: 'string', enum: ['low', 'high'] } } },
  },
  required: ['project', 'title'],
};
const args = { project: 'WEB', title: 'Checkout fails', description: 'Line one\nLine two', priority: 'high', estimate: 3, notify: true, labels: ['checkout', 'mobile'], changes: { priority: 'high' } };

describe('argumentDetails', () => {
  it('without a schema, shows the arguments and edits none', () => {
    expect(argumentDetails({ title: 'x', n: 2 })).toEqual([{ label: 'title', value: 'x', code: false }, { label: 'n', value: '2', code: false }]);
  });

  it('with the schema, each argument is edited as its kind', () => {
    const edits = Object.fromEntries(argumentDetails(args, schema).map((d) => [d.label, d.edit]));
    expect(edits).toEqual({
      project: { field: 'project', value: 'WEB', kind: 'text', required: true },
      title: { field: 'title', value: 'Checkout fails', kind: 'text', required: true },
      description: { field: 'description', value: 'Line one\nLine two', kind: 'text', lines: 'text' },
      priority: { field: 'priority', value: 'high', kind: 'choice', options: ['low', 'medium', 'high', 'urgent'] },
      estimate: { field: 'estimate', value: '3', kind: 'number' },
      notify: { field: 'notify', value: 'true', kind: 'flag' },
      labels: { field: 'labels', value: 'checkout\nmobile', kind: 'text', lines: 'list' },
      changes: { field: 'changes', value: '{\n  "priority": "high"\n}', kind: 'json', lines: 'text' },
    });
  });

  it('a list that is not of plain texts, and an argument the schema does not name, are JSON or text', () => {
    const [ids, extra] = argumentDetails({ ids: [1, 2], extra: 'x' }, schema);
    expect(ids!.edit).toMatchObject({ kind: 'json', value: '[\n  1,\n  2\n]' });
    expect(extra!.edit).toEqual({ field: 'extra', value: 'x', kind: 'text' });
  });
});

describe('editProblem', () => {
  it('says what cannot be taken as its kind', () => {
    expect(editProblem({ kind: 'json' }, '{ "a": 1 }')).toBeUndefined();
    expect(editProblem({ kind: 'json' }, '{ "a": ')).toMatch(/^Not valid JSON: /);
    expect(editProblem({ kind: 'number' }, 'three')).toBe('Not a number');
    expect(editProblem({ kind: 'text', required: true }, '  ')).toBe('Required');
    expect(editProblem({ kind: 'text' }, '')).toBeUndefined();
  });
});

describe('argsWithEdits', () => {
  it('reads each edited value as its kind, and leaves the others', () => {
    const edited = argsWithEdits(schema, args, { title: 'Pay now does nothing', priority: 'urgent', estimate: '5', notify: 'false', labels: 'checkout\n safari \n', changes: '{ "priority": "low", "assignee": { "team": "payments" } }' });
    expect(edited).toEqual({ ...args, title: 'Pay now does nothing', priority: 'urgent', estimate: 5, notify: false, labels: ['checkout', 'safari'], changes: { priority: 'low', assignee: { team: 'payments' } } });
  });

  it('leaves out one emptied that is not required', () => {
    expect(argsWithEdits(schema, args, { estimate: '' })).not.toHaveProperty('estimate');
  });

  it('throws what keeps them from running', () => {
    expect(() => argsWithEdits(schema, args, { title: '' })).toThrow('Your edits cannot be used:\n- title: Required');
    expect(() => argsWithEdits(schema, args, { changes: '{' })).toThrow(/- changes: Not valid JSON/);
    expect(() => argsWithEdits(schema, args, { changes: '{ "priority": "critical" }' })).toThrow('- changes.priority: "critical" is not one of low, high');
    expect(() => argsWithEdits(schema, args, { changes: '[1]' })).toThrow('- changes: expected object, got array [1]');
  });

  it('ignores a field the call does not carry', () => {
    expect(argsWithEdits(schema, args, { other: 'x' })).toEqual(args);
  });
});
