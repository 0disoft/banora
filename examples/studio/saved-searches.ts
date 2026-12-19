export type ResearchQuery =
  | {
      mode: 'current' | 'all';
      shape: string;
      region: boolean;
      rotate: boolean;
      reflect: boolean;
      filter: string;
    }
  | { mode: 'text'; query: string; comments: boolean; filter: string };
export type SavedSearch = ResearchQuery & { name: string };
const key = 'banora.studio.saved-searches.v1';

function valid(item: unknown): item is SavedSearch {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
  const fields = new Map(Object.entries(item));
  const name = fields.get('name'),
    filter = fields.get('filter'),
    mode = fields.get('mode');
  if (
    typeof name !== 'string' ||
    !name.trim() ||
    name !== name.trim() ||
    name.length > 64 ||
    typeof filter !== 'string' ||
    filter.length > 512
  )
    return false;
  if (mode === 'text') {
    const query = fields.get('query');
    return (
      fields.size === 5 &&
      typeof query === 'string' &&
      !!query.trim() &&
      query.length <= 512 &&
      typeof fields.get('comments') === 'boolean'
    );
  }
  const shape = fields.get('shape');
  if (
    fields.size !== 7 ||
    (mode !== 'current' && mode !== 'all') ||
    typeof shape !== 'string' ||
    shape.length > 2756 ||
    !['region', 'rotate', 'reflect'].every((k) => typeof fields.get(k) === 'boolean')
  )
    return false;
  const rows = shape.split('\n');
  return (
    rows.length <= 52 &&
    /[XO.]/.test(shape) &&
    rows.every((row) => row.length === rows[0]!.length && /^[XO.?]{1,52}$/.test(row))
  );
}
export function readSearches(storage: Pick<Storage, 'getItem' | 'setItem'>): SavedSearch[] {
  const raw = storage.getItem(key);
  if (raw === null) return [];
  if (raw.length > 180000) throw Error('Oversized searches');
  const list: unknown = JSON.parse(raw);
  if (
    !Array.isArray(list) ||
    list.length > 32 ||
    !list.every(valid) ||
    new Set(list.map((item) => item.name)).size !== list.length
  )
    throw Error('Invalid saved searches');
  return list;
}
export function updateSearch(
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  name: string,
  query?: ResearchQuery,
) {
  const items = readSearches(storage).filter((item) => item.name !== name);
  if (query) {
    const item = { ...query, name };
    if (!valid(item) || items.length >= 32) throw RangeError('Invalid or full search list');
    items.push(item);
  }
  const data = JSON.stringify(items);
  if (data.length > 180000) throw RangeError('Oversized searches');
  storage.setItem(key, data);
  return items;
}
