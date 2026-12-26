# Course lessons

## After merging a contributor's record

Keep the linked edition issued from the contributor's revision. Open it
under **Source tracking** and choose the v3 backup at the merge itself.
The contributor's published revision must be the direct second parent.
Check each chapter and assignment before downloading a new edition.
If a selected move was removed or its origin is unverified, correct the
source and check the whole batch again. Reopen the base if publication
history changes. Retain both authoring backups separately from the course.
For a study with analysis, attach a review valid for the merged line.
The course reader validates the archive and never silently drops it.

## Repair a failed selection

Studio keeps selected files in memory for this operation only. Replace
the indicated files and choose Recheck all sources. For a duplicate pair,
replace the unintended copy. Previously valid files are read again.
The batch limit is 12 files and 96 MiB combined. If a replacement exceeds
that total, choose a smaller replacement in the same list. A new full
selection clears any earlier candidate, even when over the limit.
Review the complete chapter and assignment impact before downloading
changes. If history changed, reopen the original edition. You can always
choose a new full selection. The original edition remains downloadable.

SDK hosts can call checkCourseSources(file, texts, history, signal) for
[per-file evidence](public-api.md). Keep input order and replace entries
by fileNumber minus one. Run the complete refresh below after correction.

## Linked source batches

Use the course entry point with the same base and all changed documents:

```ts
const candidate = await refreshCourseSources(file, texts, history, signal);
const approved = await reviewChanges(candidate.updates, candidate.impact, candidate.hasHistory);
if (!approved) throw new Error("Review cancelled");
const update = await createVerifiedEditionDelta(
  candidate.base, candidate.edition, candidate, signal
);
```

The host supplies reviewChanges and must stop if approval is declined.
Keep the approved digest pair with that candidate. This checks byte
identity and does not establish the author's identity. The linked
edition contains projected study materials, not the author's journal.
Recipients can use applyEditionDelta on the same base. See the
[public API](public-api.md) for input limits and rejection rules.

In Studio, choose **Course lessons** from the board menu. Add study files or the
current study, then select the positions and puzzles to publish in each chapter.
**Replace source and reselect** clears the old selections. **Select matching
puzzles** suggests previously selected puzzles with the same position, rules
and grading.

**Download course** saves an editable `.banora-course` package. Chapters share
original study files by SHA-256. **Download source study** recovers the exact
UTF-8 bytes, including any byte order mark. Chapter order, selections, course ID
and the optional assignment ID travel with the package. **Compare previous
edition** compares an earlier course file with the current draft. It lists
changed chapter references, other chapters still using the previous source,
changed diagrams, captions, comments, puzzle grading and items that require
reselection. The comparison leaves the draft available for editing.

With autosave enabled, the browser origin can keep up to 20 drafts. Each draft
has a conflict-checked revision. Study bytes are shared across drafts, and the
library reads only the catalog when listing titles after migration. The first
v1.0 read copies the v0.20 library into its own key namespace in a single
transaction. v0.20 can still read its original copy. The same upgrade path
also reads the earlier single-draft recovery slot.

## Review a lesson

**Classic** keeps the original schedule. Mistakes and outstanding hints are
due immediately. Correct solutions are due after one day with help or three
days without help. **Adaptive** uses 3, 7, 14 and then 30 days for successive
independent solves. A hint, assisted solve or mistake breaks the streak.
Switching to Classic immediately uses the ordinary due dates.

Choose **Today** for due problems followed by unseen problems, **Mistakes**
for the latest incorrect answers, or **Hinted** for outstanding hints and
assisted answers. Select a maximum of 5, 10 or 20 puzzles. Start opens the
first one. A graded answer consumes the current queue item. Use Resume for
the next item or End session to clear the queue. Manual chapter navigation
remains available. Hint requests alone do not complete an item.

The default player uses local storage under `banora.review/v1/` for the
policy, remaining puzzle keys and local mastery. It separates lesson versions
and publication scopes. A changed progress summary invalidates the recorded
streak. Portable progress has no reliable multi-attempt order. Importing a
backup on a new device starts mastery at zero. Storage restrictions may
limit resumption to this page. Preview never persists progress or mastery.

## Lesson language

Studio exports the selected language, including the progress, backup and
review controls. Lesson titles, chapters, comments and questions remain
as authored. The HTML file requires no language server.

The SDK accepts a Banora locale and optional plain-text overrides. For
example, a host can use the same messages for export and embedding.

```ts
import { exportCourseLesson } from '@0disoft/banora/course-lesson';
import { mountCoursePlayer } from '@0disoft/banora/course-player';
import type { CourseMessages } from '@0disoft/banora/course';

const messages = { Chapter: 'Chapitre', 'Go lesson': 'Leçon de go' } satisfies CourseMessages;
const html = await exportCourseLesson(courseFile, 'fr', messages);
const lesson = mountCoursePlayer(host, { course: courseFile, locale: 'fr', messages });
```

The locale selects the SDK board and puzzle labels. For course controls,
omitted overrides use Korean for ko and English otherwise. Studio supplies
the complete additional catalogs. The typed keys include significant
spaces. Keep the count and skipped placeholders in import summaries.
Each override is limited to 2,048 UTF-16 code units and the escaped JSON
block in an exported document to 64 KiB. The existing CLI locale choices
remain English and Korean.

### Translation glossary

Use the same terms across Studio actions, diagram labels and lessons.
The keys below distinguish a move from a board position, a practice
attempt from a solve, and a published assignment from a course.

| Concept         | English    | Localized reference key |
| --------------- | ---------- | ----------------------- |
| Board state     | Position   | selection.position      |
| Played action   | Move       | study.move              |
| Skip a turn     | Pass       | training.pass           |
| Graded exercise | Puzzle     | classroom.puzzle        |
| Issued work     | Assignment | classroom.assignment    |
| Repeat error    | Relapsed   | followup.relapsed       |

Keep SGF, KataGo, assignment IDs, filenames and the command `studio:katago`
literal. Keep a clear distinction between scores and engine search visits.

## Embed a course

```ts
import { mountCoursePlayer } from '@0disoft/banora/course-player';

const player = mountCoursePlayer(host, {
  course: courseFile,
  reviewPolicy: 'adaptive',
  onProgress(key, event, item) {
    console.log(key.puzzle, event.type, item.replicas.length);
  },
});
await player.ready;
// When removing the lesson
player.dispose();
```

Supply a course Blob or a prepared lesson from the same SDK runtime.
Only mount trusted teaching material. The player renders in an open shadow
root and leaves the document title and host siblings untouched. Mounting
again on the same host disposes its previous player. Opening errors reject
`ready` and also reach the optional `onError` handler.

The optional `progressStore(scope, publication)` factory returns a new
`CoursePlayerStore` per mount. It exposes `persistent`, `items()` keyed by
`progressKey`, asynchronous `refresh`, `record`, `merge` and `export`, and
`close()`. Serialize writes and expose updated items before resolving.
The player closes this store on disposal. With custom progress storage,
supply a separate synchronous `reviewStore` with `getItem` and `setItem`
for persistent queues. Isolate both stores by learner in shared services.
The optional `reviewPolicy` overrides the saved choice at mount.

For a custom interface, `CourseReviewSession` accepts a scope, puzzle keys,
optional review storage and policy. Use `start(mode, size, items, now)`,
`pending`, `schedule(key, item)` and `mastery(key, item)`. Call
`record(key, event, before, after)` once per successful write. `clear()`
ends the queue while preserving mastery.

React, Vue and Svelte each export a `CoursePlayer` component from their own
`/course-player` subpath. Pass one stable `options` object with the same
fields as the vanilla mount. Replacing it remounts the lesson. Keep prepared
lesson handles outside deep reactive proxies. See the
[four working consumers](../../examples/course-player/main.ts).

## Personal backups and learning history

Use the course player entry point for session transfers. The optional fifth
constructor argument is the progress scope when the review scope also includes
a lesson version. The built-in player supplies both automatically.

```ts
import { CourseProgressStore, CourseReviewSession } from '@0disoft/banora/course-player';

const progress = new CourseProgressStore(scope, false, publication);
await progress.refresh();
const review = new CourseReviewSession(scope + '/' + version, keys, localStorage, undefined, scope);
review.history.configure(true, 90, 500);
// Record successful progress writes through review.record as usual.
const text = review.exportBackup(await progress.export());
const result = await review.restoreBackup(text, progress, {
  review: 'replace',
  history: true,
});
```

The private `banora.learning-backup/v1` JSON contains the review scope,
an ordinary v1, v2 or v3 progress payload, policy, mode, size, queue,
progress-bound mastery and retained events. The maximum is 18 MiB
(`learningBackupBytes`). A backup can include older editions from the
same progress archive. It does not embed lesson HTML or Studio SGF data.
Open the same edition and assignment on the destination before importing.
Backups contain private activity data. Use regular progress downloads
for submissions.

`restoreBackup` validates identities and limits before merging progress
by replica. Use `review: 'keep'` for progress only. With `'replace'`, the
incoming session replaces the local queue and policy. Queue entries and
mastery are retained only when the merged puzzle replicas match the file.
The returned `skipped` counts rejected review entries. Pass `history: true`
to merge events by ID under the receiving device's retention limits. The
receiving device keeps its own recording preference. An optional
`signal` prevents session adoption after disposal. Progress already
committed by the store remains committed. A retry is idempotent.

`session.history` is a `CourseLearningHistory`. Recording defaults to off.
Use `configure(enabled, days, limit)` with 1–365 days and 1–1000 events
(defaults 90 and 500). `entries()` returns retained events and `clear()`
deletes the local event list. Expiry is checked on access. A `LearningEvent`
includes a random ID, puzzle key, time, outcome or hint and assistance flag.
The last seven days in `summary()` include attempts, hints, the share of
attempts solved correctly without assistance, and the share of attempts
following an error on the same puzzle that were also incorrect. Hints
do not count as attempts. Rates without observations are null. Legacy
totals never generate events.

`CourseProgressStore.lastSavedAt` is the time of the last successful
progress write observed by this instance. After fallback, `recover()`
reopens IndexedDB and merges validated memory and local rows in one
transaction. Failed recovery keeps the memory copy. `retryStorage()`
on the review session retries the separate review and history storage.
These stores are independent. A memory-only warning means the learner
should download a personal backup before leaving. Custom progress stores
may implement the optional recovery method and timestamp.

## Compare growth and prepare follow-ups

Load assigned course files from oldest to newest and confirm the roster
before running assignment results. Open Growth across assignments and
choose a teacher-defined learner label. At least one correct answer counts
as solved. A previous attempt allows improved, maintained, relapsed or
stalled results. A missing attempt (including hints alone) gives no evidence
of a solve or regression. Changed grading starts a new series.

In an assigned lesson with history enabled, optionally export event counts.
Load them for the matching learner in Studio. Independent solves describe
only retained events. A missing summary displays no observation. Counts
are checked against submitted progress, but cannot establish identity.
Reattach summaries after recalculating results.

Choose the source assignment and review suggested puzzles by learner or by
sets of two or more learners with the same flagged puzzle. Errors, hints,
unsolved and unattempted puzzles qualify. Check missing submissions before
approving. Queue up to eight selections and publish. Save each successful
HTML separately and keep the mapping JSON private. The output budget is
64 MiB per batch. Retry failed selections separately with new IDs.

## Publish and collect assignments

Generate an **Assignment ID** before downloading an offline lesson for a class
or assignment. Use a new UUID for a separate assignment on the same material.
Leave the field empty for private practice. Keep the exported course package
and HTML as an edition snapshot. For teacher results, restore that package
with the same assignment ID. Editing published material can create a new
edition, including when you change a title or reorder chapters.

The standalone HTML carries the published diagrams, captions, selected
comments and selected puzzle definitions. It runs directly in a browser with
external resource loads disabled. **Preview as learner** gives an isolated
in-memory preview that clears when closed or when the draft changes.

**Download progress** exports `banora.lesson-progress/v3`. The player and
teacher report match course, edition and assignment together. Practice uses
its own scope. Copies of a progress replica merge by maximum count, and
independent replicas add. The browser keeps new progress by puzzle in
IndexedDB when storage is available. A file move or rename may change storage
access for an offline HTML document. Download a backup before moving it.

The player shows matching older v1/v2 backups in **Previous progress** for the
current page session. Keep those files or their original HTML for later use.
Studio and CLI results show those counts separately under `historical`. Legacy
progress does not identify an assignment, and only exact-scope v3 entries can
contribute to its totals. Learner names in teacher reports are labels assigned
by the teacher. The backup format provides no proof of who played.

In Studio, expand **Learner submissions**, add a label per learner, and attach
their progress files. Compare submissions and download the report as needed.
Changing the draft clears the report. Changing the course or closing the
course editor clears the selected submissions.

## Review the impact of a revision

Studio records the exact source digests and selected item IDs when you download
an offline publication. The local publication history is shared across drafts
on the same browser origin. Studio invalidates a reviewed source update if it detects changed publication
history for that course before delta generation. Reopen the linked course
and review the sources again. **Download publication history** saves those
references, and **Import publication history** combines them with the local
records. When autosave is disabled or unavailable, the current session can
still export its records. Keep exports for records beyond the 64-entry local
window.

Compare with the previous `.banora-course` to find recorded editions and
assignments that reference the changed sources. This also finds references
from other courses included in the history. Matching item IDs can show edits
to a position, its caption or its comment. For a caption-only change that
reissued a position ID, a unique locator in the same record and rules can
still establish the relationship. A changed record without a confirmed
mapping requires explicit reselection.

History is metadata supplied by the teacher or recorded at download. It does
not certify delivery or replace the editable package or HTML. Open the archived
package and use its assignment ID to reissue the old edition. Advancing the
draft leaves earlier publication identities and their v3 submissions intact.

## Publish course updates and compare assignments

Archive each issued `.banora-course` and offline lesson. In Studio, open the
revised draft and use **Course updates** to select the archived base and save
a `.banora-delta`. Select that base and the update together to download a
verified, standalone `.banora-course`. The editor keeps its open draft.
Share the update with people who already have the exact base. Continue to ship
the full package for new users and HTML for offline learners.

`createCourseDelta(base, target)` and `applyCourseDelta(base, delta)` accept
Blobs. The delta starts with `BANORD1\n`, the 32-byte SHA-256 digests of the
base and target manifests, and the target manifest length as a big-endian
uint32. The exact target manifest follows, followed by the sources absent
from the base in target manifest order. Apply verifies the manifests and all
base and target sources before returning a full portable file. SHA-256 checks
file consistency. Distribute files through your existing trusted channel.

In **Learner submissions**, add two to eight archived course files. Enter
an assignment ID override if it was supplied at publication. Group each
learner's submissions under a teacher-assigned label. Studio and
`reportAssignmentProgress([{ course, assignmentId? }, ...], learners)` use
the exact course, edition and assignment for each progress file. Within a
course and chapter, entries for the same puzzle and grading fingerprint share
a comparison group. Each assignment retains its original counts. Changed
grading is shown in a separate group, and legacy progress stays historical.

The `banora.assignment-results/v1` report uses zero-based indexes into
`assignments` and its respective `puzzles` arrays. Learner rows contain
submission statuses in input order and sparse results in assignment order.
An absent result cell means there are no matching attempts or hints.

```sh
banora course-diff --base base.banora-course --input revised.banora-course --output class.banora-delta
banora course-apply --base base.banora-course --input class.banora-delta --output updated.banora-course
banora assignment-results --manifest assignment-submissions.json --output comparison.json
```

The CLI expects `banora.assignment-submissions/v1` with two to eight
`assignments` entries containing `course` and optional `assignmentId`, and
`learners` entries containing `id` and `files`. Relative paths resolve from
the manifest's directory. Existing learner and progress file limits apply.

## Class statistics and follow-up lessons

```ts
import { reportAssignmentProgress, summarizeCourseClass } from '@0disoft/banora/course';

const results = await reportAssignmentProgress(assignments, learners);
const summary = summarizeCourseClass(results);
```

Pass the output of either report function or a results session.
`banora.course-class/v1` lists learner labels and assignments in input order.
A single-course report produces one assignment entry. Each puzzle keeps
its chapter, ID and grading fingerprint. Its `cells` follow learner order
and contain correct, incorrect and hint counts after replica merging.
Statistics for different publications are always separate.

- `attempted` counts learners with any correct or incorrect answer.
  `unattempted` includes missing submissions and hint-only records.
- `attemptRate` divides attempted learners by all roster labels.
- `correctRate` divides correct answers by all graded answers, including retries.
- Rates are fractions, or null for a zero denominator. Count totals saturate
  at the largest safe integer. Rates use the totals before saturation.

In Studio, **Export roster** writes `banora.course-roster/v1` with a
`learners` array of `{ id, files }` entries. Files are basenames only.
**Merge roster** keeps existing submissions. **Match files** suggests a
label for a unique matching filename. Ambiguous matches and byte-identical
duplicates default to Skip. Confirm the assignments before comparing.
Labels and filenames can identify people. Keep exports private.
The roster is limited to 512 KiB, 32 learners and eight names per learner.

Choose the assignment and filter in **Class overview**. Review all matching
puzzles across pages, edit the title, uncheck any unwanted puzzles and
approve the supplement. The downloaded HTML uses the selected source's
puzzle order and a new assignment ID. It excludes diagrams and learner data.
Keep the original course for later editing or another supplement.

## SDK

```ts
import { CourseLessonCompiler, openCourseBundle } from '@0disoft/banora/course';
import { exportCourseLesson } from '@0disoft/banora/course-lesson';

const compiler = new CourseLessonCompiler();
const chapter = await compiler.createChapter(studyBlob, {
  id: 'opening', positions: [0], puzzles: ['first-problem'],
});
const draft = {
  courseId: crypto.randomUUID(),
  assignmentId: crypto.randomUUID(),
  title: 'Opening lesson',
  chapters: [chapter],
};
const file = await compiler.savePackage(draft);
const { manifest, sources } = await openCourseBundle(file);
const originalStudy = sources.get(manifest.chapters[0]!.sourceSha256);
const html = await exportCourseLesson(await compiler.prepare(draft));
```

`createCoursePackage(draft)` builds the same portable file in one call. Keep
the same `courseId` for later revisions. `compiler.open(blob)` loads a verified
editable draft and works with both file generations. Keep the same immutable
source Blob across edits to reuse source proofs and bounded diagram caches.
`checkCourse(blob, { assignmentId })` returns publication identity, selection
counts and a prepared lesson, or an issue with a chapter ID when applicable.
`exportCoursePreview(input, locale?, messages?)` accepts the same inputs as the exporter.

Use `coursePublicationRecord(prepared)` to capture verified dependencies of a
portable publication. `serializeCourseHistory(records)` and `readCourseHistory`
exchange a `banora.course-history/v1` sidecar, bounded to 64 entries and 2 MiB.
`compiler.compareImpact(previousBlob, draft, records)` returns
`banora.course-impact/v1`, including source references and item changes.
`compiler.reviewRevision` also returns the existing puzzle comparison for the
same inputs.

Compilers in one JavaScript runtime share verified proof and diagram caches.
Each new Blob is hashed before a proof or projection can be reused. Diagrams
use the position slot in that exact source and the renderer's fixed projection
format. Changed source bytes are validated and projected separately. The proof
cache is bounded to 24 entries and 64 MiB of referenced source size. The
diagram cache is bounded to 24 sources and 12 MiB of serialized diagrams. A
host can set `new CourseLessonCompiler({ reuseMaterials: false })` for a cold
comparison or call `clearCourseMaterialCache()` to discard shared derivations.

`reportCourseProgress(input, learners)` takes a course Blob or prepared lesson
and an ordered list of `{ id, submissions }` with UTF-8 strings or Blobs. Its
`banora.course-results/v2` report shares the ordered `puzzles` array with every
learner's `results` array and includes historical totals and per-file statuses.
Up to 32 learners, eight files per learner and 64 MiB across all files are
accepted. A v3 progress file is limited to 16 MiB, 1,024 puzzle identities and
48 progress replicas per identity.

### Incremental results

```ts
import { createAssignmentResultsSession, createCourseResultsSession } from '@0disoft/banora/course';

const session = await createCourseResultsSession(prepared);
const first = await session.update([{ id: 'A', submissions: [original] }]);
const next = await session.update([{ id: 'A', submissions: [original, second] }]);
const corrected = await session.update([{ id: 'A', submissions: [second] }]);
session.clear();

const comparison = await createAssignmentResultsSession(assignments);
const grouped = await comparison.update(learners);
```

Supply the complete current roster each time. Omit removed files or learners.
Keep the same immutable Blob objects or equal strings for unchanged files.
A new Blob is read even if its name and size match. The session retains
parsed files and merged rows for the latest successful roster. It retries
unreadable or invalid files on the next update. A superseded update rejects
and cannot replace a newer result. `clear()` forgets the roster and invalidates
pending updates. Reports are independent snapshots in the one-shot format.

Create a fresh session for a new lesson or a different assignment list.
Studio keeps one active comparison in the course worker. Removing a submission
invalidates the displayed report. Run the comparison again after editing.
No learner submissions are written to the course package.

Each compiler retains at most the last successful lesson for reuse. Chapter
keys cover verified source content, chapter ID, title and ordered selections.
The lesson title and chapter order also determine version reuse. A change to
assignment ID alone preserves grading and edition while generating a new
publication record. `compiler.clear()` releases local entries. Setting
`reuseMaterials: false` skips this lesson cache and shared derivations.

### Portable file format

Each file starts with the eight ASCII bytes `BANORA2\n` and an unsigned
32-bit big-endian manifest length. The UTF-8 JSON `banora.course/v2` manifest
lists sources in physical byte order, each with its size, SHA-256 and position
IDs in study order. The remaining bytes are the original study Blobs. Chapters
refer to a listed digest and ordered position and puzzle IDs. The reader
verifies the exact size, digest, study schema and selected material. There are
up to 12 chapters, a 256 KiB manifest, a 64 MiB total for unique sources and a
32 MiB limit per source. Publication requires material in each chapter and
has a separate 12 MiB selected lesson-data limit.

Generated position IDs bind the exact record text, rules, locator and caption.
Reordering distinct entries in the same record keeps their IDs. A changed SGF
snapshot receives new generated IDs. Callers can supply `positionIds` to map
previously issued IDs explicitly after verifying a replacement study's entries.

## CLI and migration

```sh
banora course-migrate --input class.banora-course.json --output class.banora-course
banora course-check --input class.banora-course
banora course-export --input class.banora-course --assignment 1f2720a1-38a7-4231-928c-10751f638ea3 --output class.html
banora course-chapter --input class.banora-course --chapter opening --output opening.banora-study.json
banora course-downgrade --input class.banora-course --output rollback.banora-course.json
banora course-publication --input class.banora-course --output history.json
banora course-impact --previous class.banora-course --input revised.banora-course --history history.json
banora course-publish-batch --manifest publish.json
banora course-results --manifest submissions.json --output results.json
```

`banora.course-publish/v2` adds optional `assignmentId` to each `courses` row
with `input`, `output` and optional `locale`. Publication and submissions
manifests can use paths relative to the manifest. Batch publication reports
each of up to 32 entries independently. `banora.course-submissions/v2` can
override the package's assignment ID with a top-level `assignmentId`.

```json
{
  "schemaVersion": "banora.course-submissions/v2",
  "course": "class.banora-course",
  "assignmentId": "1f2720a1-38a7-4231-928c-10751f638ea3",
  "learners": [{ "id": "Student A", "files": ["assignment-progress.json"] }]
}
```

Each file output is atomic and protects its inputs. Exit `2` signals invalid
input, `3` signals a partial batch or rejected submission, and `4` signals
an output failure. Valid matching submissions still contribute when a sibling
submission fails.

Use `migrateCourseBundle` or `course-migrate` to create a separate portable file
from v0.20 JSON. Studio also opens v0.20 JSON directly. Keep the original JSON
and previously issued HTML for rollback. **v0.20 compatibility** in Studio and
`course-downgrade` in CLI can export a representable v0.20 authoring copy.
Downgrade preserves source bytes and ordered selections. Assignment identity
and v3 progress require the v1.0 package and player. If shared sources would
exceed v0.20's inline size limit, downgrade fails and the original file is the
rollback copy. The SDK retains `openLegacyCourseBundle` and
`serializeLegacyCourseBundle` for code that still exchanges v0.20 JSON.

Existing inline CLI inputs and v1 submission manifests retain their legacy
lesson and results behavior. Existing offline HTML continues to run its
embedded player. See the [compatibility contract](compatibility.md#upgrade-from-0200-to-100).
