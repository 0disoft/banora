import { createVariationTreeModel, getMoveAssessment } from '@0disoft/banora';
import type { ControllerState, SgfNode } from '@0disoft/banora';
import { formatUiMessage } from '@0disoft/banora/locale';
import type { UiMessages } from '@0disoft/banora/locale';
import { isSgfPass } from '@0disoft/banora/sgf';
import { coordinateTitle, setupNodeTitle } from './setup-editing.js';

/** Bounded outline presentation; authored controller state remains owned by Studio. */
export function createVariationTree(
  tree: HTMLElement,
  note: HTMLElement,
  onSelect: (id: string) => void,
) {
  const treeModel = createVariationTreeModel();
  const treeButtons = new Map<string, HTMLButtonElement>();
  let selectedTreeRow: HTMLDivElement | undefined;
  function nodeTitle(
    node: SgfNode,
    depth: number,
    width: number,
    height: number,
    ui: UiMessages,
  ): string {
    const value = node.properties.B?.[0] ?? node.properties.W?.[0];
    const color = node.properties.B ? ui.black : ui.white;
    if (value === undefined) {
      if (depth === 0) return ui.start;
      if (node.properties.N) return node.properties.N[0]!;
      return setupNodeTitle(node, height) ?? ui.annotation;
    }
    if (isSgfPass(value, width, height)) return formatUiMessage(ui.colorPass, { color });
    return `${color} ${coordinateTitle(value, height)}`;
  }
  function revealTreeSelection(button: HTMLButtonElement | undefined): void {
    if (!button) return;
    const bounds = tree.getBoundingClientRect(),
      selected = button.getBoundingClientRect();
    // Keep the next continuations in view during keyboard navigation and playback.
    const context = Math.min(
      selected.height * 2,
      Math.max(0, (bounds.height - selected.height) / 2),
    );
    if (selected.top < bounds.top + context || selected.bottom > bounds.bottom - context)
      tree.scrollTop +=
        selected.top - bounds.top - Math.max(0, (bounds.height - selected.height) / 2);
  }
  const observer = new ResizeObserver(() => {
    const active = tree.querySelector<HTMLButtonElement>('button[aria-current="true"]');
    if (active) revealTreeSelection(active);
  });
  observer.observe(tree);
  function render(state: ControllerState, ui: UiMessages): void {
    const describe = (
      node: SgfNode,
      depth: number,
      indent: number,
      moveNumber: number,
      branch = false,
      collapsed = false,
    ) => ({
      id: node.id,
      hasMenu: depth > 0,
      indent,
      expanded: branch && node.children.length ? !collapsed : undefined,
      color: node.properties.W ? 'white' : node.properties.B ? 'black' : 'root',
      title: `${moveNumber} · ${nodeTitle(node, depth, state.position.width, state.position.height, ui)}`,
      assessment: getMoveAssessment(node),
      hasComment: !!node.properties.C?.[0]?.trim(),
    });
    const projection = treeModel.update(state, {
      focused: true,
      presentationScope: ui,
      describe: ({ node, depth, indent, moveNumber, branch, collapsed }) =>
        describe(node, depth, indent, moveNumber, branch, collapsed),
    });
    if (!projection) return;
    const { rows, tail, reusedWindow, previousSelection } = projection;
    const fragment = document.createDocumentFragment();
    const row = (model: ReturnType<typeof describe>) => {
      const wrapper = document.createElement('div');
      wrapper.setAttribute('role', 'listitem');
      const button = document.createElement('button');
      button.dataset.node = model.id;
      if (model.hasMenu) button.setAttribute('aria-haspopup', 'menu');
      button.setAttribute('aria-current', String(model.id === state.node.id));
      button.style.paddingLeft = `${10 + Math.min(model.indent, 8) * 13}px`;
      if (model.expanded !== undefined)
        button.setAttribute('aria-expanded', String(model.expanded));
      const disclosure = document.createElement('span');
      disclosure.className = 'variation-disclosure';
      disclosure.setAttribute('aria-hidden', 'true');
      button.append(disclosure);
      const dot = document.createElement('span');
      dot.className = `tree-dot ${model.color === 'black' ? '' : model.color}`;
      const text = document.createElement('span');
      text.textContent = model.title;
      button.append(dot, text);
      const assessment = model.assessment;
      const descriptions: string[] = [];
      if (assessment) {
        const indicator = document.createElement('span');
        indicator.className = `banora-move-assessment ${assessment}`;
        indicator.title = assessment === 'good' ? ui.goodMove : ui.badMove;
        indicator.setAttribute('aria-hidden', 'true');
        descriptions.push(indicator.title);
        button.append(indicator);
      }
      if (model.hasComment) {
        const indicator = document.createElement('span');
        indicator.className = 'banora-comment-indicator';
        indicator.title = ui.hasComment;
        indicator.setAttribute('aria-hidden', 'true');
        descriptions.push(ui.hasComment);
        button.append(indicator);
      }
      if (descriptions.length) button.setAttribute('aria-description', descriptions.join(' · '));
      button.addEventListener('click', () => onSelect(model.id));
      wrapper.append(button);
      fragment.append(wrapper);
      treeButtons.set(model.id, button);
      return wrapper;
    };
    if (reusedWindow) {
      const restoreFocus = selectedTreeRow?.contains(document.activeElement) ?? false;
      if (previousSelection !== undefined)
        treeButtons.get(previousSelection)?.setAttribute('aria-current', 'false');
      if (selectedTreeRow) {
        selectedTreeRow.remove();
        if (previousSelection !== undefined) treeButtons.delete(previousSelection);
        selectedTreeRow = undefined;
      }
      const current = treeButtons.get(state.node.id);
      if (current) current.setAttribute('aria-current', 'true');
      else {
        selectedTreeRow = row(
          describe(state.node, state.path.length - 1, 0, state.position.moveNumber),
        );
        tree.append(fragment);
      }
      if (restoreFocus) treeButtons.get(state.node.id)?.focus({ preventScroll: true });
      revealTreeSelection(treeButtons.get(state.node.id));
      return;
    }
    treeButtons.clear();
    selectedTreeRow = undefined;
    for (const model of rows ?? []) row(model);
    if (tail) selectedTreeRow = row(tail);
    tree.replaceChildren(fragment);
    revealTreeSelection(treeButtons.get(state.node.id));
    note.textContent = projection.truncated ? ui.treeLimit : '';
  }
  return {
    render,
    dispose: () => observer.disconnect(),
    buttons: treeButtons as ReadonlyMap<string, HTMLButtonElement>,
    reset() {
      treeModel.reset();
      treeButtons.clear();
      selectedTreeRow = undefined;
    },
  };
}
