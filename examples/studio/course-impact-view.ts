import type { CourseRevisionImpact } from '@0disoft/banora/course';
import { getUiLocale } from '../ui-language.js';

const messages = {
  title: ['Course title changed', '수업 제목 변경'],
  chapterTitle: ['Chapter title changed', '장 제목 변경'],
  empty: [
    'No changes to source references or selected material.',
    '원본 참조와 선택 자료에 변경이 없습니다.',
  ],
  added: ['Added', '추가'],
  removed: ['Removed', '제거'],
  order: ['Order changed', '순서 변경'],
  source: ['Source changed', '원본 변경'],
  selection: ['Selection changed', '선택 변경'],
  deselected: ['Removed from selection', '선택에서 제외'],
  reselect: ['Reselection required', '다시 선택 필요'],
  position: ['Position changed', '국면 변경'],
  caption: ['Caption changed', '캡션 변경'],
  comment: ['Comment changed', '해설 변경'],
  grading: ['Grading changed', '채점 기준 변경'],
  material: ['Puzzle content changed', '퍼즐 내용 변경'],
  remaining: ['Still used by chapters', '이 원본을 계속 사용하는 장'],
  publication: ['Published edition', '발행 판본'],
  practice: ['Practice', '개인 연습'],
  noPublications: [
    'No recorded publications reference the changed sources.',
    '변경된 원본을 참조하는 기록된 발행본이 없습니다.',
  ],
} as const;

export function renderCourseImpact(root: HTMLElement, impact?: CourseRevisionImpact) {
  root.hidden = !impact;
  root.replaceChildren();
  if (!impact) return;
  const label = (key: keyof typeof messages) => messages[key][getUiLocale() === 'ko' ? 1 : 0];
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
    list(chapter.items.map((row) => [row.label, ...row.changes.map(label)].join(' · ')));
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
  if (impact.sources.length && !impact.publications.length) paragraph(label('noPublications'));
}
