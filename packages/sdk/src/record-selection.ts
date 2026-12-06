import type { ControllerState, RecordController } from './controller.js';
import { recordNodeAt } from './sgf.js';
import type { RecordLocator, SgfNode } from './sgf.js';

export const RECORD_SELECTION_LIMITS = Object.freeze({ positions: 32, pathSteps: 100_000 });

export function sameRecordSource(
  state: ControllerState,
  source: Pick<ControllerState, 'record' | 'recordGeneration'>,
): boolean {
  return state.record === source.record && state.recordGeneration === source.recordGeneration;
}

/** Resolve ordered locators before replaying positions or consulting a host. */
export function captureRecordSelection(
  controller: RecordController,
  targets: readonly RecordLocator[],
) {
  if (
    !Array.isArray(targets) ||
    !targets.length ||
    targets.length > RECORD_SELECTION_LIMITS.positions
  )
    throw new RangeError('Select between 1 and 32 record positions');
  const { record, recordGeneration } = controller.getState();
  let steps = 0;
  const nodes = new Set<SgfNode>();
  const positions = Array.from({ length: targets.length }, (_, index) => {
    const target = targets[index] as RecordLocator | undefined;
    if (!target || !Array.isArray(target.path)) throw new TypeError('Invalid record position');
    steps += target.path.length;
    if (steps > RECORD_SELECTION_LIMITS.pathSteps)
      throw new RangeError('Selected positions exceed the 100000 path step limit');
    const locator: RecordLocator = Object.freeze({
      gameIndex: target.gameIndex,
      path: Object.freeze(
        Array.from({ length: target.path.length }, (_, index): number => target.path[index]!),
      ),
    });
    const node = recordNodeAt(record, locator);
    if (!node || nodes.has(node))
      throw new RangeError('Selected record positions must exist and be distinct');
    nodes.add(node);
    return Object.freeze({ locator, nodeId: node.id });
  });
  return Object.freeze({ record, recordGeneration, positions: Object.freeze(positions) });
}
