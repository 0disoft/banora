import type { CourseRevisionImpact } from '@0disoft/banora/course';
import { featureText } from '../ui-language.js';

export function renderCourseImpact(
  root: HTMLElement,
  impact?: CourseRevisionImpact,
  hasHistory = true,
) {
  root.hidden = !impact;
  root.replaceChildren();
  if (!impact) return;
  const label = featureText('impact');
  const paragraph = (text: string) => {
    const node = document.createElement('p');
    node.textContent = text;
    root.append(node);
  };
  function list(rows: readonly string[]) {
    if (!rows.length) return;
    const list = document.createElement('ul');
    for (const text of rows) {
      const node = document.createElement('li');
      node.textContent = text;
      list.append(node);
    }
    root.append(list);
  }
  if (impact.titleChanged) paragraph(label('title'));
  if (!impact.chapters.length && !impact.titleChanged) paragraph(label('empty'));
  for (const chapter of impact.chapters) {
    paragraph(
      [
        chapter.title,
        ...chapter.changes.map((kind) => label(kind === 'title' ? 'chapterTitle' : kind)),
      ].join(' · '),
    );
    list(
      chapter.items.map((row) =>
        [row.label, ...row.changes.map((change) => label(change))].join(' · '),
      ),
    );
  }
  list(
    impact.sources
      .filter(({ remainingChapters }) => remainingChapters.length)
      .map(({ sha256, remainingChapters }) =>
        [label('remaining'), sha256.slice(0, 12), ...remainingChapters].join(' · '),
      ),
  );
  list(
    impact.publications.map(({ publication, title, chapters }) =>
      [
        label('publication'),
        title,
        publication.editionId.slice(0, 12),
        publication.assignmentId ?? label('practice'),
        ...chapters,
      ].join(' · '),
    ),
  );
  if (!hasHistory) paragraph(label('unconfirmed'));
  else if (impact.sources.length && !impact.publications.length) paragraph(label('noPublications'));
}
