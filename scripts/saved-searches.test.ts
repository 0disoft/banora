import { expect, test } from 'bun:test';
import { readSearches, updateSearch } from '../examples/studio/saved-searches.js';
function fixture() {
  let value: string | null = null;
  return {
    getItem: () => value,
    setItem: (_key: string, data: string) => {
      value = data;
    },
  };
}
test('stored searches preserve scope, symmetry, filters and comments across replace and remove', () => {
  const storage = fixture();
  const pattern = {
    mode: 'all',
    filter: 'white',
    shape: 'XO\n.?',
    rotate: true,
    reflect: true,
    region: false,
  } as const;
  const notes = { mode: 'text', filter: '', query: 'review', comments: true } as const;
  updateSearch(storage, 'Opening', pattern);
  updateSearch(storage, 'Notes', notes);
  expect(readSearches(storage)).toEqual([
    { name: 'Opening', ...pattern },
    { name: 'Notes', ...notes },
  ]);
  updateSearch(storage, 'Opening', { ...pattern, mode: 'current', filter: '' });
  updateSearch(storage, 'Notes');
  expect(readSearches(storage)).toEqual([
    { ...pattern, name: 'Opening', mode: 'current', filter: '' },
  ]);
});
test('storage bounds, invalid entries and failed writes leave the original data intact', () => {
  const storage = fixture();
  const request = { mode: 'text', filter: '', query: 'a', comments: false } as const;
  for (let i = 0; i < 32; i++) updateSearch(storage, String(i), request);
  expect(() => updateSearch(storage, 'extra', request)).toThrow(RangeError);
  updateSearch(storage, '0', request);
  const before = storage.getItem();
  expect(() =>
    updateSearch(
      {
        ...storage,
        setItem() {
          throw Error('full');
        },
      },
      '0',
    ),
  ).toThrow('full');
  expect(storage.getItem()).toBe(before);
  for (const raw of [
    '{',
    '[null]',
    JSON.stringify([{ ...request, name: 'a', comments: 'false' }]),
    JSON.stringify([
      { ...request, name: 'a' },
      { ...request, name: 'a' },
    ]),
  ]) {
    storage.setItem('', raw);
    expect(() => updateSearch(storage, 'new', request)).toThrow();
    expect(storage.getItem()).toBe(raw);
  }
});
