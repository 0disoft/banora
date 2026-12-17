import { showLesson } from './course-player-view.js';
import type { CourseLearning, CourseLesson } from './course.js';
const main = document.querySelector<HTMLElement>('#lesson')!;
const locale = document.documentElement.lang === 'ko' ? 'ko' : 'en';
const lifecycle = new AbortController();
window.addEventListener('pagehide', (event) => {
  if (!event.persisted) lifecycle.abort();
});
function loadData<T>(id: string): T | undefined {
  const node = document.getElementById(id);
  if (!node) return;
  const data = JSON.parse(node.textContent ?? '') as T;
  node.remove();
  return data;
}

void (async () => {
  try {
    const lesson = loadData<CourseLesson>('lesson-data');
    if (!lesson) throw new TypeError('Invalid lesson');
    await showLesson(
      main,
      lesson,
      loadData<CourseLearning>('lesson-learning'),
      { locale, preview: main.hasAttribute('data-preview') },
      lifecycle.signal,
      true,
    );
  } catch {
    lifecycle.abort();
    main.textContent =
      locale === 'ko' ? '수업 자료를 열 수 없습니다.' : 'Could not open the lesson.';
  }
})();
