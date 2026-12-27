# SDK Compatibility

## Upgrade from 3.18.0 to 3.19.0

Use matching packages. The course entry point adds compareAssignmentGrowth
and AssignmentGrowthRow. Existing assignment-results v1 reports, submissions,
course files, class summaries, supplement manifests and local stores retain
their formats. Existing class correct rates continue to count attempts.
Entering a comparison clears supplement recipients. Select the intended
relapsed or stalled rows, or explicitly clear the comparison to return to
all recommendations. Recheck the queue after changing assignments.

## Upgrade from 3.17.0 to 3.18.0

Use matching packages. Studio now requires an explicit selection check before
adding personal problems to study. Preview is optional. No SDK signature,
puzzle v1, personal training v1, local database, study or course format changes.

## Upgrade from 3.16.0 to 3.17.0

Use matching packages. Public SDK signatures and backup formats are unchanged.
Studio adds one optional daily-v1 key to the existing IndexedDB v2 metadata
store. It contains a generation, ordered remaining ID/revision pairs and
completed/skipped counts. Older clients ignore it. Training v1 files omit
the queue. Replacing an entry on restore invalidates its old revision.
Discarding a stale queue removes only that key.

## Upgrade from 3.15.0 to 3.16.0

Install matching SDK, CLI and adapter packages. Studio uses the 3.15 practice
batch API for new personal training entries. No SDK signature, training backup
v1, IndexedDB v2, study or course format changes. Existing items are never
replaced through batch registration.

## Upgrade from 3.14.0 to 3.15.0

Use matching SDK, CLI and framework adapter versions. The batch practice API
and analysis validators are additive. Existing single-puzzle calls, puzzle v1,
personal training v1, IndexedDB v2, studies and courses need no migration.
To roll back, use the previous matched packages and single-puzzle calls.
No replay index is persisted.

## Upgrade from 3.13.0 to 3.14.0

Use matching packages. SDK interfaces, IndexedDB v2, personal backups,
puzzle v1, study and course formats remain unchanged. Start on a clean
teaching board. The study contains its own checkpoint and may expose
the current record independently of imported problems. Review the board,
title, positions and attachments before sharing.

In Review → Personal training, select teaching problems from saved records,
check the generated IDs, enter public titles and prompts, and add the batch.
The limit of eight puzzles and 1 MiB includes existing attachments.
Use a public ID distinct from personal IDs and all other lesson IDs
(case-insensitive). Names, prompts and IDs you enter are public.
If the source cannot be read, refresh the training list before retrying.
A minimal setup must reproduce the starting position and history. Problems
requiring additional private history are blocked. Deselect them explicitly.
Open Study to check attachments, then add the current study to Course,
select the problems, preview and inspect the published offline lesson.
Course solves do not update personal training or submit an assignment.

## Upgrade from 3.12.0 to 3.13.0

Use matching packages. No public SDK, SGF, IndexedDB v2 or personal file
format change. In Review → Personal training, filter by tag and due or
untried items, set a maximum and start. Skips do not count as attempts.
Refresh and restart if another tab changes an item.

To change an approval, reopen the same SGF and its matching analysis
(including restricted estimates when used), select the mistake and edit
its approval. Compare the old and proposed lines and recorded move grading.
For a grading change, download the old item and verify the file was saved
before confirming. It includes the entire SGF. To undo, restore that file
and explicitly replace the local entry, including its progress. Ordinary
duplicate saves still leave the original untouched.

## Upgrade from 3.11.0 to 3.12.0

Use matching packages. SDK interfaces, IndexedDB v2, SGF, review, study and
course formats are unchanged. In Studio, open Review → Personal training,
choose Backup, select mistakes and check the source totals before saving.
The unencrypted .banora-training file includes entire SGFs, other games,
comments, engine evidence and personal progress. Share only with trusted
recipients. Checksums detect corruption and do not authenticate authors.

Use Restore in the same panel on another device. Resolve each conflict
before applying. Keep retains local answers and history. Replace installs
both from the file. Cancel before applying to discard the preview. If the
local list changed, reopen the file. Reapplying identical content is a no-op.
Save a separate backup of local entries before replacement. Older versions
cannot read this file. Original local records are not deleted on export.

The fixed 102-byte ASCII header is banora.personal-training/v1 followed by
a newline, eight lowercase hexadecimal UTF-8 metadata length digits, newline,
64 lowercase SHA-256 hex digits of the metadata and newline. JSON metadata
(up to 8 MiB) contains items without local revisions or derived trees, an
incorrect-move flag per item, and ordered source descriptors (digest, bytes).
Concatenated UTF-8 SGFs follow in descriptor order (32 MiB total). Maximum
file size is 40 MiB plus the header. Up to 128 unique IDs are accepted.
No network, remote engine or shared backup is involved.

## Upgrade from 3.10.0 to 3.11.0

Use matching SDK, CLI and adapter versions. Public interfaces, SGF,
review archives and course formats are unchanged. Only Studio's private
banora.studio.personal-training database upgrades from version 1 to 2.
Close other Studio tabs before opening Personal training. Allow temporary
space for the verified unique SGFs (up to 32 MiB) plus metadata. The first
open reads and checks the previous sources. A blocked upgrade can be retried
with Refresh. A missing or changed source, concurrent edit or failed upgrade
must not overwrite the old database. Do not clear site data to retry.

The upgrade keeps the original item records and retains v1 sources as a
read fallback for practice, backup and teaching until the first committed
edit, addition or deletion. This includes a tag-only edit. Missing shared
sources are repopulated from retained copies before clearing that store.
If a required copy is unavailable, the entire write is aborted. An
aborted upgrade leaves v1 readable. After upgrade, 3.10 cannot open a v2
database. Use a v2-capable reader or restore a complete pre-upgrade profile
in isolation. Do not downgrade in place or discard later progress. Personal
history is still separate from SGF, study, course and review files.

## Upgrade from 3.9.0 to 3.10.0

Use matching SDK, CLI and adapter versions. Existing AnalysisView
implementations need no new methods. mountAnalysis returns an
InteractiveAnalysisView with previewCandidate(rank), returnToRoot()
and subscribePreview(listener). Preview uses zero-based ranks, starts
at step one and returns false for absent or invalid ranks. The listener
receives an immediate immutable snapshot and then changes to selectedRank,
pvStep or availableRanks. Call its returned function to unsubscribe.
Disposal clears subscriptions. Mount or update with highlights containing
distinct playedRank and recommendedRank values, or clear with undefined.
The analysis-view entry also exports analysisCoordinate(move, height).

AnalysisReview.comparisonAt(index) takes the zero-based position before
the move. Missing next moves return null. Otherwise the move contains
the existing loss or unavailable reason, and played and recommended
contain candidates or null. A candidate whose move is null is a pass.
For equal scores the first zero-loss candidate remains the recommendation.
No review or progress schema changes. Reopen existing files with 3.9
and remove calls to these additional APIs when rolling back.

## Upgrade from 3.8.0 to 3.9.0

The course check is additive. Existing refresh APIs still reject on the
first failure. Course bytes, delta formats and storage are unchanged.
For rollback, reselect all files against the original edition in 3.8.

## Upgrade from 3.7.0 to 3.8.0

Use matching SDK, CLI and adapter versions. AnalysisReview adds the
read-only reuseDiagnostics getter. Existing rebase return values,
analysis-review/v1, progress, document and course schemas remain unchanged.
Reopen the original archives with 3.7.0 for rollback. The transient
selection and diagnostic report are not persisted.

## Upgrade from 3.6.0 to 3.7.0

Update the SDK, CLI and adapters together. Conflict paging and filters
are Studio UI state. No public API, conflict keys, journal formats or
saved data change. A completed merge still records explicit choices in
the v3 checkpoint. Keep the source backups and reopen them in 3.6.0 to
roll back. Unapproved choices are never written to disk.

## Upgrade from 3.5.0 to 3.6.0

Install matching SDK, CLI and adapter versions. DocumentSession adds
compareRevisionsAsync. Existing synchronous calls and all file formats are
unchanged. To roll back, use compareRevisions and reinstall the matching
3.5 packages. Backups, deltas and course data need no conversion.

## Upgrade from 3.4.0 to 3.5.0

Install matching SDK, CLI and adapter versions. Only Studio's presentation
of revision comparisons and merge results changes. Public SDK calls, CLI
output, checkpoint, delta, analysis and course formats are unchanged.
No migration is needed. The same backups still open on 3.4.0.

## Upgrade from 3.3.0 to 3.4.0

Install matching SDK, CLI and adapter versions. The course/v3, BANORD2,
study and checkpoint formats stay unchanged. Only a verified direct
second-parent binding gains a new refresh path. Keep the original edition,
assignment records and both authoring backups. Roll back by reopening
the original edition and its assignments on 3.3. A migrated single-parent
capture cannot recover missing ancestry. There is no storage migration.

## Upgrade from 3.2.0 to 3.3.0

Update the SDK, adapters and CLI together. No checkpoint, delta or analysis
file conversion is required. Keep the original reviews. To roll back, open
the combined analysis-review/v1 file against the merged record in 3.2,
or use document-review-rebase with one original archive. Incomplete legacy
captures cannot prove both direct parents. Use a single source or reanalyze.

## Upgrade from 3.1.0 to 3.2.0

Update the SDK, adapters and CLI together. Checkpoint v3 and delta v2 stay
unchanged. Only the optional fingerprint exchange needs 3.2 tooling. A 3.1
reader with all bases can consume the resulting delta. For rollback retain
the original checkpoint and send a single-base delta from a shared ancestor.
The full local history budget still applies, including omitted revisions.

## Upgrade from 3.0.0 to 3.1.0

Install matching 3.1 packages together. No data conversion is required.
The document checkpoint remains v3 and the delta remains v2. Repeated
merges now use both sets of parents. Handle MergeBaseError before retrying
a preview. Old 3.0 readers can reopen accepted merges and undo to their
first parent. To roll back, retain both backups, remove --common and
reinstall the 3.0 package family. Avoid new crossed merges on the old
client because it cannot ask you to choose among multiple common revisions.

## Upgrade from 2.9.0 to 3.0.0

Upgrade the SDK, CLI and framework adapters together. Consumers must read
parentRevisionIds (zero to two IDs), use banora.automation/v3 for document
transactions, and expect banora.cli/v3 for document commands. Record-only
automation stays at v1. DocumentSession.open accepts v2 and v3 backups.
Use document-migrate --input old.json --output copy.json to upgrade v2.
Keep the input and its v1 deltas. Open the migrated copy before adopting it.
A revision marked incompleteProvenance has no recoverable second parent.
Study documents embed matching checkpoint versions. Use openStudyDocument
then serializeStudyDocument to convert v2 to v3. Existing SGF, course
containers, analysis and lesson progress retain their formats.

Studio writes [draftId, "document-history-v3"] in the same transaction as
the draft and attachments. Previous history links read the old key.
Restore into a separate draft, and retain the 2.9.0 database and files.
Rollback requires the original 2.9.0 packages and copies. Keep v3 work
separately. document-export produces only the current board, without
revision identities, merge decisions or redo. No lossless downgrade exists.

## Upgrade from 2.8.0 to 2.9.0

Install all five packages together (SDK range >=2.9.0 <2.10.0).
The course entry adds refreshCourseSources, COURSE_REFRESH_BYTES and
createVerifiedEditionDelta. Existing refreshCourseEdition, package v2,
edition v3, delta v2 and CLI calls retain their contracts. No IndexedDB
migration is needed. Retain the original edition for rollback. Reinstall
the 2.8.0 family and revert batch callers to the single-source API.

## Upgrade from 2.7.0 to 2.8.0

Install all five packages together (SDK range >=2.8.0 <2.9.0).
AnalysisReview.estimate and ReviewRunSelection are additive. Existing
plan and run calls, persisted records, indexes and review files retain
their contracts. For rollback remove the new method and type references
and reinstall the 2.7.0 family. Studio's tab cache is transient.

## Upgrade from 2.6.0 to 2.7.0

Install all five packages together (SDK range >=2.7.0 <2.8.0). The SDK
option for independent subtree deletion defaults off. Studio enables it.
CLI decisions are unchanged. New preview methods are local to the SDK.
Checkpoint, delta and IndexedDB formats are unchanged. For rollback
reinstall the 2.6.0 family, remove new method calls and keep both the
original and merged v2 backups. Prior clients can replay the capture but
may require manual resolution if presented with the original delta.

## Upgrade from 2.5.0 to 2.6.0

Install all five packages together (SDK range >=2.6.0 <2.7.0). No public
SDK API, CLI protocol or portable schema changes. Studio reuses IndexedDB
version 1. Older Studio builds read the v1 board but do not maintain the
optional history record. Download a v2 backup before rolling back to the
2.5.0 package family. An older writer replacing the board cannot reattach
the previous history without the matching link and revision. Deleting
through an older client may leave an unreferenced history record.

## Upgrade from 2.4.0 to 2.5.0

Install the five packages together (SDK range >=2.5.0 <2.6.0).
The bound save callback now also supports preview(). Consumers inspecting
journal entries must handle existing select and comment operations as
well as capture. No checkpoint conversion is required. Reinstall 2.4.0
together for rollback and omit preview calls.

## Upgrade from 2.3.0 to 2.4.0

Install all five packages together (SDK range >=2.4.0 <2.5.0).
Revision research is opt-in. Existing index and review formats, checkpoint
journals and course files remain unchanged. Reinstall 2.3.0 together for
rollback. Keep the source review and open derived files only against their
target record with the same analysis settings.

## Upgrade from 2.2.0 to 2.3.0

Install all five packages together (SDK range >=2.3.0 <2.4.0).
No stored schema changes are required. Retain the original course and
authoring journal. For rollback reinstall 2.2.0 together, keep the linked
v3 edition and open its v2 projection for authoring. Use the normalized
v3 base for BANORD2 with 2.2.0. Re-editing an unlinked v2 projection
does not update the original document or carry its revision identity.

## Upgrade from 2.1.0 to 2.2.0

Install the five packages together (SDK range >=2.2.0 <2.3.0).
The separate banora.document-delta/v1 exchange format requires 2.2.0.
Merge on 2.2.0 before rolling back. Keep the original backups, decisions
and changes file. The resulting checkpoint/v2 opens in 2.1.0 without a
schema upgrade. A divergent capture can be undone once. Restore the original
head or backup to roll back a multi-transaction fast-forward.

## Upgrade from 2.0.0 to 2.1.0

Install the five packages together (SDK range >=2.1.0 <2.2.0).
The checkpoint/v2 journal, SGF, study and course formats are unchanged.
Restoring a revision updates only the existing head and redo fields. Retain
an original backup and restore the 2.0.0 package family for rollback.
Materialized v1 exports omit the history. Existing editor bindings must be
recreated after the head changes and the editor is reloaded.

## Upgrade from 1.17.0 to 2.0.0

Install all five packages together (SDK range >=2.0.0 <2.1.0).
Keep originals and write conversions to new files. Existing v1 calls and
commands remain available. A v1 reader cannot consume a v2 journal, v2
study, v3 course or BANORD2 update. Use document-migrate, document-study-migrate
or document-course-migrate with --input and --output. Replace migrate with
export to materialize the current legacy file. For courses this recovers
the original package bytes. Use document-course-diff or document-course-apply
with --base, --input and --output. To roll back reinstall 1.17.0 together and
use originals or exported files. Retain new files separately as legacy
checkpoints cannot represent revision history or stable references.

## Upgrade from 1.16.0 to 1.17.0

Upgrade all five packages together (SDK range `>=1.17.0 <1.18.0`).
The new selectContinuation helper is additive. Position index version 3
rebuilds disposable indexes from source SGFs to correct cached result counts.
The SGF library and portable formats are unchanged. To roll back, restore the
previous package family and Studio assets. Older builds ignore saved searches.

## Upgrade from 1.15.0 to 1.16.0

Update all five packages together (SDK range `>=1.16.0 <1.17.0`). Existing
search calls and locators still work. Roll back the family and Studio assets
together. Older clients ignore the separate position cache. The library,
drafts and portable formats are unchanged.

## Upgrade from 1.14.0 to 1.15.0

Update all five packages together. The CLI and adapters use the SDK peer
range `>=1.15.0 <1.16.0`. Existing English and Korean exports and player
options remain valid. Course packages, learner progress and Studio preference
formats are unchanged. For rollback, use the previous package family and
original course sources. Downloaded lessons carry their own runtime.

## Upgrade from 1.13.0 to 1.14.0

Existing assignments, progress, rosters and default result formats are
unchanged. Growth reports, event counts and teacher batch mappings are
optional separate files. Keep original inputs for rollback to 1.13.0.
Older tools can use regular submissions without these additional reports.

## Upgrade from 1.12.0 to 1.13.0

Update all five packages together. Adapter peer range is `>=1.13.0 <1.14.0`.
Existing progress v1–v3 readers, submissions and the IndexedDB schema are
unchanged. Optional history uses a separate `banora.learning-events/v1/`
key. Regenerate offline lessons to expose the new controls. For rollback,
download regular progress before reinstalling 1.12.0. Older players cannot
import the new personal backup. Keep it for a later 1.13.0 restore.

## Upgrade from 1.11.0 to 1.12.0

Install the SDK, CLI and adapters together. Adapter peer range is
`>=1.12.0 <1.13.0`. Personal training uses separate local storage.
Existing review, puzzle, SGF, assignment and progress formats are unchanged.
To roll back, remove uses of the new practice APIs and reinstall 1.11.0.
That version ignores the training database. Keep independent copies of
source files. Clearing site data also removes personal training.

## Upgrade from 1.10.0 to 1.11.0

Update the five packages together. Adapter peers use `>=1.11.0 <1.12.0`.
The three-argument review call retains its behavior. Both passes use
independent v1 files. The cache is in memory and is never needed for recovery.
To roll back, save each pass, remove selection and cache calls and the
`--reuse-analysis` flag, then reinstall the 1.10.0 package family.

## Upgrade from 1.9.0 to 1.10.0

Install all five packages together if you use all adapters. The SDK peer range
is `>=1.10.0 <1.11.0`. Position indexes are optional and live in memory.
The Studio library is separate from workspace drafts. Keep original SGF files
for transfer or rollback. Version 1.9.0 ignores the library. Remove new imports
and CLI commands before reinstalling that package family. No portable file
format changed.

## Upgrade from 1.8.0 to 1.9.0

Update the SDK, CLI and framework adapters together. The SDK peer range is
`>=1.9.0 <1.10.0`. The optional controller methods
`preparePositionAsync` and `goToAsync` share the existing replay rules.
Existing synchronous consumers need no code changes. SGF, checkpoints,
review archives, lessons and progress formats are unchanged. To roll back,
remove use of the new methods and reinstall the 1.8.0 family.

## Upgrade from 1.7.0 to 1.8.0

Install the SDK, CLI and any framework adapters together. The SDK peer
range is `>=1.8.0 <1.9.0`. The course player subpaths are optional.
Existing published HTML remains self-contained. Republish to offer new
review controls. Course packages, publication scopes and progress formats
are unchanged. Review stage and pending items stay local and are absent
from progress exports. For rollback, remove the new imports and reinstall
the 1.7.0 family. Keep original HTML and a downloaded progress backup.

## Upgrade from 1.6.0 to 1.7.0

Install the SDK, CLI and any framework adapters together. The SDK peer range
is `>=1.7.0 <1.8.0`. Existing submission manifests and report commands keep
their defaults. Class summaries and roster JSON are optional separate files.
For rollback, keep the original progress files and courses, omit the new
CLI flag and reinstall the 1.6.0 family. Supplements are ordinary offline
lessons with their own assignment IDs.

## Upgrade from 1.5.0 to 1.6.0

Install the SDK, CLI and framework adapters together. Their SDK peer range is
`>=1.6.0 <1.7.0`. The new [result sessions](course.md) are optional. Existing
report functions, CLI commands, publications and file formats remain usable.
To roll back, use the one-shot report functions, discard the in-memory session
and reinstall the 1.5.0 family. Keep the original submissions to recalculate.

## Upgrade from 1.4.0 to 1.5.0

Upgrade the SDK, CLI and installed adapters together. The SDK peer range is
`>=1.5.0 <1.6.0`. Review moves are still immutable snapshots. Repeated reads
may share the array and unchanged move objects. Review archives, measurements,
study files and CLI commands keep their existing formats. Reinstall the
1.4.0 family for rollback. Drill progress only lives in the open review.

## Upgrade from 1.3.0 to 1.4.0

Upgrade the CLI and installed adapters with the SDK. Their SDK peer range is
`>=1.4.0 <1.5.0`. The async search session is additive. Synchronous search,
CLI output and saved formats retain their existing contracts. Reinstall the
1.3.0 family for rollback and use the synchronous search entry point.

## Upgrade from 1.2.0 to 1.3.0

Upgrade the SDK, CLI and installed framework adapters together. The 1.3.0 CLI
and adapters require SDK `>=1.3.0 <1.4.0`. The public SDK and CLI interfaces,
course packages, deltas, progress backups and review formats remain compatible.
To roll back, reinstall the 1.2.0 package family and reopen the saved files.

## Upgrade from 1.1.0 to 1.2.0

Upgrade the SDK, CLI, and React, Vue, and Svelte adapters together. Existing
portable courses, lesson HTML, progress, and single-assignment manifests use
their existing formats. The new course delta carries a target manifest and
sources missing from the exact base. Keep the base and the previous lesson for
rollback. v1.1 can read the full reconstructed course.

`reportAssignmentProgress` and `assignment-results` produce a separate teacher
report. Use the existing single-assignment workflow with a v1.1 host or reader.
See the [course guide](course.md#publish-course-updates-and-compare-assignments).

## Upgrade from 1.0.0 to 1.1.0

Upgrade SDK, CLI and framework adapters together under the tested-minor peer
policy. The portable course remains `banora.course/v2`, the embedded learner
identity remains `banora.course-learning/v2`, and assignment backups remain
`banora.lesson-progress/v3`. The same edition and assignment keep their
original scope. Existing packages, standalone lessons and submissions need
no conversion or migration to use the v1.1 tooling.

Publication history is an optional `banora.course-history/v1` sidecar. The
Studio database uses a separate history key and keeps course draft records in
their existing namespace. Keep the original package and HTML when preserving
an edition. v1.0 can reopen the portable course on rollback. A v1.1 host can
read the sidecar for revision impact. See [course lessons](course.md).

## Upgrade from 0.20.0 to 1.0.0

Upgrade SDK, CLI, React, Vue and Svelte to the 1.x family together. Studio's
course download is a `.banora-course` file with a `banora.course/v2` manifest.
Course, edition and assignment are separate identities. A v3 progress file
may contribute to an assignment only when all three match the publication.
Matching v1/v2 progress can be viewed as history. Existing standalone HTML
contains its own player and continues to open with its original scope.

Keep the original v0.20 JSON and HTML and save each migration to a new path.
Use `course-migrate` or `migrateCourseBundle` to convert an inline course.
`course-downgrade` exports representable v0.20 authoring data. The browser
copies v0.20 drafts in a transaction and retains the original IndexedDB rows.
The current storage and v3 submissions remain available if you later reopen
v1.0. Code that exchanges inline JSON can explicitly use
`openLegacyCourseBundle` and `serializeLegacyCourseBundle`.

The existing record, SGF, checkpoint, study and analysis review formats remain
compatible. See [course lessons](course.md) for the file and assignment contracts.

## Status

- Status: Initial ESM/headless, browser and framework consumer evidence; broader matrix pending
- Decision: [ADR 0005](../adr/0005-initial-api-record-and-package-contracts.md)

## Distribution Direction

Selective `@0disoft/banora/diagnostics`, root and classic exports expose an optional
headless local journal. Type-only SDK reason dependencies import no runtime
controller/DOM/provider code. Unit fixtures verify actual failure projection,
cross-realm data, bounded immutable reports and no raw-text retention; packed
Node root/subpath/ES2022-only and classic VM consumers execute public artifacts.
Separate production Studio Chrome 154 fixtures check opt-in/clear/reload, actual
redacted JSON download and failed download, delayed-file consent epochs, local
action/settings discovery, four languages, keyboard/mobile/menu and zero remote
requests. Packed root/subpath/no-DOM/classic and installed Node terminal fixtures
also execute canonical diagnostic requests, failure indices/codes, bounded reports,
safe Node family/major/platform/timing projections and successful/failed atomic
report publication without input replacement. SDK environment remains explicit.
Hosted telemetry and broader browser/physical-device behavior remain unclaimed.

Use Vite library builds for ESM entrypoints, TypeScript declarations, and a browser
script distribution. React, Vue, and Svelte are optional dependencies of their
respective adapters and are not bundled into the core or required by other adapters.
Optional analysis, puzzle and renderer code must be excluded when the consumer
does not import it.

M1 validates the ESM/type package through Studio, a read-only browser example, and
a headless consumer. React, Vue, and Svelte adapters have an implemented M2 slice;
the classic browser script distribution also has a runnable consumer.

Use one repository with one common SDK package and three separate optional adapter
packages: React, Vue and Svelte. Logical core/record/renderer modules may use selective
entrypoints within the common SDK; they are not separate release units. Package
names are `@0disoft/banora`, `@0disoft/banora-react`, `@0disoft/banora-vue` and
`@0disoft/banora-svelte`, with optional `@0disoft/banora-cli`. All five were published
as the development prerelease `0.1.0-dev.1`; publication and installed-consumer
evidence belong to the [readiness review](../engineering/12-readiness-review.md#execution-evidence).
This prerelease does not establish stable support.
The initial `0.1.0` family is now published on the default channel under
[ADR 0025](../adr/0025-initial-default-channel-release.md), with fresh installed-
consumer, default installation/README and retained-release recovery evidence in
the [release record](../engineering/27-initial-default-channel-release-evidence.md).
The compatible `0.1.1` follow-up is also published on the default channel, with
fresh installed SDK/CLI/framework health and retained-release recovery; see its
[execution record](../engineering/31-studio-localization-release.md).
The `0.1.2` notice/failure localization patch also passed hosted preparation,
fresh-registry installed consumers and public release recovery; see its
[execution record](../engineering/32-notice-localization-release.md).
This does not extend the executed environment matrix or promise a 1.0 API commitment.
See [ADR 0023](../adr/0023-existing-publisher-package-identity.md). Actual symbols are
listed in the [public API](public-api.md). CommonJS support is
UNDECIDED and must not be claimed without consumer evidence.

## Runtime Boundaries

### Executed Browser Scope

The owner declined physical-device and screen-reader checks on October 12, 2026.
They are outside the required completion scope; the evidence below continues to
limit support claims to the environments and workflows actually executed.

The complete production suite passed on Windows x64 Headless Chrome 154 and on
hosted Ubuntu x64 Headless Chrome 155 (Bun 1.4.3/Node 24.21.0); the hosted run also
executed packed adapter types/SSR and the independently installed starter browser
flow. The current default-main run at `fed716a` also passed that complete hosted
scope; earlier private-PR execution remains historical evidence. See
[hosted execution evidence](../engineering/16-product-flow-audit.md).

Windows x64 Firefox 156 additionally passed the focused `--search-only`,
`--tree-only` and `--accessibility-only` production routes. These cover collection/
branch search, paged selection, preview/apply/Undo and downloaded SGF preservation;
bounded variation navigation/MN/annotations, keyboard focus, comment indicators,
locale/import changes and actual export/reopen; four-language Studio replacement/
removal dialogs and English React/Vue/Svelte sharing-cancel guards at desktop/320px
widths. The variation screenshot was inspected. This is not full Firefox feature,
mobile/physical-touch or screen-reader certification.

Windows x64 Playwright WebKit 26.6 also passed the same three focused routes.
The accessibility scenario now explicitly focuses and activates guard buttons
with Enter before checking modal Tab/Escape and focus restoration. Its original
pointer-triggered focus assumption failed in WebKit; the corrected keyboard
workflow passed in Chrome 154, Firefox 156 and WebKit 26.6 with the original
state/focus assertions retained. The narrow Korean dialog screenshot was inspected.
This Windows WebKit build reports a Safari/macOS-style user agent; neither that
string nor these results prove a real macOS Safari or iOS device was tested.

The original opt-in `--desktop-only` profile passed 19 scopes on Windows
Firefox 156 and Playwright WebKit 26.6: editing/SGF preservation, file drop, rules, recovery/
preferences, four-language UI, playback, common controlled board, classic script,
presentation, real SVG/PNG diagrams, sharing and React/Vue/Svelte framework,
texture and animation consumer flows, plus the earlier accessibility/tree/support/
search scopes. React texture screenshots were inspected on both engines. A texture fixture
initially observed its preparation status before React committed the board update;
waiting for the actual main/viewer/owned surfaces retained every forwarding,
record-preservation, cancellation and diagram assertion. This is not full Firefox/WebKit
feature coverage: CDP/touch/zoom/performance, native controlled-consumer input,
scoring, puzzle and analysis were excluded at that time. The Firefox profile executed
against clean source `f726c4d` with no further runtime or fixture correction.

The expanded 22-scope profile passed on Windows Firefox 156 and Playwright WebKit
26.6 at clean source `ee57052`, including current renamed imports/native adapters
and complete scoring, puzzle and analysis scenarios. Their 390 by 844 touchscreen
contexts retain tap, record preservation, keyboard focus, diagram and lifecycle
checks. Analysis focus is verified after explicit keyboard activation rather than
an engine-specific pointer-focus assumption. The corrected analysis route also
passed on Chrome 154. Narrow scoring/analysis screenshots were inspected; see the
[current execution record](../engineering/21-expanded-browser-execution-evidence.md).
CDP touch/zoom/performance and native controlled-consumer input remain outside this
profile, and its touch emulation is not a real mobile device/OS result.

`--zoom-only` is a separate opt-in Chrome-only native desktop page-zoom check.
Windows Chrome 154 passed 100%, 200% and 400% at clean source `544bed5`, including
four-language Studio menus/guards, keyboard/editing/Undo, actual SGF save/reopen
and English React/Vue/Svelte viewer editing. The outer window stays fixed while
the real CSS viewport/pixel ratio scale; sources/builds retain matching hashes.
See the [native zoom execution](../engineering/28-native-browser-zoom-evidence.md)
for screenshots, the corrected focus defect and explicit coverage limits.

`scripts/browser-smoke.ts` accepts a single
`--browser=chrome|msedge|firefox|webkit` alongside its existing focused flags.
It explicitly launches and verifies that engine, and emits its actual user agent.
The default and existing CI remain Chrome: no extra matrix/job or browser download
is added to CI. Other selections require an explicitly installed browser. Invalid/
duplicate selections fail before launch, and Firefox/WebKit reject Chromium-only
CDP performance measurement. Full WebKit/Firefox, actual Safari, Edge, other operating systems,
physical devices and browser floors are not verified by these declared executions.

| Surface                   | Intended environment                                    | Support status                                                                                                    |
| ------------------------- | ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Core and SGF              | Browser and Node.js, no DOM required                    | Node 24.14.0 packed consumer and Chrome 154 browser flows; broader floors pending                                 |
| SVG renderer and Studio   | Browsers with the required SVG/input APIs               | Chrome 154 full suite; Windows Firefox 156/WebKit 26.6 declared 22-scope profile; device/floor limits pending     |
| Classic browser script    | Modern browser, global `Banora` namespace               | Chrome 154 standalone viewer/edit/remount flows and packed global declarations checked                            |
| SVG/PNG diagrams          | Mounted browser board/viewer                            | Chrome 154 standalone XML, real PNG dimensions/pixels, embedded textures, errors and cancellation checked         |
| Magnified touch placement | Browser Pointer Events/SVG; optional confirmation       | Chrome 154 mobile touch emulation in Studio and React/Vue/Svelte; physical devices untested                       |
| Position comparison       | Common pinned SVG boards and native adapter composition | Chrome 154 Studio/React/Vue/Svelte flows; differences, exports, deletion/import generations and lifecycle checked |
| React adapter             | React 19, client effects and server host rendering      | React/react-dom 19.3.1; production lifecycle/Strict Mode and packed types/SSR checked                             |
| Vue adapter               | Vue 3, client mount and server host rendering           | Vue 3.5.47; production refs/lifecycle and packed types/SSR checked                                                |
| Svelte adapter            | Svelte 5, native components and server host rendering   | Svelte 5.61.1; production lifecycle and native tarball types/SSR checked                                          |
| Bun                       | Development/package scripts                             | Bun 1.x; checked with 1.4.5; consumer runtime support unclaimed                                                   |
| AI adapter                | Host-selected engine/service transport                  | KataGo 1.18.1 Eigen CPU/Windows specified model/context checks passed; broader backends unclaimed                 |

Headless imports must not reference browser globals at module initialization.
Headless core/records are intended for server-side use; board views mount after a
DOM is available on the client. Server-rendered board HTML and hydration are deferred.
Verify safe imports and this boundary in each adapter before claiming SSR compatibility.
Do not advertise native mobile or
desktop toolkit rendering based solely on browser support.

Touch release/confirm modes are opt-in SDK options; Studio and adapter examples
enable release mode. Emulated primary touch streams verify magnification, logical
coordinates under eight rectangular/cropped transforms, confirmation, keyboard
refinement, read-only behavior, callbacks and cancellation. Native adapters also
verify configuration updates, shared Viewer placement, unmount and controller
replacement. Direct input remains the SDK default. Pending view state and the
document-body lens portal are disposed with the view and excluded from records
and images. Real iOS/Android, physical pen/touch devices and screen-reader behavior
remain outside the current evidence.

Framework-independent browser use and official framework wrappers are separate
claims. A shared DOM mount API enables integration, but each wrapper's reactivity,
cleanup, SSR boundary and packaging must be verified before claiming support.
Comparison uses the common `mountComparison` view or native Board composition;
it introduces no separate framework rules or record engine. The selective
`@0disoft/banora/comparison` export imports safely on Node and mounts only in a browser.
All three native Board components forward node/reference/generation options, with
independent installed-artifact types/SSR and real production comparison flows.
Different-sized games are displayed without a diff. Selectors are bounded to 500
nodes plus selections; missing/deleted nodes and recycled IDs are handled explicitly.
React, Vue, and Svelte consumers must not load one another's framework dependencies.
Keep native component packaging isolated from the core's TypeScript build; choose
actual peer dependency metadata, artifact formats and compiler versions during M2.

## Framework Artifact Evidence

Recorded playback has a separate DOM-free `@0disoft/banora/playback` coordinator and
SSR-safe `playback-controls` mount. Studio and every complete Viewer share these
controls; optional native Viewer props forward the same bounded interval option.
Chrome 154 verifies Studio/common/React/Vue/Svelte/classic-script timing, end,
keyboard guards, imports and disposal/remount. Node packed consumers check
headless types/runtime and independent adapter artifacts check playback props
during SSR without starting timers. Background timer precision, physical devices
and other browser engines remain unclaimed. See the [contract](playback.md).

[Checkpoint recovery](recovery.md) additionally exposes a DOM-free
`@0disoft/banora/checkpoint` parser/schema and controller creation/restore methods.
Packed SDK declarations/runtime and installed Node CLI resume checks cover this
additive format; Undo remains session-local. Studio's IndexedDB autosave/backup
consumer has Chrome 154 checks for separate tabs, close/reopen, quotas, guards,
corrupt input and actual files. Broader storage/OS durability is not claimed;
see the [recovery limits](recovery.md#studio-local-drafts).

Whole-record search has a selective headless `@0disoft/banora/record-search` entrypoint.
The controller's comment preview/apply/set additions share the existing edit/Undo
and export contracts, adding `stale-preview` as a failure reason. Unit cases include
collections/branches, 4,000-move paths, bounds, stale/foreign preview refusal and
atomic cross-game edits. Independently installed Node consumers check root/controller/
search declarations and execution, including ES2022-only types without DOM.
Installed Node CLI additionally checks search/schema discovery, file/stdin queries,
portable batch preview/application, exact-source/per-comment guards, Undo/reopen and
failed-output protection, including returned paths past move 360. Production Studio
browser fixtures separately exercise public search/controller exports: collections/
branches, move 700, paging/selection, preview/cancel/apply/Undo, actual SGF download,
stale preview/result refusal, aggregate bounds, four languages and 320px/menu use.
This browser evidence covers the Studio consumer; it does not imply a new search UI
in the separate read-only viewer or framework adapters.

Agent automation is available through DOM-free `@0disoft/banora/automation` and the
optional Node 24.x `@0disoft/banora-cli` package. Installed SDK declarations/runtime and
the actual CLI tarballs/bin have Windows Node 24 evidence for machine-readable
requests/results, error codes, input limits and file preservation. This is
headless record/snapshot automation, not browser/native app remote control or a
headless SVG/PNG claim. No CLI macOS/Linux executable evidence is recorded yet.

Host-controlled boards additionally expose headless `@0disoft/banora/board-state`
DTO normalization and the SSR-safe `@0disoft/banora/controlled-board` DOM mount.
The latter mounts only in a browser and creates no record/rules controller.
All three optional packages export native `ControlledBoard` components; React/Vue
artifacts retain SDK subpath peer imports rather than bundling another SVG surface.
Independent installations check those types and actual SSR host containers without
view/input callbacks. Production Chrome 154 verifies Vanilla/React/Vue/Svelte
host decisions, stale keys, callback/read-only changes, remount, standalone SVG/PNG
and mobile-emulated confirmation/replacement/cleanup. The common surface also
checks masks, overlays, keyboard/ink/menu intentions and eight transforms.
See the [host-controlled contract](controlled-board.md). External/native transports,
physical devices, other browser engines and hydration remain outside this evidence.

Adapters peer-depend on the matching `@0disoft/banora` minor and only their own
framework major (`19.x`, `3.x`, `5.x` respectively). Framework runtimes are not
bundled into adapter artifacts. Independent tarball installations verify that the
other two frameworks are absent, declarations resolve and license/README files ship.
React/Vue ESM builds use Vite 8.4.4 and root TypeScript 7.1.2 declarations. Svelte native
components use `@sveltejs/package` 3.0.3, `svelte-check` 4.8.1 and isolated TypeScript
6.0.3 because `@sveltejs/package` requires TypeScript 6.x. Toolchain
isolation lets the root use TypeScript 7. The examples use the Svelte Vite plugin
7.3.3. These are actual checked versions, not proof of every version within a major.

`bun run smoke:adapters` uses npm from Node 24 to install isolated tarballs and
checks each framework's actual server rendering without DOM globals. Bun 1.4.2
attempted a registry lookup when resolving the then-unpublished SDK peer from simultaneous
local tarballs; npm correctly binds the supplied artifact. Workspace installation
and build remain Bun-based. Svelte SSR is compiled with its native Vite plugin;
plain Node cannot directly execute `.svelte` files.

Production examples verify shared and owned state, configuration changes, latest
callbacks, controller replacement, unsubscribe/remount and edit Undo. React's
consumer enables Strict Mode; Vue's consumer intentionally uses an ordinary ref.
These original adapter checks alone do not prove board HTML/hydration, a full SSR
framework deployment, real devices or additional framework majors. Later scoped
Firefox/WebKit execution is recorded in Executed Browser Scope above; WebKit on
Windows is not actual Safari/iOS evidence.

The SDK tarball also contains the self-contained IIFE `dist/banora.global.js` and
its ambient namespace declaration. A separate VM consumer executes that exact
installed file without DOM globals and typechecks its global API; the production
classic-script example verifies actual client mounting without `type="module"`
scripts. Vite emits the example's local script asset unchanged rather than converting
it to ESM. CommonJS support remains unclaimed.
The standalone script includes the complete package MIT notice in a preserved banner;
the tarball check verifies that notice as well as the separate LICENSE file.

Headless `@0disoft/banora/geometry` is checked without DOM type libraries. Rotation and
reflection preserve logical coordinates and crop bounds on rectangular boards;
production checks cover all eight combinations and framework configuration updates.

Diagram exports include computed presentation and captured drawing state without
cursor/preview overlays. PNG requires browser image decoding and a 2D canvas;
SVG/PNG generation is not a server rendering claim. Browser fonts are used without
font-file embedding. View bindings support export from all three native adapters and
are not called during SSR. Async encoding failure/disposal and later edits are
covered separately from successful downloads; image export never saves an SGF.

## Record Compatibility

`@0disoft/banora/analysis` is a selective headless coordinator, without DOM cancellation
types or bundled engine/transport dependencies. Requests need explicit profile or
custom scoring settings and preserve real setup-epoch history/counts. Illegal
recorded epochs cannot be silently rewritten for analysis; local SGF browsing/editing
still work. The selective headless `@0disoft/banora/katago` module has original protocol
fixtures and installed Node 24/ES2022-only type/runtime evidence. It has no automatic
process/network transport, rejects unsupported contexts and requires declared engine
perspective/capability. No actual engine/model/version was run.
See [KataGo integration](katago.md) before selecting an external backend.
The selective `analysis-view` import is SSR-safe and has isolated installed root/
subpath evidence; mounting requires a DOM. Chrome 154 verifies its common view and
runnable consumer, candidate metrics/PVs/root ownership, keyboard/emulated touch,
source preservation, exact freshness/errors and owned/borrowed cleanup. Offline
data is explicitly illustrative; manual JSON is host-controlled. No native Analysis
component exports or broader engine/browser/device support is implied. See the
[analysis view contract](analysis-view.md).

`@0disoft/banora/puzzle` is a selective headless authored-session entrypoint. Its
definitions use `banora.puzzle/v1` plus SGF initial context and explicit logical
answer-tree moves, rather than claiming automatic third-party puzzle compatibility.
The separate `puzzle-view` entrypoint imports without runtime browser globals but
mounts only in a DOM. Chrome 154 verifies the production common view/example,
keyboard/emulated touch, safe text, updates and owned/borrowed lifecycle. Native
framework Puzzle components and automatic third-party format inference are absent.

Selective `@0disoft/banora/rules` and `@0disoft/banora/scoring` imports have installed Node
24.14.0 runtime/declaration evidence with ES2022 libraries and no DOM types. Named
presets expose explicit agreed-position coverage. Score calculations are headless,
require manually correct status and do not certify prior rule legality or player
agreement. AGA pass accounting must be configured before record replay. Studio
replays its selected snapshot for counting and provides temporary manual group
controls; Chrome desktop/emulated-mobile evidence is recorded in implementation
status. This is not an adapter panel or a full tournament-conformity claim.

Initially target SGF FF4 for Go, using the [preservation contract](../product/02-spec.md#sgf-preservation).
Prioritize moves/pass, setup, branches, comments, player/game metadata, labels and
shape markers, plus implemented AR/LN lines and arrows. File bytes follow declared
encoding; string input is already decoded.
Export UTF-8 and preserve unknown properties semantically through supported edits.
Supported byte-input encodings are UTF-8, ISO-8859-1 (true Latin-1), Windows-1252,
Shift_JIS, GB18030 and EUC-KR, including common aliases in the decoder. Absent CA
defaults to Latin-1; a UTF-8 BOM selects UTF-8 when CA is absent. Mixed encoding
collections and invalid/unsupported byte encodings are rejected explicitly.
Multibyte trail bytes are decoded before treating them as SGF escapes or
delimiters; property character limits apply to decoded text. Recovery from an
ambiguous byte probe requires a matching real root `CA` declaration (or UTF-8
BOM); it does not guess an undeclared legacy encoding from comment content.
This bounded strict-decoder recovery also applies when the byte probe parses
successfully but reports mixed or unsupported root encodings. Delimiter-like
trail bytes must not turn valid comment contents into fictional collection roots.
String input is already decoded, so CA does not re-decode it. Only UTF-8/Latin-1
have fixture evidence so far; other decoder paths need fixtures before broad
encoding compatibility claims. Missing FF/GM are accepted under this FF4 Go subset;
explicitly different FF/GM values are rejected. Root-only property misuse, conflicting
setup, malformed points and duplicate property keys are diagnosed.

Default limits are 5 MiB for input and normalized UTF-8 export, 50,000 nodes,
128 nested game trees, 65,536 raw characters per property value and 1,000,000 total
expanded point-list points across the collection (`maxExpandedPoints`). Callers can
configure positive limits. Dimensions are 2 through 52, including rectangles.
`C`/`GC` text and known SimpleText fields normalize SGF whitespace; unknown values
retain their unedited escaping on export. Edits are revalidated before commit so
limit failures preserve state. Collections retain every game during editing/export.
Recorded moves execute SGF playback semantics; new user moves use the selected
rule policy. Named `RU` values are metadata, not automatic implemented rule profiles.
Positional/situational superko uses only the selected path's observed situations;
recorded repetitions remain navigable and committed setup/PL starts a new epoch.
Headless fixtures cover siblings, game changes, cache eviction, Undo/Redo and import
atomicity. The installed headless package checks the new policy/type/history and
setup reset. Chrome 154 checks actual keyboard recapture/rejection, announcements,
immutable state/events, recorded navigation and borrowed-controller disposal.
This does not establish full named tournament rules or persist custom host policy
implicitly in exported SGF; choose the policy explicitly on reopen.
Exact bytes and formatting are not guaranteed. No drop-in compatibility
with WGo.js, Goban, Shudan or jGoBoard APIs is assumed.

AR/LN now validate distinct on-board endpoint pairs and prohibit duplicate entries
(including reversed duplicates for undirected lines). Previously opaque malformed
AR/LN values are rejected instead of being accepted as unknown properties. Valid
unknown properties remain preserved. Setup editing uses AB/AW/AE/PL and creates a
separate setup child after a move; it never rewrites a move into a setup position.

Freehand annotations use Banora's versioned private BPN JSON extension, documented
in the [public API](public-api.md#freehand-record-format). Other SGF tools may not
display it. BPN was previously opaque; malformed/unsupported BPN values are now
rejected atomically rather than treated as unknown data. Other valid unknown
properties retain preservation. Version 1 keeps fractional logical points, stable
node-local IDs and drawing order through Undo/export/reopen. Input and style limits
bound SVG rendering and disallow URL paints. Pressure/smoothing are deferred.

## Placement Motion Compatibility

The opt-in [placement contract](public-api.md#placement-animation) preserves static
behavior for existing callers. It uses one bounded native transform effect per
mounted board, respects live reduced-motion preferences and has a static fallback.
Chrome 154 checks step eligibility, own-stone transform origin, redraw continuation,
atomic invalid options, navigation/import/setup/pass/Undo cancellation, re-enabling,
final SVG/PNG geometry, missing-API fallback and borrowed-controller disposal.
This is browser behavior evidence, not a frame-rate or physical-device guarantee.
Studio and React/Vue/Svelte controls also pass production checks for opt-in defaults,
Board/Viewer/owned settings, duration changes, comment redraws, static comparison,
diagram downloads, media-preference changes, controller swaps, remount and repeated
playback with at most one effect per view. Independent adapter types/SSR include
the option without running browser effects on the server.

## Texture Compatibility

Custom tiles use the bounded static-PNG contract in the
[public API](public-api.md#custom-stone-textures). Ready-tile validation is headless;
explicit Blob preparation uses browser image/2D canvas APIs and makes no fetch.
The SDK does not accept texture URLs directly or extract them from SGF. PNG/JPEG/WebP
preparation, eight cropped rectangular transforms, standalone PNG pixels, image
deduplication, cancellation and object-URL cleanup have Chrome 154 evidence.
Studio and React/Vue/Svelte file-selection/reset controls pass real production
checks, including native prop forwarding, controller swaps, remounts and late-result
rejection. Independent adapter tarballs check those props with strict types and SSR.
Other browsers/devices and arbitrary image corpus coverage remain unclaimed.
Setting textures alone does not enable placement motion; it remains separately opt-in.

## Share Compatibility

The versioned embedded-SGF fragment protocol is documented in the
[public API](public-api.md#embedded-share-links). It has no server dependency,
requires a compatible destination page, and imposes a 16,384-character maximum
(callers may lower it). It is unrelated to WGo.js/Goban share URLs. Node paths use
game/child indices, not serialized IDs. Existing `loadSgf` callers remain compatible;
the optional locator selects a validated target in the same atomic import.
Headless tests and the installed Node consumer verify Unicode, collections,
branch targets, position redaction, malformed inputs, bounds and dirty guards.
Browser opening/copying evidence is tracked separately in implementation status.
Link encoding supplies no hosted storage, encryption or cross-browser URL-length
guarantee. The public static demo does not store shared records. Position links
deliberately omit capture/repetition/rule history.

## Local Engine Compatibility

The host-owned CLI has [actual KataGo evidence](../engineering/11-live-katago-evidence.md)
for version 1.18.1 Eigen CPU/Windows x64 and the specified small model/config on
Bun 1.4.2 and Node 24.14.0. All three reporting perspectives and scoped query/
termination/host-failure checks pass. This is headless stdio integration evidence;
other engines/models/backends, prediction quality and automatic browser connections
remain unclaimed. The common SDK still bundles no engine/model/process transport.

## Versioning and Migration

Use semantic versioning and document breaking consumer changes, including during
pre-1.0 development. Add migration examples when changing actions, events,
coordinates, ownership, record semantics or package exports. Maintain a documented
deprecation path when feasible; never silently reinterpret saved records.

The initial 0.1 release line preserves its published consumer contract through
compatible patch updates. Intentionally incompatible API/consumer changes require
a new 0.x minor with migration notes and new consumer evidence. Published 0.1
CLI and adapter peers accept `>=0.1.0-dev.0 <0.2.0`. Each package family advances
as one release. Checkpoint/storage schema versions are
independent of package versions and unsupported future records remain preserved.

Keep dependencies on explicit compatible major lines, allow stable updates within
those lines, and promote a new major after focused consumer compatibility checks.
Lockfiles capture the exact dependency graph used for a build; they are not a
policy of permanently freezing dependencies.

### Upgrade from 0.1.3 to 0.2.0

The local 0.2.0 candidate's CLI and React, Vue and Svelte adapters declare
`@0disoft/banora >=0.2.0 <0.3.0`. Upgrade the SDK and every installed Banora
CLI/adapter to 0.2 together. npm strict peer resolution rejects the 0.2 SDK
with any 0.1 CLI/adapter. The existing Node/framework major lines and public
entrypoints, CLI commands and v1 saved-data contracts apply to the candidate.
See the [0.1.3 migration notes](../../packages/sdk/README.md#upgrading-from-013).

The release check uses the 0.1.3 SDK-produced checkpoint fixture and the
0.1.3 CLI-issued request. Installed consumers also exercise SGF collections
and raw properties, share links, puzzle data, and framework declarations/SSR.
See the [local verification record](../../VALIDATION.md#013-to-020-upgrade-candidate).

### Upgrade from 0.2.0 to 0.3.0

Install the 0.3 SDK and all Banora CLI or adapter packages that your project
uses together. The CLI and React, Vue and Svelte adapters declare
`@0disoft/banora >=0.3.0 <0.4.0`. The SDK can also be upgraded on its own in
an SDK-only project. See the [tarball installation instructions](../../packages/sdk/README.md#upgrading-to-030).

The existing SDK entrypoints and one-shot record search, CLI arguments and
automation request schema, and adapter public entrypoints carry over. SGF,
checkpoint, share link and puzzle formats require no conversion for this upgrade.
The worker import and paginated search session are additive SDK APIs.
See the [local verification record](../../VALIDATION.md#020-to-030-upgrade-candidate).

### Upgrade from 0.3.0 to 0.4.0

Upgrade the SDK and each installed Banora CLI or adapter together. The 0.4
CLI and adapters require `@0disoft/banora >=0.4.0 <0.5.0`.
Existing imports, SGF, checkpoint v1, authored puzzle v1, share links and CLI
requests keep their existing contracts. Diagram books introduce their own
`banora.diagram-book/v1` manifest. Batch analysis is available through the
existing analysis entrypoint and provider interface.
See the [local upgrade evidence](../../VALIDATION.md#030-to-040-upgrade-candidate).

## Release Evidence

Validate the packed artifact in Studio, the read-only browser example and a headless
consumer, check declarations, exports, asset paths and notices, and run the relevant
examples. Reopen Studio's exported SGF to confirm the editing loop. Record the actual
framework peer/compiler versions and independently run each adapter consumer as it
ships. Verify client-only DOM creation, update propagation, remount cleanup and package
types/artifacts rather than inferring compatibility from the plain-browser example.
Scope checks and releases to changed packages and affected consumers; common SDK
changes may require adapter checks, but unrelated edits do not require a full matrix.

### Upgrade from 0.4.0 to 0.6.0

Install the 0.6.0 SDK, CLI and adapters together if the consumer uses their peer
relationships. CLI and adapters require `@0disoft/banora >=0.6.0 <0.7.0`.
Existing single-position and selected-position analysis APIs are retained.
Existing SGF, checkpoints, share links, puzzle files and CLI requests use their
existing versions and require no conversion. Studio introduces a separate
[review file](analysis.md#game-review). Its creation and replay use the
existing SDK package and do not migrate the draft database.

### Upgrade from 0.6.0 to 0.7.0

Upgrade all installed Banora packages together. The 0.7 CLI and React, Vue and
Svelte adapters require `@0disoft/banora >=0.7.0 <0.8.0`. Existing SGF,
checkpoint v1, share link, puzzle v1, CLI request and analysis review v1
files can be opened directly. Studio's local drafts retain the existing storage
and restore flow. The new project, materials and embed schemas are independently
versioned. See the [study contract](study-project.md) and [validation](../../VALIDATION.md#070-study-projects-and-teaching-materials).

### Upgrade from 0.7.0 to 0.8.0

Upgrade the SDK, CLI and installed adapters together. The CLI and the React,
Vue and Svelte adapters require `@0disoft/banora >=0.8.0 <0.9.0`. Existing
SGF, checkpoint, automation, puzzle, review, study project, materials and
embed formats retain their versions. `openStudyProject` retains its
`onCheckpoint` observer. `prepareStudyProjectAsync` is additive.

Studio continues to read v1 local drafts and backups. Optional study data in a
new saved draft uses the existing database and an attachment entry written
with the record revision. Older Studio versions can open the record portion
of a draft or backup that contains a study. Use a portable study project file
to carry the study through an older Studio version.

### Upgrade from 0.8.0 to 0.9.0

Upgrade the SDK, CLI and installed adapters together. The CLI and React, Vue
and Svelte adapters require `@0disoft/banora >=0.9.0 <0.10.0`. Existing consumers
and portable SGF, checkpoint, share, puzzle, review and study files require no
conversion. Local review progress uses a separate schema and optional records
in the existing Studio database. The launcher still accepts two positional
paths. Use the same host and port to reach a previously saved browser slot.
See the [review contract](analysis.md#game-review).

### Upgrade from 0.9.0 to 0.10.0

Upgrade the SDK, CLI and installed adapters together. The CLI and the React,
Vue and Svelte adapters require `@0disoft/banora >=0.10.0 <0.11.0`. Existing
SGF, checkpoints, review archives, locally stored review progress, study projects
and teaching material outputs retain their formats. The course and standalone
lesson entrypoints are additive. See [course lessons](course.md).

### Upgrade from 0.10.0 to 0.11.0

Upgrade the SDK, CLI and installed adapters together. The CLI and the React,
Vue and Svelte adapters require `@0disoft/banora >=0.11.0 <0.12.0`. Course,
offline lesson and study files retain their schemas. Existing string-based
SDK calls and CLI commands keep working with the same inputs. The compiler
for Blob-backed lesson publication is additive. Course recovery adds optional
records in the existing Studio database and uses the same autosave preference.
See [course lessons](course.md) and [validation](../../VALIDATION.md#0110-course-recovery-and-repeat-publication).

### Upgrade from 0.11.0 to 0.12.0

Upgrade the SDK, CLI and installed adapters together. The CLI and the React,
Vue and Svelte adapters require `@0disoft/banora >=0.12.0 <0.13.0`. Course,
study, portable review and review progress files retain their schemas. The
review library reads the original single-slot draft from the same IndexedDB
database and converts it atomically when its next progress write succeeds.
The launcher continues to accept positional paths, `--config` and `--port`.
See [game review](analysis.md#game-review).

### Upgrade from 0.12.0 to 0.13.0

Upgrade the SDK, CLI and installed adapters together. The CLI and the React,
Vue and Svelte adapters require `@0disoft/banora >=0.13.0 <0.14.0`. The new
reader accepts earlier `banora.course/v1` files and preserves their original
study sources. Existing `prepareCourseLesson` consumers get the same selected
data and version for the same material. New HTML exports embed an updated
player and a separate progress identity payload.

`CourseBundle.lineage` and the Blob compiler's `lineage` parameter are optional.
Studio adds this course UUID to new downloads and saves it in the existing
recovery manifest. v0.12 readers enforce the original field list. To send a
teacher bundle to a v0.12 reader, open it with v0.13 and serialize a copy with
`lineage: undefined`. This copy uses edition-scoped progress in v0.13. The
original can keep its identity across revisions.

New learner HTML imports previous local totals when the same publication is
opened at its original path, then saves progress in a separate learner
IndexedDB database. Learner backups use `banora.lesson-progress/v1` and are
imported by the v0.13 player. See [learner progress](course.md#learner-progress).

## Upgrade from 0.13.0 to 0.14.0

Upgrade the SDK, CLI and any React, Vue or Svelte adapters together. Existing
SDK and CLI entry points, teacher `banora.course/v1` bundles, study sources and
published lesson identities keep their formats. The `@0disoft/banora/course`
entry point adds `compareCourseRevisions` and `matchingCoursePuzzles`.

Keep the HTML at the same path in the same browser profile to carry forward
local progress. New lessons write one IndexedDB row per puzzle identity and
merge the v0.13 course-wide records on open, focus and export. Earlier v0.13
lessons can keep writing their original storage. Transfer new results to a
v0.13 lesson by importing a compatible current-edition v1 backup. Other
locations and profiles can exchange matching v1 results or use the v0.14
all-edition v2 archive. The v0.14 player supports both formats.

## Upgrade from 0.14.0 to 0.15.0

Upgrade the SDK, CLI and any React, Vue or Svelte adapters together.
Existing v1 SGF companion files, study projects, course bundles and learner
progress files continue to use their established readers. Review exports
keep the same `banora.analysis-review/v1` structure.

The review adds an optional reason to move summaries and the KataGo adapter
exposes a restricted-move operation. Existing `AnalysisProvider.analyze`
consumers can continue calling that API. Restricted estimates use an
optional sidecar. Restore the source review with the same game and settings
before importing it. See [practice and remeasurement](analysis.md#practice-drafts-and-remeasurement).

## Upgrade from 0.15.0 to 0.16.0

Upgrade the SDK, CLI and any React, Vue or Svelte adapters together. The
course bundle, source study, learner data, and v1 and v2 learner backup
formats stay at their existing versions. Existing string-based course
functions, the Blob compiler's `prepare` method, and the `course-export`
and `course-chapter` CLI commands retain their interfaces.

`CourseLessonCompiler.open` and `createChapter` return the verified source
Blob and chapter details. Hold the same Blob instance through selection
edits to reuse source validation. `checkCourse` and the CLI's new
`course-check` and `course-publish-batch` commands are additive.
See [Course Lessons](course.md).

## Upgrade from 0.16.0 to 0.17.0

Upgrade the SDK, CLI and React, Vue or Svelte adapters together. Existing
course bundles, embedded studies, learner progress files, and CLI output
schemas retain their formats. `getCourseIssue(error)` is an additive accessor
on the course entry point. Existing exception types and lesson payloads
remain compatible. See [Course Lessons](course.md).

## Upgrade from 0.17.0 to 0.18.0

Upgrade the SDK, CLI and React, Vue or Svelte adapters together. Studio KataGo
profiles, SDK analysis providers, review archives and progress snapshots retain
their existing contracts. `review-batch` and its manifest/checkpoint formats
are additive CLI surfaces. The batch emits the existing portable review format
for Studio. See [resumable terminal batches](analysis.md#resumable-terminal-batches).

## Upgrade from 0.18.0 to 0.19.0

Upgrade the SDK, CLI and React, Vue or Svelte adapters together. The course
bundle, study project, published lesson data, learner progress and CLI output
retain their existing formats. `exportCoursePreview(input, locale?)` is
additive on the course-lesson entry point. Its preview mode keeps progress in
memory. On first opening the Studio course library, an existing single-slot
draft is copied into the library. Its original keys remain readable to older
Studio versions. Edits to the migrated draft use the new library keys.
See [Course Lessons](course.md).

## Upgrade from 0.19.0 to 0.20.0

Install the SDK, CLI and React, Vue or Svelte adapters together. Earlier course
bundles, study files, review saves, progress backups and Studio draft records
retain their formats. `reportCourseProgress` and the CLI `course-results`
command add teacher reports without changing the offline learner player.
An opened course without a lineage retains its exact-edition identity.
See [learner submissions](course.md#collect-learner-submissions).

Record actual tested runtime versions in the [implementation status](../engineering/08-implementation-status.md).
The [maintenance release record](../engineering/36-maintenance-release.md)
documents the published 0.1.3 package family. The 0.2.0 and 0.3.0 evidence above
applies to locally packed candidates.

Local [release preparation](../ops/release.md) checks retained exact tarballs and
production examples from clean committed source, with independently installed
SDK/CLI/framework consumers and a standalone starter. A prepared unsigned bundle
and its isolated [restaging](../ops/rollback.md) are not registry publication or a
live host rollback. Restoring older artifacts still requires checking the target
host's APIs and supported saved-data versions; no automatic data downgrade occurs.
