/** A pass counts as a move. MN overrides this node's number even without a move. */
export function sgfMoveNumber(
  parent: number,
  hasMove: boolean,
  override: readonly string[] | undefined,
): number {
  return override ? Number(override[0]) : parent + Number(hasMove);
}

const pointLists = new Set([
  'AB',
  'AW',
  'AE',
  'CR',
  'SQ',
  'TR',
  'MA',
  'SL',
  'DD',
  'TB',
  'TW',
  'VW',
]);

export function isSgfPointList(key: string): boolean {
  return pointLists.has(key);
}
