import { describe, it, expect } from 'vitest';
import { FakePort } from '../src/fakePort';

const seed = () =>
  new FakePort(
    { 'Tribunal Cases': [['a', 'b'], ['c', 'd']], 'All Suspensions': [] },
    '2026-12-07',
  );

describe('FakePort', () => {
  it('records writes to writable columns', () => {
    const p = seed();
    p.writeCells('Tribunal Cases', 6, 9, [['Complete']]);
    expect(p.writes).toEqual([{ tab: 'Tribunal Cases', row: 6, col: 9, values: [['Complete']] }]);
  });
  it('throws on formula columns', () => {
    expect(() => seed().writeCells('Tribunal Cases', 6, 1, [['x']])).toThrow('formula cell');
  });
  it('throws on All Suspensions outside rows 6-45', () => {
    expect(() => seed().writeCells('All Suspensions', 46, 2, [['x']])).toThrow();
  });
  it('returns seeded rows', () => {
    expect(seed().readValues('Tribunal Cases')).toEqual([['a', 'b'], ['c', 'd']]);
  });
});

describe('FakePort.appendRow', () => {
  it('allows Users and Change Log', () => {
    const p = seed();
    p.appendRow('Users', ['a']);
    p.appendRow('Change Log', ['b']);
    expect(p.readValues('Change Log')).toEqual([['b']]);
  });
  it('throws read-only tab for any other tab', () => {
    expect(() => seed().appendRow('Tribunal Cases', ['x'])).toThrow('read-only tab');
    expect(() => seed().appendRow('All Suspensions', ['x'])).toThrow('read-only tab');
  });
});
