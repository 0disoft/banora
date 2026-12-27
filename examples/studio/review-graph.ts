import type { AnalysisReviewPosition } from '@0disoft/banora/analysis';

const ns = 'http://www.w3.org/2000/svg';

export function createReviewGraph(
  svg: SVGSVGElement,
  metric: 'winProbabilityBlack' | 'scoreLeadBlack',
) {
  const baseline = document.createElementNS(ns, 'line');
  baseline.setAttribute('x1', '8');
  baseline.setAttribute('x2', '348');
  baseline.setAttribute('y1', '42');
  baseline.setAttribute('y2', '42');
  baseline.setAttribute('class', 'review-guide');
  const line = document.createElementNS(ns, 'path');
  const ticks = document.createElementNS(ns, 'g');
  svg.append(baseline, line, ticks);
  const marks = new Map<number, SVGCircleElement>();
  let prior: readonly AnalysisReviewPosition[] = [];
  let active = -1,
    limit = 1,
    caption = '';
  return (rows: readonly AnalysisReviewPosition[], selected: number, position: string) => {
    if (active !== selected) {
      marks.get(active)?.setAttribute('r', '3');
      marks.get(selected)?.setAttribute('r', '4');
      active = selected;
    }
    const changed = (row: AnalysisReviewPosition, i: number) =>
      row.result !== prior[i]?.result || row.breakBefore !== prior[i]?.breakBefore;
    const intervals = Math.min(4, rows.length - 1);
    const tickIndex = (i: number) =>
      intervals ? Math.round((i * (rows.length - 1)) / intervals) : 0;
    let updateTicks = rows.length !== prior.length;
    for (let i = 0; i <= intervals && !updateTicks; i++) {
      const index = tickIndex(i);
      updateTicks = rows[index]?.moveNumber !== prior[index]?.moveNumber;
    }
    if (!updateTicks && caption === position && (rows === prior || !rows.some(changed))) return;
    const win = metric === 'winProbabilityBlack';
    const scale = win
      ? 1
      : Math.max(1, ...rows.map((row) => Math.abs(row.result?.root.scoreLeadBlack ?? 0)));
    const resize = limit !== scale || rows.length !== prior.length;
    const step = 340 / Math.max(rows.length - 1, 1);
    if (updateTicks) {
      ticks.replaceChildren();
      for (let i = 0; i <= intervals; i++) {
        const index = tickIndex(i);
        const tick = document.createElementNS(ns, 'text');
        tick.setAttribute('x', String(8 + index * step));
        tick.setAttribute('y', '96');
        tick.setAttribute('text-anchor', i === 0 ? 'start' : i === intervals ? 'end' : 'middle');
        tick.textContent = String(rows[index]!.moveNumber);
        ticks.append(tick);
      }
    }
    let path = '',
      continuous = false;
    for (const [i, mark] of marks)
      if (!rows[i]?.result) {
        mark.remove();
        marks.delete(i);
      }
    for (const [i, row] of rows.entries()) {
      const value = row.result?.root[metric];
      if (row.breakBefore || value === undefined) continuous = false;
      if (value === undefined) continue;
      const x = 8 + i * step,
        y = (win ? 1 - value : (1 - value / scale) / 2) * 68 + 8;
      path += (continuous ? 'L' : 'M') + x.toFixed(2) + ',' + y.toFixed(2);
      continuous = true;
      let mark = marks.get(i);
      if (!mark) {
        mark = document.createElementNS(ns, 'circle');
        mark.dataset.index = String(i);
        mark.setAttribute('r', i === selected ? '4' : '3');
        mark.append(document.createElementNS(ns, 'title'));
        marks.set(i, mark);
        svg.append(mark);
      }
      if (resize || changed(row, i)) {
        mark.setAttribute('cx', String(x));
        mark.setAttribute('cy', String(y));
      }
      if (caption !== position || changed(row, i))
        mark.firstElementChild!.textContent =
          position +
          ' ' +
          (i + 1) +
          ' · ' +
          (win ? (100 * value).toFixed(1) + '%' : value.toFixed(1));
    }
    if (line.getAttribute('d') !== path) line.setAttribute('d', path);
    prior = rows;
    limit = scale;
    caption = position;
  };
}
