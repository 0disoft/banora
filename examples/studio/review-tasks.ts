import type {
  AnalysisReview,
  AnalysisReviewCache,
  ReviewSelection,
} from '@0disoft/banora/analysis';
import type { StudioWorkspace, StudioTabTask } from './workspace.js';
import type { StudioKataGoConnection } from './katago-connection.js';

export class ReviewTasks {
  owner?: StudioTabTask;
  file?: StudioTabTask;
  constructor(
    private readonly workspace: StudioWorkspace,
    private readonly render: () => void,
  ) {}
  acquire(reset: () => void) {
    if (this.owner?.current()) return this.owner;
    const task = this.workspace.beginTask('review');
    this.owner = task;
    task.signal.addEventListener(
      'abort',
      () => {
        if (this.owner === task) {
          this.owner = undefined;
          reset();
        }
      },
      { once: true },
    );
    return task;
  }
  async transfer(action: (task: StudioTabTask) => Promise<void>, failure: () => void) {
    const task = this.workspace.beginTask('review-io');
    this.file = task;
    const clear = () => {
      if (this.file === task) {
        this.file = undefined;
        this.render();
      }
    };
    task.signal.addEventListener('abort', clear, { once: true });
    this.render();
    try {
      await action(task);
    } catch {
      if (task.current()) failure();
    } finally {
      task.finish();
      task.signal.removeEventListener('abort', clear);
      clear();
    }
  }
}

export async function executeReview(
  task: StudioTabTask,
  local: StudioKataGoConnection,
  source: AnalysisReview,
  selection: ReviewSelection & { cache?: AnalysisReviewCache },
  start: (proven: boolean) => void,
  progress: () => void,
) {
  const provider = await local.connect();
  if (!task.current()) return;
  const engine = await local.identify();
  if (!task.current()) return;
  if (source.engine && JSON.stringify(source.engine) !== JSON.stringify(engine)) return 'mismatch';
  start(Boolean(engine));
  if (!task.current()) return;
  await source.run(provider, engine, progress, selection);
  if (!task.current()) return;
  if (local.state === 'unavailable') return 'interrupted';
  if (!source.engine && source.readyCount) return 'unverified';
  if (source.rows.some((row) => row.status === 'error')) return 'incomplete';
  return source.rows.some((row) => row.status === 'queued') ? 'partial' : 'complete';
}
