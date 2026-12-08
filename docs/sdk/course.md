# Course Lessons

In Studio, choose **Course lessons** from the board menu. Use **Add current
study** or **Add study files** to create ordered chapters. Give the course a
title, select a chapter, then choose the positions and puzzles to publish.
Use the up and down buttons to order chapters. **Replace source and reselect**
validates the replacement and clears the old selection for that chapter.
**Select matching puzzles** then offers the previously selected puzzle IDs
whose starting position, rules and grading match the replacement. Select the
diagrams and changed problems manually.

**Download course** saves the teacher's editable bundle. It contains the original
study project for every chapter, including each saved baseline, selected
variation, puzzle and optional review. **Download source study** recovers the
exact original project. Open a course file to restore its chapter order and
selections. Open that same editable bundle to publish a new edition and continue
its progress history. **New course** starts an independent history.

**Compare previous edition** reads an earlier teacher bundle and previews the
current selection without editing the draft. The report lists retained, reset,
added and removed puzzles. It checks the course identity, chapter ID, puzzle ID
and playable fingerprint. Without a course identity, matching puzzles can keep
progress only for the exact lesson version. Changes to the draft clear the
report. The comparison covers puzzle progress.

With Studio autosave enabled, edits update the active local draft. The browser
origin can keep up to 20 drafts. Select a title under **Local course library**
and choose **Restore local course**, or choose **Delete saved draft** to free a
slot. A new course or an opened course file starts a separate draft. Title,
chapter order and selections are stored separately from the original study
bytes, which are shared across drafts by digest. Each draft has its own
revision. When another window updated that revision, Studio keeps the current
work available for download and asks before replacing the saved copy. Saved
drafts can still be restored when autosave is disabled.

**Download offline lesson** writes one HTML file. Open it directly in a browser
to browse diagrams or play the chosen puzzles. The player carries selected
board positions, their marks, captions and current-node comments, and the
selected puzzle definitions. Comments and captions appear as text. Source
game trees, saved baselines, review archives and unselected study entries are
kept in the teacher's bundle. A selected puzzle carries its own authored SGF
and answer tree.

**Preview as learner** shows that same lesson in Studio. You can browse its
chapters, view captions and solve puzzles. Preview attempts stay in memory,
start at zero and clear when the preview closes or the draft changes.

## Learner progress

The offline player counts correct and incorrect solutions and hint use. For a
course with a saved identity, results continue across edits to titles, prompts,
comments, captions, hints and chapter order. An altered initial position,
rule policy or graded answer tree starts a separate record for that problem.
Chapter and puzzle IDs also need to match.

The **Review list** opens any published puzzle. It places mistakes and hints
first, followed by other due puzzles and new ones. Mistakes and unfinished
attempts with a hint are due immediately. A correct solution becomes due after
one day with a hint or three days without one. The chapter and material menus
are still available. Earlier totals without dates remain visible.

IndexedDB stores each puzzle's progress separately when the browser permits it.
Moving or renaming an HTML file can change its browser storage scope.
**Download progress** saves progress for the current lesson and uses the v1
format when it fits within 512 KiB, 192 puzzle identities and 24 progress
sources per identity. **Download all editions** uses the v2 archive format.
It includes previous fingerprints in the same course, up to 16 MiB, 1,024
identities and 48 progress sources per identity. Local storage uses the
archive's count limits, subject to the browser's quota. Full storage rejects
new identities or sources without deleting previous records.

**Import progress** accepts a v1 backup or a v2 archive for the same course.
It merges v1 entries that match the current lesson and keeps all entries from
a v2 archive. Only matching answers appear in the current lesson. Repeated
imports preserve the counts. These files contain progress and identifiers.
If browser storage fails, the open page keeps progress in memory and still
supports backups.

To carry over v0.12 and older results, first republish the original material
with v0.13 or later and open it at the original path in the browser that holds the
results. This imports the original correct and incorrect totals without adding
dates or hint counts. Then publish the revised material from the same teacher
bundle. The old HTML files continue to run their embedded player. The new
player also merges v0.13 IndexedDB results at the same storage scope when it
opens, regains focus or exports progress. An old player can receive matching
new results through a v1 backup. See the
[upgrade contract](compatibility.md#upgrade-from-0130-to-0140).

## SDK and CLI

`@0disoft/banora/course` is a headless entrypoint and uses Web Crypto to
bind chapters to their exact UTF-8 study text. The chapter stores a
case-insensitively unique ID, title, source, SHA-256, ordered zero-based position
indexes, and ordered authored puzzle IDs. Opening a course validates every
source as `banora.study-project/v1` and checks that all referenced items exist.
The digest checks byte consistency. The host owns source authenticity.
For edition continuity, set the optional `lineage` to a UUID v4 and persist it
with the course. Without a `lineage`, progress stays scoped to the exact lesson
version. See [compatibility](compatibility.md#upgrade-from-0120-to-0130) for older
readers.

```ts
import { createCourseChapter, openCourseBundle, serializeCourseBundle } from '@0disoft/banora/course';
import { exportCourseLesson } from '@0disoft/banora/course-lesson';

const chapter = await createCourseChapter(studyText, {
  id: 'opening', positions: [0], puzzles: ['first-problem'],
});
const text = serializeCourseBundle({
  schemaVersion: 'banora.course/v1', title: 'Opening lesson', chapters: [chapter],
});
const confirmed = await openCourseBundle(text);
const originalStudyText = confirmed.chapters[0]!.source;
const html = await exportCourseLesson(text);
```

Use `getCourseChapterDetails(chapter)` after creating a chapter or opening a
bundle to list the source positions and puzzles. `prepareCourseLesson(text)`
returns the selected learner data for hosts that provide their own presentation.
`compareCourseRevisions(previousText, currentText)` validates both bundles
and returns the progress continuity and puzzle changes, including for drafts
with empty selections. `matchingCoursePuzzles(previous, replacement)` returns
the selected IDs that share the same grading fingerprints in both chapters.
The HTML exporter embeds the versioned data, the compiled Viewer and Puzzle
runtime, and a content security policy that disables external resource loads.

Keep a `CourseLessonCompiler` for one editing session. Call `open(file)` for a
teacher bundle or `createChapter(source, options)` for an individual study
`Blob`. Keep the returned chapter's source object when editing selections or
titles. `compare(previousFile, draft)` checks a previous edition against the
draft. `prepare(draft)` checks the current selections and returns a
`PreparedCourseLesson` for `exportCourseLesson`. The compiler reuses a bounded
cache for the same immutable Blob instance. It verifies every new source,
including a new Blob with a previously seen digest. Studio keeps a compiler in
the course dialog's worker and releases it on close. Hosts that keep a compiler
across editing sessions can release its cached sources with `clear()`. The existing string-based
export continues to accept portable course files.

`exportCoursePreview(input, locale?)` from `@0disoft/banora/course-lesson`
accepts the same input and embeds a player with temporary progress. Hosts can
render it in a sandboxed iframe with `allow-scripts`. Studio revokes the
preview URL when the frame closes or its draft changes.

Verified sources and projected diagrams have separate cache budgets. The
compiler prepares selected diagrams first and keeps small unselected diagrams
when space permits. It can read an unchanged source again to recreate a
diagram while reusing the validated digest and review.

`checkCourse(input)` accepts course JSON text or a course Blob. A successful
result includes the title, selected position and puzzle counts for each chapter,
and the prepared lesson. A failure includes an issue code and the chapter ID
when the issue applies to one chapter.

`getCourseIssue(error)` returns that diagnostic for a tagged input error from
the reader or compiler. Existing errors retain their exception type. Studio
shows the reason, along with the chapter when available, and keeps the
compiler when the author corrects an input issue. A cancelled task or failed
worker is discarded.

```sh
banora course-export --input class.banora-course.json --output class.html
banora course-chapter --input class.banora-course.json --chapter opening --output opening.banora-study.json
banora course-check --input class.banora-course.json
banora course-publish-batch --manifest publish.json
```

The first three commands take UTF-8 course data from a file or stdin.
`course-check` returns the lesson version and selection counts on success
(exit 0), or an issue such as `empty-selection`, `source-changed`, or
`lesson-limit` (exit 2). The existing `study-export` command publishes
individual study projects.

```json
{
  "schemaVersion": "banora.course-publish/v1",
  "courses": [
    { "input": "beginner.banora-course.json", "output": "beginner.html" },
    { "input": "review.banora-course.json", "output": "review.html", "locale": "ko" }
  ]
}
```

A batch manifest can contain 1 to 32 entries and is limited to 64 KiB. Paths
are relative to the manifest directory, or the current directory for
`--manifest -`. Each entry uses explicit file paths and defaults to the
`en` lesson locale. The CLI reports entries in manifest order with a zero-based
index, resolved input and output paths, and a lesson version or issue code.
A malformed manifest or duplicate output paths fails before writing (exit 2).
Any failed entry results in exit 3, with successful outputs still available.
Each output is atomic. `--force` permits replacing existing output files
while protecting the manifest and every course input.

A course file allows up to 12 chapters and 64 MiB total encoded JSON, plus up
to 49 bytes for the optional course identity. Each study source keeps its 32
MiB, 32-position and 8-puzzle limits. The selected learner data has a 12 MiB
budget. Its separate progress identity metadata has an 8 KiB budget.
A teacher bundle may contain empty selections during preparation. Every chapter
needs at least one selected position or puzzle to publish an offline lesson.

## Collect learner submissions

Open or restore the course in Studio, then expand **Learner submissions**.
Add a label for each learner and attach their **Download progress** or
**Download all editions** files to that learner. Choose **Compare submissions**.
The selected learner's rows show matching results, different grading in earlier
submissions or no matching attempts. A separate count covers removed puzzles
with recorded progress. Submission statuses follow file selection order.
The teacher assigns learner identities. A backup does not authenticate who
solved a puzzle.

Within one learner, copies of the same replica converge by maximum counter
and independent replicas add. Progress under a changed fingerprint contributes
zero to the current puzzle. Files for a different course or exact-only edition
are reported separately. In an edition-only course, use the original course
file to compare submissions. Studio clears submitted files when the editor
closes or the course changes. Editing the course clears a generated report.
The teacher can download results explicitly for later use.

`reportCourseProgress(course, learners)` from `@0disoft/banora/course` accepts
a portable course string or a `PreparedCourseLesson`. Pass an ordered array of
`{ id, submissions }` with unique teacher-assigned labels and UTF-8 progress
strings or Blobs. It returns `banora.course-results/v1`. Each learner's
`results` array follows the shared `puzzles` array. `removed` counts distinct
chapter and puzzle IDs. The reader accepts up to 32 learners, eight files per
learner and 64 MiB total. Existing v1 and v2 progress limits still apply.

`banora course-results --manifest submissions.json --output results.json`
reads paths relative to the manifest directory and writes the report
atomically. Without `--output`, the CLI includes it in its JSON response.
Exit 3 means at least one file was rejected. The report still contains
valid submissions. The manifest has this shape.

```json
{
  "schemaVersion": "banora.course-submissions/v1",
  "course": "course.banora-course.json",
  "learners": [
    { "id": "Student A", "files": ["week-1.json", "all-editions.json"] },
    { "id": "Student B", "files": [] }
  ]
}
```
