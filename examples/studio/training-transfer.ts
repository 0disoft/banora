import { trainingLimits } from './training-database.js';
import { pointToSgf } from '@0disoft/banora/sgf';
import { featureText } from '../ui-language.js';
import { selectedTraining, previewTraining, restoreTraining, projected } from './training-store.js';
import type { TrainingSummary, TrainingBundle, Decision, TrainingItem } from './training-store.js';

const t = featureText('training');
export function mountTransfer(
  host: HTMLElement,
  items: () => TrainingSummary[],
  current: () => boolean,
  refresh: () => Promise<void>,
) {
  const el = <K extends keyof HTMLElementTagNameMap>(name: K, text = '') => {
    const node = document.createElement(name);
    node.textContent = text;
    return node;
  };
  const button = (id: string) => {
    const b = el('button');
    b.type = 'button';
    b.className = 'button';
    b.id = 'training-' + id;
    return b;
  };
  const backup = button('backup'),
    restore = button('restore'),
    cancel = button('cancel'),
    apply = button('apply'),
    all = button('all');
  const file = el('input');
  file.type = 'file';
  file.accept = '.banora-training';
  file.hidden = true;
  file.id = 'training-file';
  const bar = el('div'),
    panel = el('div'),
    rows = el('div'),
    status = el('p'),
    warning = el('p'),
    total = el('p');
  bar.className = 'review-actions';
  status.id = 'training-transfer-status';
  status.setAttribute('role', 'status');
  panel.id = 'training-transfer-panel';
  rows.id = 'training-options';
  total.setAttribute('aria-live', 'polite');
  bar.append(backup, restore, file);
  panel.append(warning, all, rows, total, apply, cancel);
  host.append(bar, status, panel);
  let generation = 0,
    worker: Worker | undefined;
  function reset() {
    all.disabled = cancel.disabled = false;
    rows.onchange = null;
    generation++;
    worker?.terminate();
    worker = undefined;
    panel.hidden = true;
    all.hidden = true;
    apply.disabled = true;
    apply.onclick = null;
    all.onclick = null;
    rows.replaceChildren();
    total.textContent = '';
    status.textContent = '';
    backup.disabled = restore.disabled = false;
  }
  function translate() {
    reset();
    backup.textContent = t('backup');
    restore.textContent = t('restore');
    cancel.textContent = t('cancel');
    all.textContent = t('all');
    warning.textContent = t('privacy');
  }
  translate();
  cancel.onclick = () => {
    reset();
    backup.focus();
  };
  function start() {
    reset();
    panel.hidden = false;
    backup.disabled = restore.disabled = true;
    const token = generation;
    return () => token === generation && current();
  }
  function fail(message: string) {
    reset();
    status.textContent = message;
  }
  function run(
    data: Blob | TrainingBundle,
    valid: () => boolean,
    done: (value: Blob | TrainingBundle) => Promise<void>,
  ) {
    status.textContent = t('checking');
    apply.disabled = true;
    const invalid = () => {
      if (valid()) fail(t('errors') + ' 1 · ' + t('invalid'));
    };
    try {
      worker = new Worker(new URL('./training-file-worker.ts', import.meta.url), {
        type: 'module',
      });
      const unavailable = () => {
        if (valid()) fail(t('retryTransfer'));
      };
      worker.onerror = worker.onmessageerror = unavailable;
      worker.onmessage = ({ data }: MessageEvent<Blob | TrainingBundle | null>) => {
        if (!valid()) return;
        worker?.terminate();
        worker = undefined;
        if (!data) return invalid();
        void done(data).catch(() => {
          if (valid()) fail(t('retryTransfer'));
        });
      };
      worker.postMessage(data);
    } catch {
      if (valid()) fail(t('retryTransfer'));
    }
  }
  const label = (i: TrainingSummary) =>
    [i.filename, '#' + i.moveNumber, i.tag, t('stage') + (i.progress?.stage ?? 0)]
      .filter(Boolean)
      .join(' · ');
  const size = (count: number, bytes: number) => count + ' SGF · ' + bytes.toLocaleString() + ' B';
  backup.onclick = () => {
    const selected = items();
    if (!selected.length) {
      fail(t('empty'));
      return;
    }
    const valid = start();
    all.hidden = false;
    apply.textContent = t('download');
    const boxes = selected.map((i) => {
      const row = el('label'),
        box = el('input');
      box.type = 'checkbox';
      row.append(box, ' ' + label(i));
      rows.append(row);
      return box;
    });
    const chosen = () => selected.filter((_, i) => boxes[i]!.checked);
    function update() {
      const entries = chosen();
      const unique = new Map(entries.map((i) => [i.digest, i.sourceBytes]));
      total.textContent =
        entries.length +
        ' / ' +
        selected.length +
        ' · ' +
        size(
          unique.size,
          [...unique.values()].reduce((a, b) => a + b, 0),
        );
      apply.disabled = !entries.length;
    }
    all.onclick = () => {
      const checked = !boxes.every((box) => box.checked);
      for (const box of boxes) box.checked = checked;
      update();
    };
    rows.onchange = update;
    update();
    boxes[0]?.focus();
    apply.onclick = async () => {
      apply.disabled = true;
      all.disabled = true;
      for (const box of boxes) box.disabled = true;
      try {
        const bundle = await selectedTraining(chosen());
        if (!valid()) return;
        run(bundle, valid, async (output) => {
          if (!(output instanceof Blob)) throw Error();
          downloadFile(output);
          reset();
          backup.focus();
        });
      } catch {
        if (valid()) fail(t('retryTransfer'));
      }
    };
  };
  restore.onclick = () => file.click();
  file.onchange = () => {
    const input = file.files?.[0];
    file.value = '';
    if (!input || !current()) return;
    const valid = start();
    apply.textContent = t('apply');
    run(input, valid, async (output) => {
      if (output instanceof Blob) throw Error();
      const bundle = output;
      const preview = await previewTraining(bundle);
      if (!valid()) return;
      const choices = new Map<string, Decision>();
      const description = (item: TrainingItem) =>
        [
          label(item),
          item.digest.slice(0, 12),
          item.engine.engine,
          item.tree.children?.some((child) => child.id === 'played') ? t('wrong') : '',
          item.progress ? new Date(item.progress.lastAttempt).toLocaleString() : '',
          item.approved
            .map((c) =>
              c.principalVariation.map((m) => (m ? pointToSgf(m) : t('pass'))).join(' → '),
            )
            .join(', '),
        ]
          .filter(Boolean)
          .join(' · ');
      status.textContent = [
        t('added') + ' ' + preview.added,
        t('same') + ' ' + preview.identical,
        t('conflicts') + ' ' + preview.conflicts.length,
        t('errors') + ' 0',
      ].join(' · ');
      function update() {
        const { usage, count, full, writes } = projected(preview, bundle, choices);
        total.textContent =
          t('projected') +
          ' ' +
          count +
          ' / ' +
          trainingLimits.items +
          ' · ' +
          size(Object.keys(usage.references).length, usage.bytes) +
          ' / ' +
          trainingLimits.bytes / 1048576 +
          ' MiB' +
          (full ? ' · ' + t('full') : '');
        apply.disabled = full || choices.size !== preview.conflicts.length || !writes.length;
      }
      const localIds = new Set(preview.local.map((item) => item.id));
      for (const incoming of bundle.items) {
        if (!localIds.has(incoming.id)) rows.append(el('p', t('added') + ' · ' + label(incoming)));
      }
      for (const old of preview.conflicts) {
        const incoming = bundle.items.find((i) => i.id === old.id)!;
        const row = el('label'),
          select = el('select');
        row.append(
          el('span', t('keep') + ' · ' + description(old)),
          el('span', t('replace') + ' · ' + description(incoming)),
        );
        select.add(new Option(t('pending'), ''));
        select.add(new Option(t('keep'), 'keep'));
        select.add(new Option(t('replace'), 'replace'));
        select.onchange = () => {
          if (select.value === 'keep' || select.value === 'replace')
            choices.set(old.id, select.value);
          else choices.delete(old.id);
        };
        row.append(select);
        rows.append(row);
      }
      rows.onchange = update;
      update();
      apply.onclick = async () => {
        if (!valid() || apply.disabled) return;
        apply.disabled = true;
        cancel.disabled = true;
        for (const select of rows.querySelectorAll('select')) select.disabled = true;
        try {
          const n = await restoreTraining(preview, bundle, choices, valid);
          if (!valid()) return;
          reset();
          status.textContent = t('restored') + ' ' + n;
          restore.focus();
          await refresh();
        } catch (error) {
          if (valid())
            fail(
              t(
                error instanceof DOMException && error.name === 'InvalidStateError'
                  ? 'changedTraining'
                  : 'retryTransfer',
              ),
            );
        }
      };
    });
  };
  function downloadFile(output: Blob) {
    const url = URL.createObjectURL(output);
    const link = el('a');
    link.href = url;
    link.download = 'personal.banora-training';
    try {
      link.click();
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    }
  }
  async function backupOne(entry: TrainingSummary, active: () => boolean, done: () => void) {
    const valid = start();
    status.textContent = t('checking');
    total.textContent = size(1, entry.sourceBytes);
    try {
      const bundle = await selectedTraining([entry]);
      if (!valid()) return;
      run(bundle, valid, async (output) => {
        if (!(output instanceof Blob)) throw Error();
        if (active()) {
          downloadFile(output);
          reset();
          done();
        } else reset();
      });
    } catch {
      if (valid()) fail(t('retryTransfer'));
    }
  }
  return { reset, translate, backupOne };
}
