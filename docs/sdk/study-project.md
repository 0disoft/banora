# Study Projects

Studio's **Study project** menu action opens the active board's project.
Use **Add current position** or select a row in **Review game** and choose
**Add position to study**. Use **Attach review to study** to include a review
with verified engine provenance. **Create puzzle here** opens the existing
puzzle author at a listed position. Mark the answer outcomes, feedback and
opponent responses, then choose **Add to study project**. Existing authored
puzzle files can also be attached directly. Use the up and down buttons to
set the order of positions and puzzles.

**Download project** saves a reusable local JSON file. Open that file with
**Open project**. To include an older Studio draft, restore it from **Local
drafts** and start the study from that board. A successful project open
starts a fresh controller session with the saved checkpoint's selected
variation and dirty baseline. While a record is open, downloading or
publishing a project leaves its SGF, Undo history and export baseline intact.
Download project changes before closing the tab.

An attached review checked during open can be reused when publishing from
the same record and play policy. A different record or policy requires
validating the attachment again. The archive still counts toward the project
size limit.

## Headless API

The package root and `@0disoft/banora/study-project` export the same entrypoints.

- `createStudyProject(controller, options)` snapshots the checkpoint and
  validates it and the attachments in an isolated controller.
- `openStudyProject(text)` returns the validated immutable project. A host can
  adopt `project.checkpoint` with the usual `loadCheckpoint` replacement policy.
  Open an attached review with `AnalysisReview.open(controller, project.review.settings, project.review.archive)`
  after adopting the checkpoint. Open and replay work offline.
- `openStudyProject(text, { onCheckpoint })` calls the observer with a frozen
  checkpoint envelope before SGF and attachment validation finishes. Studio
  starts controller preparation in parallel and waits for both results before
  offering to replace the active board.
- `serializeStudyProject(project)` writes UTF-8 JSON text for a validated
  project. `exportStudyProject(text)` publishes a saved project, and
  `exportStudyProject(controller, options)` publishes a snapshot of the
  current board. Both use the same position and attachment validation.
- `exportStudySnapshot(snapshot)` publishes a live checkpoint created by the
  SDK together with its study options. The saved baseline counts toward the
  project size limit. Publishing validates the current SGF, positions and
  attachments and renders from that edition. Use `exportStudyProject(text)`
  to check and publish a saved file, including its baseline SGF.

`banora.study-project/v1` contains a title, a checkpoint v1, ordered
`{ target, caption? }` entries, ordered puzzle v1 JSON strings, and an
optional review v1 JSON string and its original analysis settings. Each
target is a distinct locator in the saved SGF. Review contexts must match
the saved checkpoint and engine metadata. Puzzle IDs must be unique
without regard to case.

The project file limit is 32 MiB in UTF-8. Titles allow 100 UTF-16 code units,
captions allow 120, and projects allow up to 32 positions and 8 puzzles.
Position paths share a 100,000-step budget and puzzle texts share 1 MiB.
The nested checkpoint and review keep their own validation and limits.
An empty project can be saved. Publishing requires at least one position
or puzzle.

## Print and Embedding

**Publish materials** produces `banora.study-materials/v1`. Its `book` holds
the same A4 SVG pages, manifest and exact puzzle file texts as a diagram
book. A puzzle-only project has a null `book` and playable puzzle embed
data. Studio downloads individual SVG pages as well as the whole bundle.
The CLI writes that bundle with `banora study-export --input lesson.banora-study.json --output lesson.materials.json`.

The bundle's `embed` object is also available by itself from Studio.
`banora.study-embed/v1` includes the complete current SGF, its rules and
selection, ordered study positions, and the playable v1 fields of each
puzzle. Check game comments and other SGF content before publishing. The
checkpoint baseline and saved analysis archive stay in the project file.

Pass the embed's data to the existing widgets. Keep the returned views
and controller for disposal on unmount.

```ts
import { RecordController } from '@0disoft/banora/controller';
import { recordNodeAt } from '@0disoft/banora/sgf';
import { mountViewer } from '@0disoft/banora/viewer';
import { mountPuzzle } from '@0disoft/banora/puzzle-view';
import type { StudyMaterials } from '@0disoft/banora/study-project';

export function mountLesson(
  embed: StudyMaterials['embed'],
  boardHost: HTMLElement,
  puzzleHost: HTMLElement,
) {
  const { sgf, rules, selection, editable } = embed.viewer;
  const controller = new RecordController({ sgf, rules });
  const selected = recordNodeAt(controller.getState().record, selection);
  if (selected) controller.goTo(selected.id);
  const viewer = mountViewer(boardHost, { controller, editable });
  const first = embed.puzzles[0];
  const puzzle = first && mountPuzzle(puzzleHost, { definition: first.definition });
  return () => {
    puzzle?.dispose();
    viewer.dispose();
    controller.dispose();
  };
}
```
