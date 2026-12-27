import type { AnalysisReview, AnalysisReviewMeasurement } from '@0disoft/banora/analysis';
import { pointToSgf, serializeSgf } from '@0disoft/banora/sgf';
import type { Point } from '@0disoft/banora/core';
import { featureText, getUiLocale } from '../ui-language.js';
import type { StudioTabTask } from './workspace.js';
import { saveApprovals, type Approval, type TrainingSummary } from './training-store.js';
import { trainingLimits } from './training-database.js';
const t = featureText('training');
const vertex = (point: Point | null) => (point ? pointToSgf(point) : t('pass'));
type Evidence = Approval['evidence'];
export function showLines(data: Evidence, caption: HTMLElement, lines: HTMLElement) {
  caption.textContent =
    t('recordedMove') +
    ' ' +
    vertex(data.played.move) +
    ' · −' +
    data.loss.toFixed(2) +
    ' · ' +
    data.engine.engine +
    ' · ' +
    t('recommendation') +
    vertex(data.candidates.find((c) => c.scoreLoss === 0)!.move);
  data.candidates.forEach((candidate, i) => {
    if (!candidate.visits) return;
    const row = document.createElement('div'),
      label = document.createElement('label'),
      box = document.createElement('input');
    box.type = 'checkbox';
    box.value = String(i);
    const pv = candidate.principalVariation.length
      ? candidate.principalVariation.slice(0, 31)
      : [candidate.move];
    const depth = document.createElement('select');
    depth.setAttribute('aria-label', t('approvedLength') + ' ' + vertex(candidate.move));
    for (let n = 1; n <= pv.length; n++)
      depth.add(new Option(pv.slice(0, n).map(vertex).join(' → '), String(n)));
    label.append(
      box,
      ' ' +
        vertex(candidate.move) +
        ' · −' +
        candidate.scoreLoss.toFixed(2) +
        ' · ' +
        candidate.visits +
        t('visits') +
        ' · ' +
        t('blackLead') +
        candidate.scoreLeadBlack.toFixed(2) +
        ' ',
    );
    row.className = 'training-answer';
    row.append(label, depth);
    lines.append(row);
  });
}
export function answerLength(box: HTMLInputElement) {
  return box.closest('.training-answer')!.querySelector('select')!;
}
export function readLines(data: Evidence, lines: HTMLElement) {
  return Array.from(lines.querySelectorAll<HTMLInputElement>('input:checked')).map((box) => {
    const candidate = data.candidates[Number(box.value)]!;
    const depth = Number(answerLength(box).value);
    return {
      ...candidate,
      principalVariation: candidate.principalVariation.length
        ? candidate.principalVariation.slice(0, depth)
        : [candidate.move],
    };
  });
}

export interface BatchMove {
  index: number;
  number: number;
  loss: number;
  estimate?: AnalysisReviewMeasurement;
}

export function mountBatch(
  host: HTMLElement,
  current: () => boolean,
  library: () => TrainingSummary[],
  refresh: () => Promise<void>,
) {
  host.innerHTML =
    '<button type="button" class="button" id="training-pick"></button><section hidden><div class="training-queue"></div><div class="review-actions"><button type="button" class="button primary" id="training-save-batch"></button><button type="button" class="button" id="training-cancel-batch"></button></div></section><p role="status"></p>';
  const pick = host.querySelector('button')!,
    panel = host.querySelector('section')!,
    list = panel.querySelector('div')!,
    status = host.querySelector('p')!;
  const save = panel.querySelector<HTMLButtonElement>('#training-save-batch')!,
    cancel = panel.querySelector<HTMLButtonElement>('#training-cancel-batch')!;
  const selected = new Map<
    number,
    {
      data?: Evidence;
      error?: string;
      lines: HTMLElement;
      wrong: HTMLInputElement;
      note: HTMLElement;
    }
  >();
  let task: StudioTabTask | undefined,
    review: AnalysisReview | undefined,
    moves: BatchMove[] = [],
    locale = '',
    version = 0,
    saving = false;
  function reset() {
    version++;
    list.inert = false;
    cancel.disabled = false;
    selected.clear();
    list.replaceChildren();
    panel.hidden = true;
    pick.hidden = false;
    status.textContent = '';
    saving = false;
  }
  function sync() {
    if (panel.hidden || saving) return;
    const existing = new Set(library().map((item) => item.id));
    const seen = new Set<string>();
    let ready = 0;
    for (const row of selected.values()) {
      const { data, lines, wrong, note } = row;
      if (!data) {
        note.textContent = row.error ?? t('checking');
        continue;
      }
      const approved = readLines(data, lines);
      wrong.disabled = approved.some((c) => vertex(c.move) === vertex(data.played.move));
      if (wrong.disabled) wrong.checked = false;
      if (existing.has(data.id) || seen.has(data.id)) note.textContent = t('duplicate');
      else if (!approved.length || approved.length > 32) note.textContent = t('needsAnswer');
      else {
        note.textContent = '';
        ready++;
      }
      seen.add(data.id);
    }
    const remaining = trainingLimits.items - existing.size;
    save.disabled = !ready || ready !== selected.size || selected.size > remaining;
    save.textContent = t('add') + ' · ' + ready + ' / ' + selected.size;
    status.textContent =
      selected.size > remaining
        ? t('full')
        : t('remaining') + ' ' + remaining + ' / ' + trainingLimits.items;
  }
  function append(move: BatchMove, source: AnalysisReview) {
    const block = document.createElement('div'),
      label = document.createElement('label'),
      check = document.createElement('input'),
      body = document.createElement('div');
    check.type = 'checkbox';
    check.disabled = !source.engine;
    label.append(
      check,
      ' #' +
        move.number +
        ' · −' +
        move.loss.toFixed(2) +
        ' · ' +
        (move.estimate ? t('remeasured') : t('candidateLoss')),
      source.engine ? '' : ' · ' + t('unverifiedBatch'),
    );
    block.append(label, body);
    list.append(block);
    check.onchange = async () => {
      body.replaceChildren();
      selected.delete(move.index);
      if (!check.checked) {
        sync();
        return;
      }
      const caption = document.createElement('p'),
        lines = document.createElement('div'),
        wrong = document.createElement('input'),
        note = document.createElement('span');
      lines.className = 'training-candidates';
      wrong.type = 'checkbox';
      const row = { lines, wrong, note };
      selected.set(move.index, row);
      body.append(note);
      sync();
      const active = () => selected.get(move.index) === row && current();
      try {
        const data = await source.practiceSource(move.index, move.estimate);
        if (!active()) return;
        if (
          !data.candidates.some((c) => c.scoreLoss === 0) ||
          !data.candidates.some((c) => c.visits)
        )
          throw Error('Missing verified recommendation');
        showLines(data, caption, lines);
        const mark = document.createElement('label');
        mark.append(wrong, ' ' + t('wrong'));
        body.prepend(caption, lines, mark);
        selected.set(move.index, { ...row, data });
      } catch {
        if (!active()) return;
        selected.set(move.index, { ...row, error: t('unverifiedBatch') });
      }
      sync();
    };
  }
  list.onchange = sync;
  pick.onclick = () => {
    if (!current() || !review) return;
    reset();
    panel.hidden = false;
    pick.hidden = true;
    for (const move of moves) append(move, review);
    sync();
    list.querySelector('input')?.focus();
  };
  cancel.onclick = () => {
    reset();
    pick.focus();
  };
  save.onclick = async () => {
    const owner = task,
      token = version;
    const valid = () => version === token && !!owner?.current() && current();
    if (!owner || !valid() || saving) return;
    sync();
    if (save.disabled) return;
    const approvals: Approval[] = [];
    for (const { data, lines, wrong } of selected.values()) {
      if (!data) return;
      approvals.push({
        evidence: data,
        approved: readLines(data, lines),
        incorrect: wrong.checked,
      });
    }
    saving = true;
    list.inert = true;
    save.disabled = cancel.disabled = true;
    status.textContent = t('checking');
    try {
      const board = owner.target.board;
      const result = await saveApprovals(
        approvals,
        serializeSgf(board.controller.getState().record),
        board.filename,
        valid,
      );
      if (!valid()) return;
      if (result === 'saved') {
        reset();
        status.textContent = t('saved') + ' ' + approvals.length;
      }
      await refresh();
      if (valid()) {
        saving = false;
        sync();
        status.textContent = t(result);
      }
    } catch {
      if (valid()) {
        saving = false;
        sync();
        status.textContent = t('retryTransfer');
      }
    } finally {
      if (valid()) {
        saving = false;
        list.inert = false;
        cancel.disabled = false;
      }
    }
  };
  function update(
    owner: StudioTabTask | undefined,
    source: AnalysisReview | undefined,
    choices: BatchMove[],
  ) {
    if (
      task === owner &&
      review === source &&
      locale === getUiLocale() &&
      moves.length === choices.length &&
      choices.every(
        (m, i) =>
          m.index === moves[i]!.index &&
          m.loss === moves[i]!.loss &&
          m.estimate === moves[i]!.estimate,
      )
    )
      return;
    reset();
    task = owner;
    review = source;
    moves = choices;
    locale = getUiLocale();
    host.hidden = !source || !moves.length;
    pick.textContent = t('batch') + ' · ' + moves.length;
    cancel.textContent = t('cancel');
  }
  return { update, reset, sync };
}
