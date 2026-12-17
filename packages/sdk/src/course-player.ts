import { CourseLessonCompiler } from './course.js';
import type { PreparedCourseLesson } from './course.js';
import { preparedLessons } from './course-material.js';
import { showLesson } from './course-player-view.js';
import type { CoursePlayerSettings } from './course-player-view.js';
import type { CourseReviewSession } from './course-review-session.js';

export { CourseProgressStore } from './course-progress-store.js';
export { CourseLearningHistory } from './course-learning-history.js';
export type { LearningEvent } from './course-learning-history.js';
export { CourseReviewSession, learningBackupBytes } from './course-review-session.js';
export type {
  CourseMastery,
  ReviewPolicy,
  ReviewStorage,
  ReviewSize,
  ReviewMode,
} from './course-review-session.js';
export type { CoursePlayerStore, CoursePlayerSettings } from './course-player-view.js';
export type { ProgressEvent, PuzzleProgress, PuzzleProgressKey } from './course-progress.js';
export { progressKey } from './course-progress.js';

export interface CoursePlayerOptions extends CoursePlayerSettings {
  readonly course: Blob | PreparedCourseLesson;
  readonly onError?: (error: unknown) => void;
}
export interface CoursePlayer {
  readonly ready: Promise<void>;
  readonly session: CourseReviewSession | undefined;
  dispose(): void;
}
const mounts = new WeakMap<HTMLElement, CoursePlayer>();
/** Own a shadow-isolated lesson until disposal, including asynchronous opening. */
export function mountCoursePlayer(host: HTMLElement, options: CoursePlayerOptions): CoursePlayer {
  mounts.get(host)?.dispose();
  const container = document.createElement('div');
  const root = container.attachShadow({ mode: 'open' });
  const main = document.createElement('main');
  main.id = 'lesson';
  root.append(main);
  host.append(container);
  const lifecycle = new AbortController();
  const { signal } = lifecycle;
  const { course, onError, ...settings } = options;
  let session: CourseReviewSession | undefined;
  async function open() {
    const compiler = new CourseLessonCompiler();
    const prepared =
      course instanceof Blob ? await compiler.prepare(await compiler.open(course)) : course;
    if (signal.aborted) return;
    const output = preparedLessons.get(prepared);
    if (!output) throw new TypeError('Invalid prepared course lesson');
    const review = await showLesson(main, output.lesson, output.learning, settings, signal);
    if (!signal.aborted) session = review;
  }
  const ready = Promise.resolve()
    .then(() => {
      if (!signal.aborted) return open();
    })
    .catch((error) => {
      if (signal.aborted) return;
      player.dispose();
      throw error;
    });
  const player: CoursePlayer = {
    ready,
    get session() {
      return session;
    },
    dispose() {
      if (signal.aborted) return;
      mounts.delete(host);
      session = undefined;
      lifecycle.abort();
      container.remove();
    },
  };
  mounts.set(host, player);
  if (onError) void ready.catch(onError);
  return player;
}
