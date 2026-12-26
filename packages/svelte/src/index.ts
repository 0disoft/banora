import type { DocumentSession } from '@0disoft/banora/automation';
import { readable } from 'svelte/store';
import type { RecordController } from '@0disoft/banora';

export { default as Board } from './Board.svelte';
export { default as Viewer } from './Viewer.svelte';
export { default as ControlledBoard } from './ControlledBoard.svelte';
export type { ControlledBoardProps } from './types.js';
export type { BoardProps, ViewerProps } from './types.js';

export function createRecordStore(controller: RecordController) {
  return readable(controller.getState(), (set) => controller.subscribe(set));
}

export function createDocumentStore(controller: DocumentSession) {
  return readable(controller.getSnapshot(), (set) => {
    const unsubscribe = controller.subscribe(set);
    set(controller.getSnapshot());
    return unsubscribe;
  });
}
