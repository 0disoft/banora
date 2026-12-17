/** A pass counts as a move. MN overrides this node's number even without a move. */
export function sgfMoveNumber(
  parent: number,
  hasMove: boolean,
  override: readonly string[] | undefined,
): number {
  return override ? Number(override[0]) : parent + Number(hasMove);
}
