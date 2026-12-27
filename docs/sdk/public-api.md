# SDK Public API

## 3.9 Course source diagnostics

The course entry exports CourseSourceCheck and
checkCourseSources(file, texts, history?, signal?) returning a promise
of a readonly array in input order. fileNumber is one-based. reason is
null for an individually valid source with no detected collision.
invalid-document covers decoding or opening a document, unlinked means
no unique binding, origin means the stored revision could not be proved,
merged-source reports failed second-parent verification, material covers
study projection or conflicting stored material, and selection covers
position mapping or chapter compilation. duplicate-document takes
precedence over duplicate-target. Both members are flagged unless a
more specific file failure already applies.

chapters is null for unknown scope. Otherwise it lists potentially
affected chapter IDs with matching recorded assignment IDs. An empty
assignment list cannot prove absence of external distributions.
mergeChapters carries available adoption evidence. No package, draft or
approval is returned. Invalid counts, total byte limit, base, history
and cancellation reject the call. Successful checks do not guarantee
aggregate compilation or substitute for refreshCourseSources.

## 3.8 Analysis reuse evidence

The analysis entry exports ReviewReuseDiagnostic. Read the frozen
`review.reuseDiagnostics` array after rebaseRevision or rebaseArchive,
or `result.review.reuseDiagnostics` after rebaseMerge. Each row records its
zero-based target index, outcome and sources at rebase time. Subsequent
runs do not change this report. Fresh and reopened reviews have an empty
report. The diagnostic data is never written to portable or progress files.

- reused means at least one normalized result was adopted. pending means
  no result could be adopted. conflict means two eligible results disagreed
  and both were withheld. gap means the target position could not be
  analyzed, so its sources were not evaluated.
- Each source identifies the assigned revisionId in input order. Its status
  is matched, missing (no corresponding row in that line), not-ready,
  input-mismatch (engine, provider, limits or context), or invalid-result
  (normalization for the destination failed). A match alone does not settle
  a conflict. These IDs describe the supplied snapshots and cannot prove
  who authored a file. Invalid input archives still fail as a whole.

The first parent still determines the engine, provider and limits.
Use the current review plan for runnable rows. See [analysis selection](analysis.md)
for request budgeting.

## 3.6 Cooperative revision comparison

Import DocumentSession from @0disoft/banora/automation or the root SDK.
Use `await session.compareRevisionsAsync(from, to, { signal })` to obtain
the same frozen RevisionComparison, ordering and selections as
`session.compareRevisions(from, to)`. The options and AbortSignal are optional.
Unknown revisions reject. The two frames are fixed at invocation, even if
the active head subsequently moves. The call neither selects a revision
nor publishes events. Abort before starting or between slices rejects
with the signal's reason. Small comparisons may complete in one turn.
No partial comparison is exposed. Cancel obsolete work and verify ownership
before displaying a result. The method does not make merge resolution or
rendering asynchronous.

## 3.4 Course updates from a direct second parent

refreshCourseEdition and refreshCourseSources accept a v3 merge whose
second parent is the exact published revision. Existing primary ancestry
is unchanged. A remote ancestor further back is insufficient. Both paths
check stored SGF, baseline, selection, rules and all position bindings.
For a merge, each selected line must preserve stable node identities, moves,
setup, turn, board size and handicap. Sibling order and notes may change.

Each affected update adds mergeChapters, an array of CourseMergeChapter.
Each row contains chapter, adopted, removed, unverified and assignments
(matching publication assignment IDs by course, chapter and source hash).
Counts refer to selected diagrams. A missing node is removed. A retained
ID with a different move or an unverifiable origin is unverified. On
rejection, getCourseIssue(error) can return code merged-source with the
same breakdown for the failing source. No partial edition is returned.
Existing study, attachment, selection and package limits still apply.

## 3.3 Analysis from two direct parents

Call await AnalysisReview.rebaseMerge(session, revisionId, leftText,
rightText, from?) from the analysis entry. Supply two analysis-review/v1
archives in parentRevisionIds order. The merge may be inactive. The optional
locator selects the target line. The default follows the merged selection
and first children. The API uses Studio scoring defaults.

Each file must pass openRevision against its assigned parent, including
branch, context fingerprints and result validation. Files contain no
revision ID. Identical input histories cannot establish authorship or
distinguish copied files. Persistent node IDs come from the verified
document, never from move coordinates. The first archive sets the engine,
provider and limits. A different model, configuration, provider, budget,
rules, komi or move history cannot contribute mismatching rows.

The result contains a fresh review and zero-based arrays left, right,
shared, conflicts and pending. Identical normalized answers count once as
shared. Conflicts are a subset of pending. Unavailable positions are not
queued. Call review.run(provider, identity) to fill pending rows or save()
when at least one answer is ready. Reuse counts describe the initial plan
and are not persisted. Neither parent is modified.

## 2.4 Revision research

PositionResearch from the record-search entry retains one completed index.
Call await research.update(recordOrSnapshot, { signal, onProgress }) with
an immutable SDK SgfRecord or DocumentSnapshot. The result contains index,
documentId, revisionId, reused, replayed and restored. The latter counts
ancestor steps replayed to reach a changed path from a sparse anchor.
Raw record hits use controller-local node IDs. Document hits use persistent
node IDs. Resolve the returned locator on the corresponding snapshot.
The index supports the existing search, continuation and encoding APIs.
A superseded update rejects with AbortError. clear() invalidates pending
updates and releases the previous index. Use a separate owner per tab.

AnalysisReview.forRevision(snapshot, settings, options?, from?) and
AnalysisReview.openRevision(snapshot, settings, archive) bind a review
to an immutable document revision. revisionId and referenceAt(index)
identify its source. review.rebaseRevision(target, settings, from?) returns
a new review for the target selection and first-child continuation.
The source must be idle with a known engine. The engine, provider and
limits stay fixed. Only matching persistent nodes with equivalent context,
rules, settings and history receive freshly normalized results. Imported
rows keep file provenance. plan() lists pending work. The convenience
AnalysisReview.rebaseArchive(from, to, text) uses Studio scoring defaults.
For other settings supply the original and target settings explicitly.
An archive is checked against the source contexts and does not authenticate
the engine operator. The existing review file format is unchanged.

In run(), opt in with cache and reuseBeforeBudget: true to check verified
cache entries across the selected range before charging live visits.
plan() remains a pre-cache estimate. Default budgeting is unchanged.

CLI document-position-search --input DOC [--from BASE] [--to TARGET]
--pattern PATTERN supports the existing position search flags. Omit TARGET
to use the head. BASE is built within this invocation. There is no disk
cache. document-review-rebase --input DOC --from BASE [--to TARGET]
--review REVIEW [--output FILE] returns reused and pending counts/indices.
With no reusable answers the command refuses to write an output file.

## 2.3 Tracked course updates

The course entry exposes three async operations for verified portable
course v2 and edition v3 Blobs.

- inspectCourseEdition(file, history?) returns edition, legacyPackage and a
  banora.course-sources/v1 report. Sources list SHA-256, documentId,
  revisionId, position bindings, chapters, extractable and matching
  publications. Matching requires the same course ID and source digest.
- extractCourseSource(file, chapterId) bootstraps a StudyDocument for
  content-bound sources. Store the study and its checkpoint privately.
  Authored or advanced sources require their existing document journal.
- refreshCourseEdition(file, text, history?) takes a checkpoint/v3 or
  study-project/v3 JSON string. Matching legacy v2 inputs are also accepted. It returns the normalized base, edition,
  legacyPackage and update report. Send createEditionDelta(base, edition)
  to a recipient with the same base. applyEditionDelta also accepts a
  portable v2 base and derives its deterministic edition.

- Since 2.9, refreshCourseSources(file, texts, history?, signal?) accepts
  one to twelve document JSON strings up to COURSE_REFRESH_BYTES (96 MiB UTF-8
  combined). Returns base, edition, legacyPackage, updates in base source
  order, impact, hasHistory, baseDigest and targetDigest. Each update's
  reusedSources counts unchanged source bytes across the entire batch.
  Only records for the same course are included. hasHistory indicates
  at least one matching record and cannot prove history is complete.
- createVerifiedEditionDelta(base, edition, approval, signal?) takes the
  reviewed baseDigest and targetDigest in approval, checks both inputs,
  and returns a delta Blob only after replay verifies the target digest.
  Cancellation is checked between stages. Pass the normalized base from
  the candidate for originally unlinked inputs.

Each submitted document must match exactly one source. The stored revision must be on
the primary path or be the verified direct second parent of the head. Both
paths require matching checkpoint content, selection, rules and
position bindings. Existing positions follow node references through SGF
reordering. Repeated targets need unambiguous captions. Missing assigned
positions or puzzles, duplicate source identities and digest collisions
block the entire update. Checkpoint input retains the study attachments.
A study can also change captions, order or puzzles. Commit the full edition
only after reviewing changes. The journal validates record ancestry and
does not establish authorship or version independently edited attachments.

Unchanged source Blobs and chapter selection IDs are reused. Input
validation still checks all sources. BANORD2 transmits the target manifest
and added source bytes, not a binary diff within a changed study. An
unchanged reapplication returns the existing edition. The legacyPackage
projection excludes revision links and is suitable for existing editors.

CLI commands return banora.cli/v3. Use document-course-inspect --input FILE
[--history FILE], document-course-source --input FILE --chapter ID
[--checkpoint] --output FILE and document-course-refresh --input FILE
--source FILE [--history FILE] [--delta] --output FILE. Source export
defaults to a study, and --checkpoint exports its record for Studio.
Refresh defaults to a linked edition. Use --delta for an update and
document-course-apply --base FILE --input UPDATE --output FILE to apply it.

## 3.1 Repeated merges and common revisions

previewMerge traverses both parent graphs. A shared revision is a candidate
only if none of its descendants are shared and it contains every node present
on both sides with differing properties or child lists. A unique shared tip
is selected automatically if eligible. With multiple tips, confirm a listed
candidate even if only one is eligible. If none qualify, invalid-base has
an empty candidate list. Compare full checkpoints before proceeding. The preview reports commonRevision, alreadyAppliedRevisions
and pendingRevisions. Counts describe transaction entries in this delivery
relative to the active ancestry. incomingChanges counts changed nodes
relative to the chosen common revision. baseRevision is still the first
transport base, which can be older than the common revision.

Catch MergeBaseError from the automation entry. For ambiguous-base, present
its candidates and inspect them with session.getRevision(id). After user
confirmation call session.previewMerge(delta, { commonRevision: id }) again.
An unrelated or dominated choice fails with invalid-base. With incomplete-history,
exchange one new shared checkpoint before diverging again. Never guess a missing
parent from equal moves. A failed preview leaves the original session untouched.

## 3.0 Offline document delta and three-way merge

Use await session.createDelta(baseRevision) to produce banora.document-delta/v2
from a strict ancestor to the current head. The JSON contains documentId,
bases (revisionId and digest pairs), head, parent-first entries and digest.
The writer supplies one base by default. Since 3.2, the receiver can call
await session.createBaseOffer([leftId, rightId]) from the automation API.
DocumentBaseOffer (banora.document-bases/v1) contains documentId, bases and
historyDigest covering their combined ancestry. Select 1–256 distinct IDs.
On the sender call await session.createDelta(baseRevision, { offer }).
The original base remains first. Only verified additional ancestor tips
can exclude more entries. Unknown revisions or inconsistent history fall
back to single-base export. Invalid selections and oversized input (over
64 KiB) are rejected. If previewMerge throws DeltaBaseError, request a
fresh delta from error.baseRevision without an offer.

Readers verify all supplied bases and accept
only entries needed by the target head. Incoming merges must reproduce their
capture, including the ordered node IDs, from both parents and stored decisions.
Keep JSON key order. Use Web Crypto. Digests detect changed content and do not authenticate authors.

Since 2.7, pass { mergeIndependentDeletions: true } as the optional
second argument to previewMerge to combine disjoint subtree deletions at
different parents. This only extends divergent tree decisions when both
sides preserve all surviving edges in order, with no overlapping deletions,
additions, moves, or edits within removed subtrees. The default is off.

preview.inspectConflict(key) reads full base, local and incoming text
and zero-based locators on demand, leaving the bounded summaries intact.
Tree sides contain SGF and a null locator. Field sides contain decoded
values, with plain text for a single comment. Unknown keys throw.
preview.assertFresh() throws if the original head or journal length
changed. Call it before adopting a previously resolved candidate. Also
validate the application editor and its tab ownership. Neither method
is included in JSON output.

Use await session.previewMerge(delta) to validate the document, base contents,
lineage, transaction identities and bounded replay. Inspect mode, incomingChanges,
conflicts, localRevision and incomingRevision. Each conflict supplies key,
nodeId, property and shortened base/local/incoming previews. Call
preview.resolve(choices) with a JSON object mapping every conflict key to
"local" or "incoming". Omit choices when there are no conflicts. This returns
an independent DocumentSession. The original session and its subscribers are
untouched. A changed head invalidates the preview. Adopt the returned session
and save its createCheckpoint() output explicitly.

- unchanged covers an update already present on the active path.
- fast-forward replays a compatible continuation with its revision IDs.
- merge compares the nearest shared revision, preserves independent property
  edits and joins distinct appended moves. Coupled SGF setup/move, marker and
  assessment properties are resolved as groups. A deletion versus an edit,
  competing branch order or ambiguous additions require a tree choice.
  Divergent merges preserve both parents and adopted node IDs. The first
  parent drives undo and redo. To inspect the second, use getRevision.
  Either parent can be an export base. The first transfer base must be
  in the recipient's head ancestry. Additional bases may be inactive.
  Treat generated merge transaction IDs as opaque. Each new resolution
  has a distinct ID even for the same delivery and journal length.
  A merge adds incoming dependencies and one resolution to the history budget.
  Legacy v1 deltas are verified against their original base and replayed
  with the old allocation ordinals. Historical captures cannot reconstruct
  missing parents. Use a fresh shared backup for such incomplete history.
- Existing journal and 64 MiB limits apply. Resolve at most 512 property
  conflicts including any tree choice. Large or conflicting files can be
  rejected before adoption. Keep both source backups.

CLI commands use banora.cli/v3 responses. Produce a standalone delta with
document-delta --input edited.json --base ANCESTOR --output changes.json.
Inspect with document-merge-preview --input local.json --delta changes.json.
Apply with document-merge --input local.json --delta changes.json --base
LOCAL_REVISION [--choices decisions.json] --output merged.json.
The base for application is the local head returned by the preview.
The output file is a v3 document checkpoint.

## 2.1 Revision history

DocumentSession.listRevisions() returns frozen rows in journal order including
the origin and inactive branches. Each row exposes revisionId, parentRevisionIds, incompleteProvenance,
transactionId, selection, changedNodeCount and current. getRevision(id) reads
the immutable snapshot without changing the live head. exportRevision(id)
produces a materialized legacy checkpoint for the specified revision.

compareRevisions(from, to) returns added, removed and modified NodeReference
arrays and before/after selections. Compare node properties and ordered child
references through the corresponding snapshots. Selection alone does not
modify a node. Direct first-parent comparisons reuse the transaction receipt.
For distant pairs, bounded receipt sets can narrow candidate IDs. Each
candidate is checked against both endpoints, preserving index order and
excluding reverted edits. Larger sets fall back to full traversal.
The comparison covers record nodes and excludes analysis settings.

restoreRevision(revisionId, baseRevision) checks the current revision before
moving the head. An unknown target or stale base throws without publication.
Restoring the current head is a no-op. Restoring a first-parent ancestor preserves a redo
path to the old head. Other moves clear the redo stack while retaining every
branch. The next edit branches from the restored revision. Use createCheckpoint()
to persist the head. Restoration does not consume an extra revision slot.

CLI commands accept --input FILE or --input - and return banora.cli/v3.
Use document-history to find IDs, document-compare --from ID --to ID to
compare, and document-restore --base CURRENT_ID --revision TARGET_ID
[--output NEW_FILE] to move the head. Without an output file the restored
checkpoint is included in stdout. Input files are protected from replacement.

## 3.0 Document API

Import DocumentSession from @0disoft/banora/automation or the root SDK.
Use fromSgf(text), migrate(v1OrV2Checkpoint) or open(v2OrV3Checkpoint).
ancestryOf(id) returns primary (including the current head), merged or unrelated.
Course refresh can verify a direct second parent since 3.4.
getSnapshot() returns a stable immutable view with selection, reference(locator),
locate(ref), getNode(ref) for properties and getChildren(ref). subscribe(listener)
returns an unsubscribe function and reports subsequent head changes.
React and Vue expose useDocumentState. Svelte exposes createDocumentStore.

transact({baseRevision, transactionId, operations}) accepts select(target),
play(point or null), comment(text), remove and reorder(index). Each operation
has an op field and named arguments. bindEditor(controller) requires an exact
materialization and returns a save callback. Call save.preview() for a
HistoryBudget without publishing. remainingRevisions, remainingWork and
remainingBytes are signed balances after the pending save. fits is true
when all are nonnegative. Work charges nodes before each transaction
times operation count against 2,000,000. The byte budget charges UTF-8
JSON of the origin plus 1024 bytes and each journal entry plus 128 bytes.
This estimates journal limits only, independent of available device storage.
A stale binding throws. Call save() to recheck and publish. A matching
single selection or comment uses select or comment. Otherwise capture contains
a full checkpoint and preorder nodeIds with null for new nodes. Imports
invalidate a binding. The receipt includes parentRevisionIds, revisionId,
transactionId and changedNodeIds. Reusing a transaction ID with the same
normalized operations and base in this journal returns the original receipt.
A different payload or stale base fails. undo() and redo() return booleans.
createCheckpoint() persists origin, ordered transactions, revision head and
redo chain. exportLegacy() materializes the current v1 checkpoint.
The document budget is 64 MiB including reserved overhead, 256 revisions,
128 operations per transaction and two million cumulative input nodes
times operation counts. A capture costs the size of its complete checkpoint.
New move IDs encode the revision and zero-based operation ordinal (_p).
New editor capture IDs use the revision and preorder ordinal (_c).
A legacyIndex preserves the original v2 allocation when replaying migrated entries.
A join records its commonRevision, mergeIndependentDeletions policy, choices
and ordered capture nodeIds. Replay verifies this mapping against both parents.
Keep the full journal before starting a fresh document from a legacy export.

executeDocumentAutomation accepts {schemaVersion: "banora.automation/v3",
checkpoint, transaction} with a banora.checkpoint/v3 checkpoint. CLI document-schema describes supported actions.
document-migrate, document-inspect, document-run and document-export take
--input. With --output the file contains the checkpoint and stdout carries
banora.cli/v3 metadata. The run input is the automation request.

The study-project entry exposes migrateStudyDocument, openStudyDocument,
serializeStudyDocument and exportLegacyStudyDocument. The writer emits banora.study-project/v3. Positions use stable
references. Unresolved positions block export. The course entry exposes
migrateCourseEdition(packageBlob, optionalStudyDocumentsBySourceSha256),
openCourseEdition, createEditionDelta and applyEditionDelta. Supply matching
study documents to keep authored identities. Migration without them assigns
content-derived IDs for each legacy source. BANORA3 stores a checksummed
binding manifest and the original deduplicated BANORA2 package. BANORD2
carries the new manifest, exact edition hashes and the source delta.
Hashes detect corruption and do not prove authorship.

- Status: Core, SGF, controller, board, viewer and three optional framework adapters implemented
- Product contract: [Specification](../product/02-spec.md)
- Architecture: [ADR 0001](../adr/0001-initial-architecture-boundaries.md)
- Initial contracts: [ADR 0005](../adr/0005-initial-api-record-and-package-contracts.md)

## DOM-free diagram generation

`renderDiagramSvg`, `DiagramSource`, `DiagramSvgOptions` and `DIAGRAM_SVG_LIMITS`
are additive root/classic and `@0disoft/banora/diagram` exports. Rendering an
existing controller state, rules Position or controlled BoardSnapshot requires
no DOM, external asset or record mutation. See [diagrams](diagrams.md) for
sources, options, input/output limits and the one-position boundary.

## Explicit Local Diagnostics

Root and selective `@0disoft/banora/diagnostics` exports expose `DiagnosticJournal`,
`describeDiagnosticFailure` and their readonly input/event/environment/report types.
The journal records explicitly submitted closed operation/status/code data, gives
each occurrence a local ID and returns frozen bounded snapshots/retained summaries.
`clear()` removes current evidence without mutating historical caller-held reports.
Unknown reason text becomes `unknown`; raw errors or arbitrary metadata are not
accepted. Typed controller/SGF/analysis maps exhaust their existing reasons and add
safe recovery guidance without changing those commands' return contracts.
See [diagnostics](diagnostics.md) for all limits, identifiers, environment privacy,
retry guidance and host opt-in/storage/sharing ownership. No automatic logging,
network, timer or controller observation is installed. Studio separately consumes
this module through opt-in session collection and Help inspection/clear/download;
the [consumer contract](diagnostics.md#studio-consumer) names its exact coverage.
`diagnoseAutomation` and `AutomationDiagnosticResponse` are additive automation/
root/classic exports. They execute the canonical request once and return safe
bounded evidence without authored output. The optional `banora diagnose` terminal
command owns file/environment/timing projection; see the
[terminal contract](diagnostics.md#terminal-and-automation-consumer).

## Implemented Core Exports

The [terminal automation API](automation.md) exposes discoverable, versioned JSON
commands for headless record operations and checked external snapshot inspection.

For a host-owned engine/server state, use the additive
[controlled-board API](controlled-board.md): checked immutable snapshots, shared
SVG presentation and intentions without creating a Banora record controller.

After `bun run build`, `@0disoft/banora/core` and the root export expose:

- `createPosition({ width?, height?, toPlay?, rules? })`: immutable position;
  dimensions are integers from 2 to 52, defaulting to 19 square. Invalid options throw.
- `play(position, { x, y }, color?)`, `pass(position, color?)` and
  `setup(position, stones, toPlay?)`: structured `MoveResult`, with a new immutable
  position on success and a typed reason on failure. Setup is atomic and starts a
  new repetition epoch, clearing simple ko and prior superko membership.
- `stoneAt(position, point)`, `isOnBoard(position, point)` and `opposite(color)`.
- `comparePositions(before, after)`: frozen row-major `PositionDifference[]` with
  logical `point` and `before`/`after` colors or null. Matching dimensions are
  required; mismatch throws `RangeError`. This compares visible stones only,
  not turn, captures, rules, repetition history or annotations.
- `replayMove(position, pointOrNull, color)` executes recorded Go moves without
  ordinary turn/ko/suicide rejection, including occupied-point replacement. Use
  `play` for legal user moves; record playback follows SGF semantics.
- `Color`, `Point`, `RulePolicy`, `Position`, `PositionOptions`, `SetupStone`,
  `MoveResult`, `MoveFailure` and `RepetitionHistory` types, with declarations included in the build.

Rules expose `suicide: 'forbid' | 'allow'` and
`ko: 'simple' | 'none' | 'positional-superko' | 'situational-superko'`.
`passStones:boolean` additionally opts into a separate pass-prisoner ledger; default
false. A pass credits one prisoner to the opponent when enabled. Position snapshots
expose frozen `passPrisoners` and a `consecutivePasses` count of alternating-color
passes. Play/setup resets the streak; setup preserves prisoner counts. Recorded
out-of-turn passes restart the alternating streak without losing their credited
prisoners. No automatic game ending is implied.
The defaults forbid suicide and enforce simple ko, with no pass prisoners. Snapshots
freeze their board, captures, pass ledger, rule policy and history.
Placement checks enemy groups only until their first liberty: that proves the
whole connected group survives, so no complete liberty list is built. Groups with
no liberty are fully enumerated and removed in the same capture order. The same
survival proof applies to the own-group fallback; self-capture still enumerates
every stone when no liberty exists. If the resulting
board has an empty neighbor of the new stone, the own group is known to have a
liberty and its traversal is skipped. Otherwise traversal determines survival or
fully enumerates the self-captured group. Enemy removal precedes suicide checks;
error precedence is unchanged.
SDK-owned frozen board arrays may be shared across immutable snapshots, including
passes and a move's previous board. Fresh internal working arrays are frozen in
place only after their last mutation. Foreign arrays are still defensively copied
without freezing caller state, even when already frozen: an external frozen array
can contain accessors whose values change. Ownership is tracked weakly inside the
core, without a public trust flag or a strong cache of previous boards. For owned
boards under simple/no ko, pass sealing no longer scans the board. Superko reuses
board-content keys in a private WeakMap only for those owned immutable arrays;
foreign mutable/frozen accessor arrays are always read again. Board changes use
new keys. Turn-specific history hashing/membership, counters and rule validation
still run normally, and ordinary moves retain their working copy. Keys add O(A)
space per live cached board of A points without keeping the board itself alive.
Move color defaults to the current turn; a mismatched color is rejected.

### Named Rule Presets

`@0disoft/banora/rules` and root exports provide `RULE_PROFILES`, `getRuleProfile(id)`,
`RuleProfileId`, `RuleProfile` and `ScoringPolicy`. Unknown IDs throw `TypeError`;
presets and their nested policies are frozen. Explicitly supply a preset's `play`
to `createPosition` or `RecordController.rules`; existing SGF RU metadata is preserved
without automatic policy selection. Their scoring policy is used by `scorePosition`.

| ID                   | Legal play                                          | Scoring policy                                        |
| -------------------- | --------------------------------------------------- | ----------------------------------------------------- |
| `japanese-territory` | Simple ko, no suicide/pass stones                   | Territory/prisoners; manual seki exclusion            |
| `aga-territory`      | Situational superko, no suicide, pass stones        | Territory/prisoners; White last pass                  |
| `aga-area`           | Same AGA play policy                                | Area; White handicap count minus one; White last pass |
| `tromp-taylor`       | Positional superko, suicide allowed, no pass stones | Area, no handicap score adjustment                    |

Coverage is `agreed-position`. Automatic life/death, seki detection, Japanese
post-stop hypothetical/special-ko rulings, no-result adjudication, forced final
passes, automatic handicap placement and player agreement are not supplied by a
preset. Komi is host-selected. See
[ADR 0007](../adr/0007-manual-scoring-and-named-profile-coverage.md) for source
basis and exact boundaries. Full tournament conformity is not claimed.

### Manual Agreed-Position Scoring

`@0disoft/banora/scoring` and root exports provide `scorePosition(position, options)`
and `ScoreOptions`, `ScoreResult`, `ScoreSummary`, `ScoreBreakdown`, `ScoreFailure`
and `ScoreWarning`. These import without DOM types/globals or framework dependencies.
Supply `profile` and optional `komi`, `handicap`, `deadStones`, `sekiStones` and
per-color `adjustments`. Komi/adjustments default zero; handicap defaults zero.
Komi and adjustments are finite numbers with absolute value at most 1,000,000,000;
handicap is an integer from zero to board area. Prisoner/pass counters are nonnegative
integers bounded by the same component limit. No text/number coercion occurs.

Each occupied selection point represents its entire connected same-color group.
Duplicate seeds are deduplicated; lists are bounded by board area. Empty/off-board
seeds and overlapping dead/seki groups fail. Empty selections restore all groups
as live. Dead stones are removed only from a derived board and credited to the
opponent's dead-prisoner component. Single-color-bordered empty regions are territory;
mixed/no-color borders remain neutral. Japanese territory excludes regions adjacent
to manually selected seki groups. Other supplied presets count otherwise surrounded
seki points. The calculator does not decide whether the user's status choices are right.

Success returns `{ok:true,value:ScoreSummary}`. Its deeply immutable value contains
original/derived boards, logical row-major ownership (including surviving stone
colors), expanded dead/seki points, neutral count, per-color component breakdowns,
Black-minus-White `difference`, `winner` and absolute `margin`. Territory adds owned
empty points and eligible capture/dead/pass prisoners; area adds owned empty points
and surviving stones. Komi is credited to White; AGA area credits White with
`max(0, handicap-1)`. Explicit color adjustments are separate components.

AGA requires a position produced/replayed with `passStones:true`; otherwise return
`profile-mismatch` rather than inventing a pass ledger. Other failures identify
invalid profile/position/options/selections. Scoring compares the selected counting
method; it does not certify historical legal play under that profile. To reopen an
AGA record, explicitly configure its `play` policy before deriving pass prisoners.

`passSequenceComplete` checks two alternating passes and, for AGA, White's final
pass. Missing protocol yields `passes-incomplete` or `white-last-pass-required`
warnings while preserving a provisional numerical report. It never synthesizes
moves, ends a game, confirms player agreement or resolves unfinished dame/status.
Calculations and corrections leave the input position, record cursor, edit history,
dirty/export baseline and SGF unchanged. Selections/results are transient host state;
revalidate them when their source position changes.

Studio's **Score position** panel composes this calculator and a separate public
`mountBoard` view. Click/tap a stone or use the board cursor and Enter to toggle its
complete group as dead/seki; changing categories removes conflicting marks. The
component table exposes territory, living stones, capture/dead/pass prisoners, komi,
handicap bonus, adjustments and totals, with the selected total formula explaining
which components count and which are reference-only. Inputs start from the selected game's
`KM`/`HA`, default zero, and remain editable. Invalid inputs clear the stale report;
correcting them preserves the current group selections.

The selected counting preset replays only the selected game's root-to-cursor
ancestor path with its pass-accounting policy. Other games, sibling branches and
future continuations are omitted from the temporary snapshot. The shared example
prefix builder preserves all ancestor properties/raw escapes, checks selection
identity and rebases the temporary locator to game zero with single-child edges.
The source controller still validates the imported collection; the temporary
controller still validates the selected SGF prefix and replays setup/move/pass
history under the counting preset. The live Position is not reused, because its
pass ledger can differ. The existing omission of the unused superko index and
temporary-controller disposal on success/failure remain unchanged.
This does not change the source controller's legal-move policy or certify its
move history. Scoring marks and input overrides reset on source record edits,
node/game navigation and import; changing only the counting preset preserves marks.
Export acknowledgment preserves marks when the source record/node remains identical.
Closing disposes the auxiliary view/controller and reopening starts a fresh selection.
No status marks, score adjustments or result properties are written into the source
SGF. The reference UI currently ships in Studio; React/Vue/Svelte consumers can use
the same headless calculator, but do not yet include this panel.

### Assignment growth

The course entry point exports `compareAssignmentGrowth(report, before, after)`.
Pass a collected `CourseAssignmentReport` and two distinct zero-based assignment
indices. The result contains one `AssignmentGrowthRow` per target puzzle in
target order. `previousPuzzle` is the matching source index or null. Match
course ID, chapter ID, puzzle ID and grading fingerprint, independent of title.
A changed fingerprint excludes the full roster. A missing puzzle or different
lineage is unidentified. Use merged graded attempts for each exact label.
The four label lists are improved (no solve to solve), maintained (solved both),
relapsed (solve to no solve) and stalled (neither solved). Improvement rate
is improved labels divided by paired labels, or null for an empty denominator.
Without two accepted submissions, invalid, oversized or historical files make
the absence ambiguous. Otherwise missing submissions are counted separately.
Two accepted submissions with no graded attempt on either side count as
unattempted, including hints alone. Counts are mutually exclusive.

The course entry point exports `courseGrowth(classReport, learner, summaries?)`
for one teacher label in assignment order. Optional strings from
`learningSummary(publication, events)` carry aggregate counts only
(`banora.learning-summary/v1`). Duplicate or unmatched summaries throw.
The `banora.course-growth/v1` rows use zero-based assignment and puzzle
indices, cumulative counts and nullable observed counts.
`recommendSupplements(classReport, assignment, mode)` returns candidate
learner sets, puzzle indices and reasons in `individual` or `group` mode.
It does not publish or change progress.

### Personal learning transfers

The course player subpath exposes `CourseReviewSession.exportBackup`,
`restoreBackup`, `history`, `retryStorage`, `CourseLearningHistory`,
`LearningEvent`, `learningBackupBytes`, `CourseProgressStore.recover`
and `lastSavedAt`. See [transfer and retention semantics](course.md#personal-backups-and-learning-history).

### Curated Puzzle Sessions

Use `createPracticePuzzle(source, approved, incorrect?)` from
`@0disoft/banora/puzzle` or the root to build a checked v1 definition.
Supply the ordinary definition fields except the tree and schema version.
Approve 1–32 distinct first moves, each with a legal line of 1–31 moves.
Use null for a pass. Each opponent reply is scripted and each approved
line ends in success. A separate optional incorrect first move must
not overlap the approved choices. No unlisted move receives a grade.

Use `createPracticePuzzles({ sgf, rules? }, entries)` for 1–128 exercises on
the same source. Each `PracticePuzzleInput` has id, title, prompt, approved,
and optional initial locator, player and incorrect move. The SDK resolves
each starting position itself. A bad entry throws and discards the batch.
The returned v1 definitions keep input order and use the same grading as
single calls. Use a separate call for each SGF or rule policy.

```ts
import { createPracticePuzzles } from '@0disoft/banora/puzzle';

const problems = createPracticePuzzles(
  { sgf: '(;SZ[9];B[aa])' },
  [
    { id: 'start', title: 'Opening', prompt: 'Play', approved: [[{ x: 0, y: 0 }]] },
    { id: 'reply', title: 'Reply', prompt: 'Play', initial: { gameIndex: 0, path: [0] },
      approved: [[{ x: 1, y: 1 }]], incorrect: null },
  ],
);
```

`recordPracticeAttempt(previous, outcome, at?)` returns a new
`PracticeProgress` with streak, stage, due time and attempt timestamps.
Start with undefined, use correct or incorrect terminal outcomes and
nondecreasing Unix milliseconds. Storage belongs to the caller. This
function shares adaptive scheduling with courses without writing any
course data.

`@0disoft/banora/puzzle` and root exports provide headless `PuzzleSession` and the
`PuzzleDefinition`, `PuzzleNode`, `PuzzleHint`, `PuzzleState`, `PuzzleLineMove`,
`PuzzleAnswer`, `PuzzleOutcome`, `PuzzleEvent`, `PuzzleResult` and `PuzzleFailure`
types. This is an authored answer-tree player, without AI or DOM dependencies.

```ts
import {PuzzleSession} from '@0disoft/banora/puzzle';
const puzzle = new PuzzleSession({
  schemaVersion:'banora.puzzle/v1', id:'first-capture', title:'Find the last liberty',
  prompt:'Black to play and capture the white stone.',
  sgf:'(;SZ[5]AB[ab][ba][cb]AW[bb])',
  tree:{id:'start', hints:[{text:'Count White\'s liberties.'}], children:[
    {id:'capture', move:{x:1,y:2}, result:'correct', feedback:'Captured.'},
    {id:'miss', move:{x:3,y:3}, result:'incorrect', feedback:'Try the last liberty.'}
  ]}
});
const unsubscribe = puzzle.subscribe(state => console.log(state.status));
const stopEvents = puzzle.onEvent(event => console.log(event.type));
puzzle.play({x:1,y:2});
unsubscribe(); stopEvents(); puzzle.dispose();
```

The definition requires the exact schema version, ID/title/prompt, SGF and tree.
An optional `initial:{gameIndex,path}` identifies a serialized node in any game
or branch; default is the first game root. `rules` configures core legality before
record replay; SGF `RU` does not select rules. `player` defaults to the initial
position's turn and must match it when supplied. The private initial record is
disposed after extracting its immutable position; a session never edits a host SGF.

Root omits `move`; every descendant has a logical point or null for pass. A node
has either children or explicit terminal `result:'correct'|'incorrect'`. Optional
`feedback` and `hints:[{text,point?}]` are author data. At opponent nonterminal nodes,
`response` must identify the selected child. Alternative responses are validated
but not automatically chosen. There must be a reachable correct result through
the selected response policy. SGF quality annotations/comments are not inferred
as puzzle grades. Terminal status expresses the author's result, not automatic
verification of the Go objective. Client-bundled answers remain inspectable.

Studio's **Create puzzle** dialog authors this existing definition from the
selected position and its continuations, with explicit outcomes/replies, hints,
trial play and JSON download. It introduces no new SDK format or headless API.
See [Studio puzzle authoring](studio-puzzles.md) for the workflow, bounds and
source/draft ownership contract.

Construction validates and defensively copies all definitions. Invalid SGF,
locators/rules, malformed shapes/text/points, duplicate IDs/sibling moves,
cycles/reused node objects, illegal branches and absent response/solution paths
throw before exposing a session. Limits: 1,000 tree nodes, depth 128 (root depth 0),
64 ASCII identifier characters, title 256 characters, prompt/feedback/hint text
4,096 characters, 16 hints per node and 262,144 aggregate authored characters.
The existing SGF parser bounds also apply; see [ADR 0008](../adr/0008-curated-puzzle-authoring-and-session.md).

`getState()` returns the current deeply immutable snapshot: ID/title/prompt/player,
current `nodeId`/`position`, `status:'active'|'correct'|'incorrect'`, attempts,
feedback, authored ID path, played line, revealed hints, `remainingHints` count and
last answer. Each line
move exposes node ID, point/pass, color and solver/response role. Only played moves
appear; unexplored choices are not injected into a renderer's variation tree.

`play(point)` and `pass()` validate the submitted move using core rules. A listed
move advances the authored path and applies its explicit opponent response
synchronously; one answer event exposes the final snapshot and response list.
Outcome is `continue`, `correct` or `incorrect`. A legal unlisted move has outcome
`unlisted`, increments attempts and updates feedback, retaining exact position,
turn/path/line and revealed hints for retry. This does not declare the move wrong
under the Go objective. Illegal/malformed moves return `{ok:false,reason}` without
changing state/counters or notifying. Attempts are bounded to 1,000,000,000.

`requestHint()` reveals the next current-node hint without moving or counting an
answer. Accepted path progress clears previous-node hints; unlisted answers keep
them. Exhaustion returns `no-hint`. Finished sessions reject play/hints with
`finished`; `restart()` resets the original position/path, attempts, line, hints,
feedback and last answer, emitting only a restart event. Successful commands return
`{ok:true,state}`. Failures include core move reasons, `invalid-move`, `finished`,
`no-hint`, `busy`, `disposed` and `limit`.

`subscribe(listener)` immediately supplies current state and returns unsubscribe.
`onEvent(listener)` subscribes to later discriminated `answer`, `hint` and `restart`
events, each containing the committed state. Commands during notification return
`busy`. Later notification errors are isolated and log only a fixed callback label,
never the host's thrown value/message/stack. The immediate subscription callback
still throws to its caller and removes the failed registration. Unsubscribe/dispose during a
notification suppress later callbacks to detached listeners. `dispose()` is
idempotent, releases owned state/listeners and emits no answer; later commands
return `disposed`, while getState/subscription throws. No timers, workers, remote
providers or progress storage are started.

### Complete Puzzle View

`@0disoft/banora/puzzle-view` and root exports provide browser `mountPuzzle`, `PuzzleView`,
`PuzzleViewOptions`, `PuzzleBoardOptions`, `PuzzleLocaleOptions`, `PuzzleMessages`
and DOM-free `createPuzzleMessages`. Import is SSR-safe; mounting requires a
DOM. Supply exactly one `session` (borrowed) or `definition` (creates an owned session).
The view includes title/prompt, board, authored feedback, revealed hints, status/attempt
summary, Pass, Reveal next hint and Restart controls. Author text is rendered as text,
never HTML. Point activation uses public session actions; keyboard/touch share the
same legality/answer path. The view displays only the current position and played
line's last move, with an optional revealed hint triangle. It does not expose an
unplayed answer tree in the board's private display record.

```ts
import {mountPuzzle} from '@0disoft/banora/puzzle-view';
const view = mountPuzzle(container, {
  session:puzzle, board:{theme:'flat', touch:{mode:'release'}},
  onEvent:event => console.log(event.type, event.state.status)
});
view.dispose(); // A borrowed puzzle session remains live for remounting.
```

`locale` and literal `messages: Partial<PuzzleMessages>` localize widget controls,
progress, default/system feedback and board labels in twelve languages; see
[localization](localization.md#puzzle-widget-messages). Authored title, prompt,
feedback and hints are preserved. Locale-only updates retain the exact session
state and emit no puzzle events. Headless state/result strings remain unchanged.

`board` accepts theme, coordinates, crop, transform, touch and ready stone textures.
No host-supplied board controller, drawing mode, node pin, callback or animation can
replace the session's answer path. `update({board,onEvent,locale,messages})` merges supported options,
updates callbacks and preserves puzzle progress; remount to replace the session or
definition. Invalid presentation updates retain prior settings. Buttons reflect
finished status and remaining hints. Hint/response redraws retain the outer SVG and
keyboard focus. SVG/PNG exports are final static diagrams through the normal board
export contract; they do not persist puzzle progress or answer definitions.

`dispose()` is idempotent: remove DOM/listeners/subscriptions, dispose the owned
display controller/board, and dispose the puzzle session only when the view created
it. A borrowed session survives view removal. Failed mounts leave no auxiliary DOM
or disposed borrowed session. Later update/SVG export throws; PNG export rejects.
`examples/puzzle` provides original local capture/continuation and pass exercises,
theme updates, diagrams and borrowed-session unmount/remount. Native React/Vue/Svelte
puzzle components are not yet exported; the same session/view can be used from their
host lifecycle without a framework-specific puzzle engine.

### Provider-Neutral Analysis Sessions

The selective headless `@0disoft/banora/analysis` entrypoint provides explicit external
requests, exact context matching, validated Black-perspective metrics and advisory
cancellation that rejects stale work. See the [analysis API contract](analysis.md)
for settings, provider DTOs, limits, errors and lifecycle.
`AnalysisBatchSession` uses the same provider to analyze an ordered selection
and keeps each result with its original position. See
[selected-position analysis](analysis.md#selected-position-analysis).
`AnalysisReview` follows the selected branch, retains completed positions on
cancellation, and validates portable results before reopening or resuming them.
Use `ReviewSelection` with `plan()` and `ReviewRunSelection` for the fourth
argument of `run()`. The latter also accepts cache and reuseBeforeBudget.

Since 2.8, `review.estimate(provider, identity, selection)` returns requests,
reused, deferred and visits (the upper bound for new live visits). The
three counts partition eligible queued/error rows. Without verified
identity it assumes zero reuse. It checks source and provider compatibility
and normalizes hits without modifying rows, LRU order or request IDs.
The estimate describes a fixed cache snapshot in time. Cancellation,
evictions, concurrent updates and provider failures can affect actual work.
Execution always makes its own decisions. With reuseBeforeBudget enabled,
a zero budget permits cache hits only. The default charges selected
positions before matching cached results.

`mistakes()` ranks eligible pre-move positions for a separate review.
`AnalysisReviewCache` enables bounded, opt-in sharing between reviews.
See [game review](analysis.md#game-review) for provenance and file limits.

The headless [study project API](study-project.md) packages a checkpoint,
ordered positions, authored puzzles and a compatible review. Import it from
`@0disoft/banora/study-project` or the package root. Its materials exporter
feeds the existing Viewer and Puzzle View interfaces.
The selective [course entrypoint](course.md) validates multi-project bundles
and builds selected learner data. `@0disoft/banora/course-lesson` generates
standalone HTML using the existing board and puzzle views.
Both export and preview accept an optional third `CourseMessages` argument.
The player accepts the same overrides through `options.messages`.
See [lesson language](course.md#lesson-language) for defaults and bounds.
The selective headless `@0disoft/banora/katago` entrypoint supplies host-owned JSON-line
integration; see [KataGo integration](katago.md) for transport and supported contexts.
`@0disoft/banora/analysis-view` supplies an isolated interactive display; see the
[analysis view](analysis-view.md) for candidate metrics, PVs, ownership and lifetime.

### Repetition Policies

Positional superko rejects a placement restoring any previously observed stone
layout in the current setup epoch. Situational superko additionally matches the
next player. Captures, move numbers, annotations and komi do not distinguish a
repetition. The initial position is included; a rejected repetition returns
`{ok:false, reason:'superko'}` without changing the position/history.

Pass is exempt from repetition rejection and retains superko history, remembering
its resulting board/next-player situation. Simple ko alone is released by a pass.
Repetition policies alone imply no automatic end or pass-prisoner accounting;
explicit `passStones` controls the separate ledger. Successful
`setup`, including an unchanged layout or explicit turn edit, starts a new epoch
while preserving move/capture counters. Failed setup preserves the entire position.

`Position.repetitionHistory` is null for simple/no ko; superko positions contain a
deeply immutable `RepetitionHistory` with `size` distinct board/turn situations and
an SDK-owned persistent `root` index. Treat its representation as an implementation
detail, not a move log or edit history. The index checks exact keys after hashing;
hash collisions cannot cause a false rejection. Accepted legal placements reuse
each candidate turn's hash for insertion within that call, without a new cache.
Positional lookup still checks black then white
and short-circuits on a match; exact equality still resolves collisions.
Use core-produced positions rather than recreating history from visible stones.
Replaying a recorded move bypasses
normal rejection but remembers the resulting situation under the original policy.
The setup/playback choices and profile boundaries are recorded in
[ADR 0006](../adr/0006-explicit-repetition-and-rule-profile-boundaries.md).

## Implemented Records and Controller

`@0disoft/banora/sgf` exports `parseSgf(text, limits?)`, `decodeSgf(bytes, limits?)`,
`serializeSgf(record)`, `createSgfNode`, point helpers, immutable record types and
`DEFAULT_SGF_LIMITS`. Use `isSgfPass(value, width?, height?)` for a recorded move:
it recognizes the empty value and the legacy `tt` spelling when both axes are at
most 19. An absent move property is not a pass. `RecordLocator` is `{ gameIndex, path }`, where path is a
readonly array of zero-based child indices from that game's root; `recordNodeAt`
returns the matching node or null. This differs from snapshot `path`, which holds
record-local string IDs. Parsing returns a structured success/diagnostic result.
Limits include optional `maxExpandedPoints`, defaulting to 1,000,000: the sum of
point-list areas plus label (`LB`) and connection (`LN`/`AR`) entries across every
node and game. Each label/connection costs one; compressed rectangles count
their full area and permitted empty lists count zero. Exceeding it returns `limit`.
Each node additionally permits at most 4,096 classic rendered annotations in total:
expanded `CR`/`SQ`/`TR`/`MA`/`SL` points, labels and connections. Setup, visibility,
territory and ink retain their separate existing checks. `LB` coordinates must
be unique within that node. Oversized input rejects before controller adoption;
annotations are never truncated or silently deduplicated. Existing diagnostic
codes, parser signatures and failure atomicity are unchanged.
See [compatibility](compatibility.md#record-compatibility) for the supported subset.

SGF size projection and core position creation share the same internal 2-through-52
integer check. Inspecting dimensions does not allocate an empty Position or board;
selected-path replay still creates its real position. Square/rectangular defaults,
size diagnostics and all parser/expanded-point budgets remain unchanged.

Byte decoding reuses its already validated probe only when its captured immutable
text is identical to the declared decoding: supported ASCII input, or direct
Latin-1 without a conflicting BOM. Both decoded input size and the original strict
normalized UTF-8 export size must fit the configured byte budget. The parser
passes the already measured normalized size through a private call-local collector;
no public signature, global record cache or relaxed limit is introduced.
UTF-8 BOM input first tries strict UTF-8 decoding and complete parsing with the
original limits. A successful result can return immediately only when every real
root has the same normalized UTF-8 declaration, defaulting to UTF-8 where absent.
Otherwise the original probe/recovery path runs, reusing that call's canonical
UTF-8 result when needed. Raw-byte and normalized-export limits still apply.
Other multibyte input, unsupported/mixed declarations, BOM conflicts and failed
proofs retain the existing decoding policy and diagnostic precedence.

When parsing actually changes a raw value during decoding, a private weak map
records that frozen node's original properties/raw-value relationship. Serialization
may reuse this proof only for the same immutable properties and the exact raw
string at that property/index. Edited properties and changed/external raw values
retain the normal decoded-value comparison; foreign frozen/accessor objects are
never trusted by freezing alone. Canonical root headers and all semantic, byte,
value, expansion and annotation limits remain unchanged. Plain-only nodes create
no per-node proof entry. The weak metadata owns neither nodes nor record trees.
The parser also weakly classifies each fully frozen record whose raw values were
unchanged by decoding. Serialization of that exact record skips all node proof
lookups while still performing the ordinary decoded-value comparisons. Unknown,
edited and mixed records retain the existing proof/fallback path. The temporary
changed-node Set is allocated only after the first changed value; no public flag,
extra wire field or skipped validation is introduced.

`@0disoft/banora/controller` exports `RecordController` and related state/command types.
Create it with `{ sgf?, size?, rules?, limits? }`; invalid initial input throws.
`prepareImport(input, {locator?})` validates under that controller's fixed limits
and returns `{ok:true, preview}` or the usual structured failure. Its frozen
`RecordImportPreview` exposes the immutable parsed `record` and selected `node`.
Preparation leaves the active record, history and export baseline unchanged.
After host approval, `applyImport(preview, {discardChanges?})` applies without
reparsing. Dirty replacement still requires explicit discard; foreign, fabricated,
already-used or prior-generation previews return `stale-preview`. SGF/checkpoint
replacement invalidates prepared imports. The controller retains previews weakly;
dropping an unused preview releases it without cancellation. `loadSgf` uses the
same prepare/apply path. `ImportPreparation` and `RecordImportPreview` are exported
from root/controller. These objects contain authored data, unsuitable for logs.

`prepareImportAsync(bytes, {locator?, signal?})` returns the same controller-owned
preview or structured validation failure. It uses the same decoder and limits in
a browser module worker and leaves the caller's `Uint8Array` intact. The browser
bundler or host must serve the matching worker asset and permit same-origin workers.
Server-side, worker-less and classic-script consumers use synchronous preparation
behind the promise. Cancellation or disposal rejects with the signal's reason.
A record replacement during preparation invalidates the result with `stale-preview`.
Worker loading or runtime failures reject. Apply the preview through `applyImport`
after the host's normal replacement approval.

`createCheckpoint()` returns portable working/baseline SGF, selection and rules
without marking an export complete. `loadCheckpoint(unknown, {discardChanges?})`
validates before replacing; success starts a new generation/session with the exact
dirty baseline and restored policy. See the [recovery contract](recovery.md) for
limits, diagnostics, storage ownership and session-local Undo.

`prepareCheckpointAsync(input, {signal?})` uses the browser worker where
available and returns a controller-owned `RecordCheckpointPreview` before
replacement. `applyCheckpoint(preview, {discardChanges?})` applies it with
the ordinary dirty-board guard. Cancellation rejects with the abort reason.
Only the issuing controller can apply the preview, and a successful record
replacement invalidates earlier previews. Without a worker, preparation
uses the synchronous checkpoint validator behind the promise.
`locateNode(id)` returns a current record locator or null without navigating
or replaying positions.

### Position search

Use the root SDK or `@0disoft/banora/record-search` with a validated immutable record.

```ts
const index = await createAsyncPositionIndex(controller.getState().record, { signal });
const session = await index.searchAsync(
  { rows: ['XO', '.?'], region: true, rotate: true, reflect: true },
  { signal },
);
const first = session.page({ limit: 10 }).hits[0];
if (first) await controller.goToAsync(first.nodeId, { signal });
```

Use `createPositionIndex(record)` and `index.search(pattern)` for synchronous work.
Build once per record revision. The index exposes its node count as `size`.
It replays the root and every variation, packing each board at two bits per
intersection. It compares all constrained points directly. Only visible stones
matter. Turn, history and annotations are ignored when matching. Each matching
node appears once in game and depth-first child order, including passes and
comments with unchanged boards. Node IDs apply only to the original record.

A `PositionPattern` contains 1–52 equal-width rows of 1–52 characters from
top left. X is black, O white, dot empty and ? unconstrained. Specify at least
one constraint. The default requires the complete board dimensions. Set
`region` for a translated subrectangle, `rotate` for quarter turns and
`reflect` for a left-right mirror before rotation. Rectangular shapes may
swap dimensions. Optional `gameIndex` is zero based.

The async builder accepts an optional signal and an onProgress callback for
indexed node counts. Async queries share the text search cancellation,
preview and progress options. Both return ordinary search sessions with the
same page bounds and portable locators. Position hits have empty properties
and excerpts. The index allows up to 50,000 nodes. Invalid patterns throw
TypeError. Drop the index to release its packed data.

Position sessions also expose frozen `continuations` rows. Each row gives the
next player's `color` (B/W), `move` (SGF point relative to the original pattern,
`pass` or `outside`), `samples`, `wins`, `decided` and zero-based `offset` of
the first matching parent in the session. Count only direct main-line moves.
Choose the first match in unmirrored then mirrored order, clockwise rotations
starting at zero and row-major placement. Undo those transforms on the move.
Use wins / decided only when decided is positive. Recognized root RE wins
include numeric margins, resignation, time, forfeit and bare B+ or W+.
Other results contribute samples only. These are observations, not AI scores.

Use `selectContinuation(session, { color: 'B', move: 'ca' })` on a position
session to page through all matching parent nodes for that normalized move.
The returned session preserves original ordering and page limits, starts at
offset zero and has no nested statistics. A missing group has zero hits.
Pass `pass` or `outside` for those groups. Text sessions and malformed selections
throw TypeError. The original position session keeps references to matching
descriptors, so selecting another group needs no board replay.

Cache SDK indexes with `encodePositionIndex(index)` and restore with
`decodePositionIndex(bytes)`. Key by `POSITION_INDEX_VERSION` and exact source
digest, verify storage integrity before decoding and rebuild on failure.
The byte format is disposable and version-specific. It cannot restore an SGF.
Use portable locators when opening a new controller.

### Whole-Record Search and Comment Batches

`searchRecord(record, options)` is exported by root and the headless
`@0disoft/banora/record-search` entrypoint. Pass a validated immutable SGF record and
`{query, properties?, caseSensitive?, gameIndex?, offset?, limit?}`. Default fields
are `C`, `N`, `GN`, `PB`, `PW` and `LB`; an empty query lists their nonblank values.
Matching is literal, case-insensitive by default, without board replay or mutation.
Order is games then depth-first child order. The frozen result contains `hits`,
`total`, `offset`, `limit`, `hasMore`; each hit provides `nodeId`, portable `target`,
`moveNumber`, matching `properties` and an excerpt of at most 160 UTF-16 units
without a dangling high surrogate. Counts include all matches, not only the page.

Queries allow at most 512 text units, 1–32 unique uppercase property identifiers,
page sizes 1–100 (default 50) and offsets 0–50,000. Invalid options throw TypeError.
Visits over 50,000 nodes, scans over 8 Mi text units or output over 100,000 total
locator steps throw RangeError without partial results; lower page size for deep
records. Searching never navigates, serializes SGF or changes export state.

`createRecordSearchSession(record, criteria)` uses the same query and traversal
rules for repeated paging without another scan. `criteria` takes `query`,
`properties`, `caseSensitive` and `gameIndex`. The frozen session exposes the
exact `total` and `page({offset?, limit?})`, which returns the usual frozen result
and enforces the same per-page locator bound. The session keeps up to 50,000
match descriptors with shared paths, materializing locators only for a requested
page. Request a new session when the immutable record or search criteria change.

`await createAsyncRecordSearchSession(record, criteria, {signal, onProgress, previewLimit})`
accepts the same criteria and returns the same session interface. The third argument
is optional. Pass an AbortSignal to stop a scan. A cancelled operation rejects with
the signal reason. The scan yields in batches even without hits. Intermediate
`onProgress({visited, matched, preview})` counts are provisional. When requested,
a full first page of 1–100 hits can be delivered once before completion. Short scans
may finish without a callback. Discard previews on failure, cancellation or record
replacement. Only the resolved session provides exact totals. The asynchronous
excerpt shows context around the first literal match, truncated to 160 UTF-16 units.
The synchronous API retains its original prefix excerpt.

`previewComments(changes)` accepts at most 256 distinct `{nodeId, text,
expectedText?}` changes and returns `{ok: true, preview}` or a command failure.
New text has the same newline/tab normalization as `setComment`; expected text
must equal the current stored comment exactly. Each text is bounded to 65,536 units,
aggregate new/expected inputs to 1,048,576 units, and the resulting SGF to the
controller's configured limits. Missing/duplicate targets, unknown fields, sparse
arrays, stale expected text and over-limit candidates are rejected atomically.

The frozen `CommentBatchPreview` exposes immutable `source`/candidate `record` and
changed `edits` (`nodeId`, `before`, `after`). Previewing leaves snapshots, selection,
notifications, Undo/Redo, comment groups and export tickets unchanged. Call
`applyComments(preview)` only on its issuing controller while its exact source
record is current. Foreign/fabricated previews return `invalid-edit`; changed
source returns `stale-preview`. Navigation does not stale a content preview.
Undo back to the exact source permits applying that preview again.

Application preserves the current cursor, rules/generation and export baseline,
and produces one notification/Undo entry. No-op application leaves groups/Redo
intact. `setComments(changes)` validates and applies directly using the same rules.
Types `CommentChange`, `CommentBatchEdit`, `CommentBatchPreview` are exported from
root/controller. Preview content is authored data, unsuitable for diagnostic logs.
[ADR 0019](../adr/0019-record-search-and-atomic-comment-batches.md) owns this contract.
`rules` accepts the same explicit superko policies as the core. History follows
only the selected game's ancestor path; inspecting another node, visiting a sibling,
cache eviction or editing comments does not add positions to that path's membership.
New legal play validates repetition before reusing a matching recorded continuation.
Navigation may still show repeated recorded moves. Successful import establishes a
fresh epoch under the controller's original host policy; failed/guarded import retains
the current state. SGF `RU` does not automatically override the host's rules.

Committed AB/AW/AE/PL setup nodes start new epochs and survive SGF export/reopen.
`setSetup([])` without a turn and other semantically unchanged controller edits are
no-ops, so they do not create an epoch. After a move, an explicit
`setSetup([], state.position.toPlay)` creates a setup/PL child and resets repetition.
This differs from the lower-level `setup`, which always returns a new epoch.

| Operation                                                                      | Behavior                                                                                                                                                  |
| ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `getState()` / `subscribe(listener)`                                           | Immutable current state; subscription immediately delivers a snapshot and returns cleanup                                                                 |
| `inspectNode(id)`                                                              | Read an immutable snapshot at another node without navigation, history changes or notifications; missing IDs return null                                  |
| `goTo(id)` / `previous()` / `next(variation?)`                                 | Select an existing node/path without creating an edit                                                                                                     |
| `play(pointOrNull)`                                                            | Validate a new move/pass; reuse an existing matching continuation or append an undoable branch                                                            |
| `setMoveAssessment('good' \| 'bad' \| null, nodeId?)`                          | Undoably set mutually exclusive SGF `TE[1]` / `BM[1]`, or clear move annotations; an optional target preserves selection                                  |
| `setComment(text)` / `setMarker(point, kindOrNull, label?)`                    | Undoable comments and triangle/square/circle/cross/label edits                                                                                            |
| `previewComments(changes)` / `applyComments(preview)` / `setComments(changes)` | Validate multi-node comment changes without mutation, then apply atomically as one Undo unit; stale or foreign previews are refused                       |
| `setConnection(from, to, 'line' \| 'arrow', present?)`                         | Add/remove a node-local SGF line or directed arrow; endpoints must differ                                                                                 |
| `addStroke(points, style?)` / `removeStroke(id)` / `clearStrokes()`            | Undoable node-local freehand annotations; removing an absent ID or clearing empty ink is a no-op                                                          |
| `setSetup(stones, toPlay?)`                                                    | Patch free black/white/empty setup points and optional turn; after a move append a setup child rather than mixing move/setup properties                   |
| `removeBranch(nodeId?)`                                                        | Remove a non-root node and descendants; a deleted selection moves to its surviving parent                                                                 |
| `reorderBranch(nodeId, index)`                                                 | Move a non-root node to a zero-based sibling slot without moving the current cursor                                                                       |
| `beginEditGroup()` / `endEditGroup()`                                          | Group comments into one undo unit; begin returns an idempotent cleanup scoped to that group; navigation/global end closes it                              |
| `undo()` / `redo()`                                                            | Restore record edits and the cursor captured for that history entry                                                                                       |
| `loadSgf(textOrBytes, { discardChanges?, locator? })`                          | Validate record and target first; reject dirty replacement unless explicitly permitted; select the target atomically and reset editing history on success |
| `prepareExport()`                                                              | Return an immutable `{ id, text }` ticket without changing dirty state                                                                                    |
| `acknowledgeExport(id)` / `cancelExport(id)`                                   | Acknowledge host export success or cancel; only acknowledgment advances the exact exported semantic baseline                                              |
| `dispose()`                                                                    | Release controller subscriptions/cache/tickets; subsequent state/mutation use is rejected                                                                 |

### Game Information Editing

`RecordController.getGameInfo()` returns a frozen `GameInfo` snapshot from the
current game root. Optional `blackPlayer`, `whitePlayer`, `gameName`, `date`, `komi`
and `result` contain authored SGF strings, including numeric spelling and legacy
text. Missing fields stay absent; no default komi is inserted.

`setGameInfo(patch: GameInfoPatch): CommandResult` applies supplied fields as one
atomic Undo entry to that root, preserving the selected node, children, unknown/raw
properties and other games. Omitted/undefined fields are untouched; null or an
empty string removes the corresponding property. Simple-text line endings and
whitespace normalize according to the existing SGF text rules. No-ops retain the
current state/history and active comment group. Successful edits form a separate
history unit; rejection preserves the current group.

New dates accept FF4 four-digit Gregorian years, partial year/month dates and
comma-separated month/day shortcuts, with actual month/leap-day validation.
Results accept FF4 draw, unknown, void, winner, resignation/time/forfeit and
nonnegative finite score forms. These follow the [SGF property definitions](https://www.red-bean.com/sgf/properties.html#DT).
Komi accepts finite numbers or SGF real strings within -1,000,000,000 through
1,000,000,000; numeric inputs expand exponent notation into decimal SGF text.
Unchanged legacy information is never repaired implicitly. Supply only the fields
the user edited when presenting an imported record.

Malformed patches/fields return `invalid-edit`, bounds return `limit`, and a
reentrant host object changing the record/selection during validation returns
`stale-preview`. Data-only plain objects from other realms and null-prototype
dictionaries are accepted; unknown fields and accessors are rejected. Disposed
controllers retain their existing rejection behavior. With a validated canonical
export, the updated root and exact collection byte limit are checked before
commit. Unverified exports and failed root checks use full candidate validation.
A komi edit or Undo updates consumers of the recorded value, including Studio
scoring and analysis sessions without an explicit komi override. This API does not save
scoring results implicitly. Studio's localized game-information dialog consumes this
API, submitting only changed fields as one Undo unit and revoking stale forms on
record/game/tab/selection changes. Studio's scoring consumer separately opts in to
a confirmation workflow that patches only RE, preserving the supplied komi and
temporary scoring marks. Recalculation or changed source ownership revokes pending
approval. Other scoring examples remain preview-only by default. This is consumer
UI, not a new SDK scoring API or automatic final-result adjudication.

### Export and Controller Lifetimes

`dispose()` releases the controller's current/baseline records, Undo/Redo entries
and node/parent/game indexes as well as snapshots, listeners, pending notifications,
tickets and caches. A host retaining the closed handle therefore does not retain
its authored record graph. The private empty record is a disposed-only sentinel;
existing live-only API guards still throw `RecordController is disposed` before
it can be read. Disposal remains idempotent and edit-group/subscription cleanup
callbacks remain safe. Previously returned immutable snapshots/previews remain
caller-owned and unchanged; collection of those values requires their host refs
to be released. Disposal does not force garbage collection.

An asynchronous acknowledgment of older content leaves newer edits dirty; stale
acknowledgments cannot replace a newer acknowledged baseline. Import invalidates old
tickets. Keep at most eight outstanding tickets, 100 edit history entries and 128
cached positions. Parsed node IDs remain stable through editing, not across
serialization. Subscriber reentrancy delivers snapshots in order; notification errors
log only a fixed callback label without inspecting or retaining the thrown host
value. Later subscribers still receive the committed state. An immediate subscription
callback failure removes its registration and throws to the caller. Root exports include all these APIs.
`getState()` retains the same immutable snapshot identity until a committed state
change. Failed commands, export preparation and selecting the already active node
leave it unchanged. This contract supports external-store framework bindings.

State construction reuses one complete path for replay and the returned snapshot;
an initial board is created only when no cached ancestor exists. This private
optimization retains the 128-position budget, exact history and cache invalidation
on record/rule replacement or edits. See the
[measured SDK evidence](../engineering/14-sdk-performance-evidence.md); it changes
neither public snapshot ownership nor rules/dirty/Undo behavior.

Within that same budget, at most eight recently requested final positions and
their complete frozen ancestor paths are
retained separately from at most 120 intermediate replay positions. Replaying a
long alternate branch cannot evict a recently requested comparison endpoint from
the intermediate cache alone. Up to 32 of the intermediate slots keep sparse
ancestors sampled every 256 nodes. Beyond 32 samples the cache protects eight recent anchors and favors wider spacing among older samples, including during checkpoint restore. Backward
navigation beyond the recent cache can resume from a matching ancestor.
A warm final-position lookup reuses both its position
and frozen path without replay, ancestor reads or another path copy. At most eight
published path arrays are retained with these entries, adding O(8 * depth) ID
references in the deepest case; they own no record/node objects. Cold or evicted
positions follow the same path construction and validated replay as before.
Both caches clear on topology/rule replacement, ordinary edits and disposal;
validated comment-only edits may retain rule-relevant positions. No public cache
controls or record/history ownership changes are introduced.

Each requested entry may also retain decoded frozen ink for its exact immutable
`BPN` value array. Warm inspections reuse that geometry instead of repeating JSON
parsing, point validation and freezing. A changed value-array identity decodes
again, including after C-only edits; other snapshot metadata remains fresh.
This uses the same eight slots, adding at most 32,768 decoded points and 512
stroke objects across those slots. Intermediate replay entries do not retain ink.
Eviction/invalidation/disposal releases it with its entry. Input without ink
keeps the existing empty-result path; foreign display snapshots still validate
their own data independently.

When no requested entry has the path, one private path checkpoint is weakly keyed
by the parent index. Adjacent forward
and backward selection append or remove one ID from its private working array;
each different path publishes a separate frozen copy. Repeated inspection of the
same checkpoint reuses its frozen path. Uncached branch jumps and index replacements
reconstruct the complete path; comment-only edits may reuse the unchanged parent
index. Only one checkpoint is retained, and disposal releases it. This reduces
ancestor lookups, but immutable path copying still costs O(depth) per changed path.

### Cooperative navigation

Use `await controller.preparePositionAsync(id, { signal })` to warm a position
without selecting it or notifying subscribers. It returns an immutable
`Position`, or null for a missing node, replaced record or disposed owner
during preparation. The cache is bounded and entries may be evicted.

`await controller.goToAsync(id, { signal })` returns a `CommandResult`. The
cursor stays on its original node until a successful move. Missing nodes
return `node-not-found`. A newer navigation, controller notification or
disposal supersedes pending navigation with `stale-preview`. Both methods
accept an optional options object. Aborting the signal rejects with its
reason. Check cancellation before reporting errors. Time slices yield
between replay steps and do not interrupt an individual move.

`inspectNode` uses the same record replay and bounded position cache as ordinary
navigation; it never creates a separate rules engine. Its snapshot's path/game/node
refer to the inspected node while dirty/Undo flags describe the owning controller.
Non-selected inspection snapshots need not retain identity between calls; inspecting
the selected node returns `getState()`. All snapshots include `recordGeneration`,
starting at zero and increasing only on successful record replacement. Edits,
Undo/Redo, navigation and failed/guarded imports keep the generation. Node IDs are
record-local; hosts can pair an ID with this generation to reject reused IDs after
an import. The generation is controller-local metadata and is not stored in SGF.

Keep the cleanup returned by `beginEditGroup()` when a view owns a comment session.
It cannot end a newer group started by another editor. `endEditGroup()` remains an
explicit controller-wide operation for host commands. Viewer blur/editability
changes/hiding comments/disposal release only their own group; read-only viewer
cleanup never changes another editor's grouping. Existing callers can continue
ignoring the new cleanup return and explicitly call `endEditGroup()`.
Rejected edits and empty Undo/Redo requests preserve the active comment group,
including its cleanup token. Successful non-comment edits close the group only
after candidate validation and remain separate Undo units. No-op annotation edits
leave the group intact; navigation and explicit `endEditGroup()` still close it.

Branch/setup/connection commands use the same edit Undo/Redo and dirty baseline.
Root removal/reordering and invalid sibling indices return `invalid-edit`; unknown
nodes return `node-not-found`. Setup points must be unique and on-board; placement
does not capture or increment the move number. Existing setup properties are patched,
not discarded. Undo restores removed subtrees, node IDs and the prior cursor.
Sibling index zero defines the default continuation. `ControllerState.connections`
contains immutable `{ kind, from, to }` values. Lines are undirected; arrows preserve
direction. SGF AR/LN are validated under the
[FF4 markup definitions](https://www.red-bean.com/sgf/properties.html#AR).

### Freehand Record Format

`ControllerState.strokes` contains deeply immutable `Stroke` values with `id`,
`points`, `color` and `width`. `Stroke` and `StrokeStyle` are exported from the
controller and root entrypoints. Points use fractional logical coordinates, rounded
to four decimal places, within the board's first/last intersections. A stroke has
2 through 512 points and must include at least two distinct rounded points.
Point normalization captures the bounded array length, each own indexed point and
each coordinate once, without using host array methods, iterators or species.
Sparse/inherited entries are invalid; normalized arrays and points are owned frozen
copies, leaving host data mutable and independent of saved strokes.
Style defaults to `{color:'#206650', width:0.08}`; color accepts six-digit hex only,
width accepts 0.02 through 0.5 in intersection spacing. Each node allows 64 strokes
and 4096 total points, also subject to configured SGF byte/value limits. Invalid
strokes return `invalid-annotation`; node/SGF limits return `limit`, without edits
or notifications. Each successful stroke operation is one edit Undo unit, separate
from active comment groups. Strokes do not change stones, turns or captures.

SGF has no standard freehand property. Banora reserves the private `BPN` property
for one JSON value per stroke, ordered back to front:

```json
{"v":1,"id":"ink1","color":"#206650","width":0.08,"points":[[1.25,2],[2,2.75]]}
```

The exact version-1 keys are required; IDs contain 1 through 64 ASCII letters,
digits, underscores or hyphens and are unique within a node. Invalid schemas,
unknown versions, unsafe styles, duplicate IDs and excessive/outside points cause
structured SGF import rejection before replacing the active record. Other unknown
SGF properties retain their existing preservation behavior. Unedited BPN escaping
is retained; semantic dirty comparison normalizes JSON formatting and style/point
precision while retaining drawing order. Other SGF tools may preserve these values
as unknown properties but will generally not display the strokes. Banora's export
and reopen retain the annotations; this is an extension, not universal SGF markup.

## Implemented Board Mounting

`@0disoft/banora/board` and the root export expose `mountBoard(container, options?)`.
The returned `BoardView` exposes `controller`, `update(options)`, `exportSvg`,
`exportPng` and idempotent `dispose()`. Options include `controller`, `readOnly`, `theme: 'wood' | 'flat'`,
`coordinates`, `moveNumbers`, `variationHints`, integer `crop`, `transform`, `drawing`, `touch`,
`stoneTextures`, `placementAnimation` and `onPoint(point)`.

`variationHints: true` shows transient A/B labels on distinct empty child move
points at a fork. With no custom `onPoint`, activating one selects the existing
child without an edit, including on read-only boards. A custom `onPoint` retains
host authority. Hints follow transforms/crops and never appear in diagram exports.
`getVariationRows(state, focused?, limit?)`, `variationPathKey(state)` and
`variationCandidates(state)` expose DOM-free projections from controller state.
The fork-path key uses one weak checkpoint. Same-node reads and validated C-only
edits reuse its key; a direct-child step in the same game appends an ID only when
leaving a fork. A one-level backward step matching the checkpoint's parent ID
removes the departing ID only when returning to a fork; it does not scan siblings.
Other backward/branch jumps, game switches, other edits and imports use the
original full-path calculation. Calls across controllers safely evict this single
checkpoint; only one parent ID is added, with no ancestor arrays, retained paths
or historical record cache.
The row projection keeps its default 500-row bound (custom limits remain 1 through
50,000). Sibling traversal is lazy: a bounded prefix does not allocate scheduling
entries for every hidden sibling. Exhausted sibling cursors are dropped before
descent, so linear games do not accumulate ancestor cursors. The source record is
unchanged. When the selected node lies beyond the initial prefix, it returns a
contiguous neighborhood around that node, including nearby continuations and fork
choices. Global depth, indentation, move-number overrides and focused collapse
rules remain intact. `truncated` also indicates omitted preceding rows. Studio
and Viewer retain a window during navigation inside it and recenter when the
selection leaves it. Recentring scans the visible prefix with a reusable cursor
and bounded row slots. A focused walk builds its selected-path set only when it
needs to decide whether to fold a fork. One layout of up to 500 rows can be
reused at the same selection after a validated comment edit. The layout stores
only row metadata and obtains fresh nodes from the controller index. Older
snapshots with a replaced game root are projected from their own tree.
For custom tree views, the root export `createVariationTreeModel()` tracks one
window. Call `update(state, { focused, presentationScope, describe })` with a
stable presentation scope such as the active locale and a JSON-serializable
row description. It returns row and selection changes, or `undefined` when the
presentation and selection match. Call `reset()` when releasing the view.

An externally supplied controller survives view disposal. If omitted, the view
creates and disposes its own controller. The SDK owns its appended SVG, live
announcements and confirmation controls plus its document-body lens portal,
leaving other host children intact. Importing the board
module does not access browser globals; mounting requires a real DOM container.
Update cannot replace the controller; dispose/remount for a different controller.

Pointer/touch maps to logical coordinates through the SVG screen matrix. Arrow keys
move a visible cursor, Enter/Space activate it, and Page Up/Down navigate the record.
Default activation issues a legal move unless read-only. `onPoint` delegates activation
to the host (including annotation/inspection behavior); hosts own that callback's
mutation policy. A read-only board without a callback never places stones.

Crop changes presentation only. Invalid crop configuration throws without replacing
the previous options; record-size changes reset a crop that no longer fits. CSS
variables `--banora-board`, `--banora-grid`, `--banora-black`, `--banora-white` and
`--banora-annotation` customize presentation, including values inherited from the
host container. Node-local lines/arrows render over stones with contrasting outlines.
Coordinates skip I for standard Go columns, falling back
to numeric columns beyond the available single-letter alphabet.

`transform: { rotation?: 0 | 90 | 180 | 270, flipX?: boolean }` reflects across the
logical vertical axis first and then rotates clockwise. It transforms drawing/crop
bounds only. Pointer input is inverted to logical coordinates; arrow keys move along
screen axes. Labels and move numbers stay upright. Invalid configurations throw
without changing the previous presentation or controller; `transform: undefined`
explicitly restores defaults. Rotating does not create edits or change dirty state.
All three optional framework wrappers forward these same options.

`drawing: {color?, width?}` opts into freehand input; `null` or explicitly
`undefined` restores ordinary point activation. The immutable style uses the stroke
constraints above; invalid mount/update options throw without changing the active
configuration. Read-only boards display saved ink but cannot draw. Drawing consumes
input instead of calling `onPoint` or placing stones. Primary mouse/touch/pen drags
capture the pointer, sample fractional logical points at least 0.01 intersections
apart, and commit one stroke on release inside the visible board. A click is a
no-op. More than 512 sampled points cancels the gesture with live feedback rather
than silently truncating it. Drawing disables native touch panning only while active.
During a pointer drag, accepted samples update the existing preview polyline while
retaining the board, stones and annotations. Unsampled/outside movement leaves the
preview unchanged. Cancellation, record/configuration changes and release still
use the existing full render and commit paths. Point serialization remains bounded
by the same 512-sample limit; this does not introduce stroke simplification.
Pressure-sensitive widths and smoothed curves are not implemented.

Arrow keys move the cursor along screen axes; Space starts/appends a keyboard stroke
and Enter appends the current point and completes it (or starts if none exists).
Escape, focus loss, pointer cancellation/capture loss, a record/node change, a
successful configuration update or disposal discards the pending preview. Invalid
configuration leaves an in-progress gesture intact. Preview points do not edit the
controller and are excluded from SVG/PNG export. Completed ink renders over the
board/markers and is included in both diagrams. Rotation/reflection/crop affect
presentation only; saved points remain logical. Framework Board components forward
`drawing`; Viewer components accept it in their nested `board` options.

`@0disoft/banora/geometry` and root exports provide headless `toDisplayPoint`,
`toLogicalPoint`, `displayBoardSize`, `displayCrop` and `normalizeBoardTransform`,
plus `BoardRotation`, `BoardTransform`, `BoardSize` and `BoardCrop` types. Point
conversion accepts finite fractional/outside points for annotations/margins; callers
still validate legal moves against their logical board. Dimensions remain 2 to 52.

### Custom Stone Textures

`BoardOptions.stoneTextures` accepts `{ black?, white? }` of immutable
`StoneTexture` values or null. Missing/null colors use ordinary CSS stone colors;
setting the whole option to null clears textures. Presentation never enters SGF,
edit history, export acknowledgments or share payloads. Viewer/comparison board
configuration uses the same option. Tiles remain upright in display space when
the logical board is rotated/reflected. Marks, move numbers, ink and comparison
highlights render over the stones. Transparent tile pixels reveal the board.

Root exports and headless `@0disoft/banora/textures` expose `createStoneTexture(dataUrl)`,
`StoneTexture`, `StoneTextures` and frozen `STONE_TEXTURE_LIMITS`. The factory
accepts a ready static PNG data URL only, with canonical base64, a bounded PNG
container and dimensions 1 through 512. It returns frozen `{ dataUrl, width, height }`.
It validates the PNG container, not compressed pixels or CRCs; use the browser
preparer for user-selected files. No DOM globals are accessed by this factory.
Serialized ready tiles can be reconstructed with the factory. Board configuration
defensively snapshots unregistered tile objects and rejects mismatched dimensions,
external/blob URLs, SVG, malformed containers or invalid color options before
changing the view. Ready PNG metadata is retained; the browser preparer strips it.

`prepareStoneTexture(blob, { size?, signal? })` is exported from the root and
`@0disoft/banora/board`. This explicit browser operation decodes a host-selected PNG,
JPEG or WebP Blob, center-crops its shorter dimension, and produces a square PNG
tile (default 256, configured size 16 through 512). It performs no fetch/upload.
Hosts own file selection or explicit authenticated fetching before passing a Blob.
SVG and animated PNG are rejected; WebP is rasterized at its initially decoded frame.
Files/ready PNGs are limited to 2 MiB; source dimensions are at most 4096 per axis.
PNG source dimensions are checked before decode, JPEG/WebP after browser decoding.
The browser's decoder therefore determines their initial decode cost. Malformed
images, missing canvas, failed encoding and timeouts reject explicitly. AbortSignal
rejects with `AbortError`; preparation releases object URLs/image/canvas resources
on success, failure or cancellation. An in-progress Blob read may finish after
abort, but it cannot start late decoding or apply a texture. Importing the browser
helper is SSR-safe; calling it requires a browser document.

```ts
const tile = await prepareStoneTexture(selectedFile, { size: 256, signal });
view.update({ stoneTextures: { black: tile } });
// The selected record and its dirty state are unchanged.
```

Rendering embeds at most one reusable image pattern per configured color, not a
copy per stone. SVG/PNG export includes those embedded images and rewrites only
the renderer's valid local texture paint references. External/inherited unresolved
paints still fail. Texture tiles are host-owned immutable values with no persistent
asset handles to dispose; hosts decide their cache, provenance and distribution.

React/Vue/Svelte Board components forward `stoneTextures`; Viewer receives it
inside `board`. Studio and the native examples offer independent black/white file
selection, locally authored demo tiles and default restoration. Each color owns
one pending preparation: replacing/resetting it or unmounting the selector cancels
that work. Stale results cannot overwrite a newer selection or a remounted view.
Native hosts store presentation values independently of controller selection, so
accepted textures survive controller swaps and widget remounts. Colors use the
same settings across shared/owned boards, viewers and comparison panes. These
client-only file controls are consumer examples, not mandatory adapter APIs.

### Placement Animation

`BoardOptions.placementAnimation` is opt-in: undefined/null/false disables motion,
true or `{}` uses 160 ms, and `{ durationMs }` accepts integers 1 through 1000.
Invalid values fail before mounting or updating the view. `PlacementAnimationOptions`
is exported from the board/root entrypoints. Existing callers remain static.

One new stone receives a small scale/vertical-settling effect when the displayed
state advances to a direct child move, the move number increases by one, and its
point was empty. Captures may remove other stones. This covers legal new play,
single-step recorded playback and a single-placement Redo. Initial display, imports
(including target imports), pass, setup, occupied-point recorded replacement,
backward navigation, sibling/multi-step jumps and pinned comparison boards stay
static. It follows the authoritative replay, without delaying commands or rewriting
state, dirty flags, history, SGF or shared links.

The view owns at most one native
[Web Animations](https://www.w3.org/TR/web-animations-1/) effect; there is no SDK
timer/frame loop. It animates transforms around the stone's own
[fill box](https://www.w3.org/TR/css-transforms-1/#transform-box), without changing
opacity/colors. Hover/focus and comment/marker redraws continue from elapsed time,
not a fresh duration. A newer placement replaces the previous effect. Navigation,
record replacement, changed presentation/input settings, disabling motion and
disposal cancel obsolete effects. Semantically unchanged option updates keep motion.
Completion releases the effect and its transient DOM marker. Borrowed controllers
remain alive. Missing/failed animation APIs fall back to ordinary immediate drawing.

`prefers-reduced-motion: reduce` disables effects and cancels an active effect when
the preference changes. Returning to normal motion allows future placements; it
does not replay a previously suppressed animation. SVG/PNG exports always contain
the final stone geometry, even while the visible effect is running or paused; export
does not cancel live motion. The magnifier shows a stable final-position patch.
Physical-device/frame-rate guarantees and additional browser evidence remain pending.
React/Vue/Svelte Board props forward `placementAnimation`; their Viewer receives
it inside `board`. Studio and all three native examples expose opt-in activation
and duration selection, initially disabled. Native shared/owned boards and viewers
use the same host setting; pinned comparison panes remain static. Settings survive
controller swaps and widget remounts without replaying old stones. Packed component
types/SSR include the option and keep all effects client-only; actual production
lifecycle evidence is tracked in implementation status.

### Touch Aim and Confirmation

`touch: {mode?: 'direct' | 'release' | 'confirm', magnifier?: boolean}` configures
touch-only placement. `TouchOptions` is exported from the board and root entrypoints.
Omitted/null/explicitly undefined touch options keep the existing direct activation;
an explicit empty object opts into release mode. Magnification defaults to true.
Invalid modes or non-boolean magnifier values throw atomically on mount/update.
Mouse/pen and ordinary keyboard activation keep their existing behavior; freehand
drawing takes priority. Read-only views do not enter touch aim/confirmation; the
existing host-owned `onPoint` inspection callback keeps its own mutation policy.

Release/confirm modes capture a primary touch, show the rounded logical target and
optionally a magnified local SVG patch offset from the finger. Dragging updates the
aim without editing the record. Release inside the visible board activates the
last intersection in release mode. Confirm mode instead presents explicit Confirm
and Cancel buttons; Enter/Space confirms and Escape cancels. Arrow keys can refine
the pending target along screen axes. `onPoint` receives only the final logical
coordinate, using the same activation path as ordinary input. Default activation
still uses controller legality checks, Undo and dirty tracking.

Touch movement preserves the board and magnifier SVG content, updating only the
transient aim circle, lens viewport, screen position and inherited colors. Changing
the target pans the existing patch; a newly painted board rebuilds it. Only the current patch is retained;
hiding the lens or disposing the view releases its cache.

Releasing outside the board, pointer cancellation/capture loss, viewport resizing, active-drag focus
loss, record/node changes, successful configuration updates and disposal cancel the
selection. Confirmation survives focus moving to its buttons. Invalid configuration
preserves an existing gesture. Cancelled pointer releases cannot become ordinary
placements. A new touch replaces an old pending confirmation. Pending targets,
magnifiers and confirmation controls are view state, excluded from SGF and SVG/PNG
diagrams, and do not notify controller subscribers or create Undo entries. Touch
panning is disabled on editable boards only while a release/confirm mode or ink
tool is enabled; choose direct mode for the previous browser touch behavior.
The lens uses the shared rendered board, including colors, marks, crop and transforms,
and owns no rules/state engine. Its fixed viewport portal belongs to the view and is
removed from the document body on disposal; confirmation controls belong to the
view's container. Real-device support remains subject to device evidence.

## Position Comparison

`BoardOptions.nodeId` pins a read-only board to a node without navigating its
controller. `compareTo` references another node and highlights added (+), removed
(dashed −) and color-replaced (↔) intersections relative to that reference. These
are visible-stone differences, not evaluation, scoring or complete state equivalence.
Logical highlights follow crop/transforms and are included in SVG/PNG diagrams;
annotations/comments and move numbers come from the pinned node's actual path.
Move-number projection walks only that path in its selected game, including root,
setup and annotation nodes; it does not rebuild an index of unrelated branches
or games. Each immutable frame retains its lazily computed number map.
Validated comment-only (`C`) commits share a private numbering identity with their
source, including batch comments and their Undo/Redo. At the same game/node/depth,
the next frame copies the checkpoint without replaying any nodes. Adjacent frames
sharing that identity reuse the checkpoint when depth increases by one and the
previous node owns the current child ID, even when comments replaced node objects.
They apply only that child's setup, pass, move and MN properties. Other navigation
can replay from a sparse checkpoint whose node is on the selected path in the
same game and numbering epoch. The binding keeps up to 32 such checkpoints at
128-node intervals beside the latest frame, and starts at the root when none
matches. Other edits and imports start a separate epoch. Private maps are copied
separately from returned frame maps. Existing frames remain independent.
Pinned boards never issue their own play/ink/touch-aim commands or Page Up/Down
navigation; optional `onPoint` remains a host-owned inspection callback.

After the first complete paint, a pinned record board retains its SVG children
across cursor-only controller notifications when the immutable record, pinned ID
and captured import generation are unchanged. Its accessibility announcement still
refreshes. Record edits, branch deletion/Undo, import replacement and explicit
`update` calls retain the normal render path; keyboard focus/cursor handlers still
render their interaction changes. An unpinned record board additionally retains
a completed SVG paint across validated C-only record replacements at the same
node/game/import generation, including comment batches and their Undo/Redo.
The private comment-only identity proves moves, MN, markers, fork hints and
comparison references are unchanged. The current frame and announcements still
refresh; pending ink/touch input is cancelled as before, its preview is cleared,
and placement animation synchronizes against the retained elements. All other
edits, navigation, imports and explicit `update` calls keep the normal render path.
Controlled boards keep their existing behavior. This uses the already held frame/paint layer,
without another cache of records or positions; presentation changes use `update`.
A failed full paint clears its completion marker so a later notification retries.

References capture the controller's import generation when mounted or when an ID
changes. `referenceGeneration` explicitly scopes/rebinds both IDs; use the snapshot's
`recordGeneration` when rebinding reused IDs after import. Repeating an unchanged
ID during unrelated configuration updates never silently rebinds it to a new
record. Unknown new IDs/invalid generations throw before changing presentation.
Removed/stale pinned nodes display an unavailable state, disable activation/export,
and become visible again on edit Undo. A missing/stale reference removes highlights;
different dimensions report `different-size` with no intersections compared.
`nodeId:null` restores the selected-node board. The complete Viewer always follows
its controller's cursor and accepts `board.compareTo`, but does not accept `nodeId`.

`mountComparison(container, {controller, left?, right?, board?})` is exported from
the root and `@0disoft/banora/comparison`. It borrows one controller, composes two pinned
boards, shows node selectors/comments and a left-to-right change count. Omitted
nodes default to the current node. `board` accepts only theme, coordinates, move
numbers, crop, transform and stone textures, applied to both panes.
`locale` and optional `messages: Partial<UiMessages>` localize comparison text and
board accessibility; they default to English and update without changing pins.
Updates validate before changing the pair/configuration; selecting nodes never changes the main cursor, dirty state
or edit history. Missing/deleted selections remain unavailable until restored or
reselected. Successful record replacement explicitly resets both panes to the new
cursor and clears the old crop, avoiding recycled-ID confusion. Different-sized
games can be shown side by side but are not diffed.

The returned `ComparisonView` exposes `controller`, `update({left?,right?,board?,locale?,messages?})`,
`exportSvg('left'|'right', options?)`, `exportPng(side, options?)` and idempotent
`dispose()`. Disposal releases both boards, subscriptions, listeners, lens portals
and owned comparison DOM while preserving the borrowed controller/other host children.
Node selectors show the first 500 nodes plus each chosen node; the API can address
the entire record. Server imports are safe; mounting requires a browser DOM.
The selector projects validated SGF metadata in collection/preorder order without
inspecting every game's board position. Its iterative cursor reads at most 500
displayed nodes and retains only ancestor frames, without copying hidden siblings.
An exact 500-node record has no truncation notice; extra nodes do. Explicitly chosen
nodes outside the prefix still use ordinary controller inspection and are appended
to both selectors. Authored names, coordinates, legacy passes and locale labels
retain their existing behavior.
Both selectors retain their option elements while the ordered IDs and rendered
labels remain unchanged, including cursor navigation, comment-only edits and
presentation changes. Selected values, notes, accessibility, differences and
truncation text still refresh. Changed labels/order/membership or availability of
outside-prefix pins rebuild both lists. Only the last bounded presentation is
retained and disposal clears it; no record history is cached for this reuse.

## Embedded Share Links

Root exports and `@0disoft/banora/share` expose headless `createShareLink(state,
baseUrl, { kind?, includeComment?, maxLength? })`, `decodeShareLink(urlOrFragment,
{ maxLength? })`, `MAX_SHARE_URL_LENGTH`, and their readonly result/types.
Creation defaults to `kind: 'node'`; both functions return `{ ok, value }` on
success or `{ ok: false, reason, message }`. Invalid configured length bounds throw
`RangeError`. The limit defaults to 16,384 characters and may only be lowered.

| Kind       | Embedded content and initial selection                                                                                                                           |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `record`   | Entire SGF collection, including all metadata/comments/branches; opens the current game's root                                                                   |
| `node`     | Entire SGF collection; opens the exact selected game/child-index path                                                                                            |
| `position` | One root with visible AB/AW stones, dimensions, PL/MN and current-node shapes/labels/lines/arrows/BPN ink; no history or game metadata; optional current comment |

Position creation omits comments by default, unknown properties, player names,
other nodes, captures, repetition history, rules and komi. It is a static position,
not a complete resumable/scorable game. Labels and ink are still shared content.
It does not change dirty state or acknowledge an SGF export. Receiving a link does
not certify authorship or privacy; treat all decoded comments/metadata as untrusted.

The v1 wire format is `#banora=v1.<base64url>`, using canonical unpadded base64url
of UTF-8 JSON with exactly `{ kind, sgf, game, path }`. `game` is a zero-based
collection index and `path` is an array of child indices, independent of parsed
node IDs. The format is versioned; unsupported versions and malformed schema,
encoding, SGF or targets fail explicitly. Position input must be a single unmoved
root, and record input must target a game root. Default SGF parser limits apply.
Size checks happen before decoding and never silently truncate a record.

The destination must be an absolute HTTP/HTTPS page without URL credentials.
Creation preserves origin/path and removes the old query/fragment before embedding
the record. Hosts must choose a page that implements this protocol. Decoder accepts
a complete URL or fragment and never fetches either. URL fragments are encoded,
not encrypted: anyone with the link can read the data; page scripts and browser
history can access it. Long records require an SGF file instead. No hosting,
upload, clipboard access, navigation or automatic persistence is part of this API.

```ts
const link = createShareLink(controller.getState(), 'https://example.test/studio/');
if (link.ok) {
  const decoded = decodeShareLink(link.value);
  if (decoded.ok) controller.loadSgf(decoded.value.sgf, {
    locator: decoded.value.locator,
    // Set discardChanges only after the host's Export/Discard/Cancel guard.
  });
}
```

Target resolution occurs before any controller mutation. Invalid targets return
`node-not-found`; dirty replacement returns `unsaved-changes`. An accepted import
selects its target and notifies once, increments the record generation and clears
history/tickets, without an intermediate root selection. Locators refer to the
embedded immutable SGF; sibling reordering in a later different record changes
their meaning, so never apply a shared path to an unrelated live record.

Studio and the React/Vue/Svelte examples mount `examples/sharing-controls.ts`
through client lifecycle hooks. This is a host example, not a mandatory SDK UI.
They open an initial Banora fragment and handle later hash changes using the same
guard as pasted links. Generating/copying never changes the address or acknowledges
SGF edits. Export/Discard/Cancel protects replacement; export initiates a file
download without proving disk persistence. A failed/blocked clipboard keeps the
readonly link selectable for manual copying. Links are fixed snapshots of creation
time; later editing does not update a previously displayed link.

Only one replacement dialog is active per host. If the address changes while an
import is pending, finish/cancel it and open the displayed new address manually.
Widget disposal/controller replacement aborts pending approval and removes only
its own panel/dialog/listeners, leaving the borrowed controller alive. Remounting
or swapping controllers does not reopen the initial URL and erase later edits.
The first completed initial-address attempt is tracked per document; explicit
hash changes and pasted links remain available afterward.

## Position Diagrams

Both `BoardView` and `ViewerView` provide `exportSvg(options?): string` and
`exportPng(options?): Promise<Blob>`. `DiagramOptions` accepts pixel `width`,
`height` and a plain-text `title` (at most 1024 characters). A missing dimension
follows the current viewBox aspect ratio; default width is 1024. Dimensions must
be integers from 1 to 8192, totaling at most 16 megapixels. Invalid size/options
throw or reject without modifying the record. Returned PNG blobs use `image/png`.

Diagrams capture the drawing at invocation, including the current theme, crop,
transform, marks, arrows and move numbers. Computed colors/fonts are copied into
the standalone SVG; hover previews/cursors/interaction and scripts are excluded.
Unresolved inherited or external paint references are rejected rather than exporting a broken
reference. Text uses the browser's installed fonts; font files are not embedded.
Texture definitions are indexed lazily at most once per diagram invocation;
plain-color exports do not perform this lookup. The index is discarded after
export, preserves the existing document-order first match, and does not replace
SDK pattern-ID, one-raster-child or external-reference checks. Later exports
resolve the current definitions again rather than reusing a stale DOM index.
XML-invalid control characters and lone surrogates become U+FFFD in diagram text
only; valid Unicode pairs remain intact and SGF content/state is not changed.
This follows the [XML 1.0 character range](https://www.w3.org/TR/xml/#charsets).
PNG uses a temporary SVG image and 2D canvas for encoding, not a second live board
renderer. Encoding/decode errors reject; pending PNG exports reject with `AbortError`
when the view is disposed, and release temporary URLs/canvas resources. Decoding
has a ten-second timeout. Export after disposal is rejected.

Hosts own download/storage. Image export does not acknowledge an SGF export ticket
or clear dirty state; an image cannot preserve the complete record/variation tree.
Studio's Save SVG/PNG actions and all three framework examples exercise this contract.

## Complete Viewer

The [UI localization contract](localization.md) defines twelve built-in `locale` codes and `SUPPORTED_LOCALES`,
message overrides, native props and localized board accessibility labels.
Optional `BoardLabels.selected` / `placement` templates format `{coordinate}`
for touch confirmation prompt/group text. `createBoardLabels` resolves them from
`pointSelected` / `placementAt`; absent labels keep English defaults. These two
message keys are optional for existing `UiMessages` bags, while the helper returns
all resolved translations. Record/native and controlled boards share the labels.
The additive `formatUiFailure(code, {locale?})` root/locale/classic helper formats
controller, SGF, scoring, sharing and file feedback without changing machine results.
Unknown codes use a localized generic explanation.

The [record playback contract](playback.md) describes the optional headless
coordinator, timer lifetime and recorded-node navigation without game edits.

`@0disoft/banora/viewer` and the root export expose `mountViewer(container, options?)`.
`ViewerOptions` accepts either a shared `controller` or initial `sgf` text/bytes,
`editable` (default false), `comments`, `variations`, `variationMode`, `playback:{intervalMs?}` and
nested `board` options. Playback defaults to 1 second with Play/Pause and a
0.5–5 second interval selector; it advances recorded nodes only.
Supplying both controller and SGF throws. The viewer includes game selection,
move controls, branch selection, player information/captures and comments.
Game options are reused while the immutable collection roots and game-label
template are unchanged. Navigation updates the selected game without replacing
options; record edits/replacement and game-label locale/override changes rebuild
them. Other presentation changes preserve option identity. This per-view cache is
released on disposal and does not change authored SGF or controller ownership.

`variationMode: 'focused'` folds unselected branch continuations, retains every
fork choice, unfolds the selected path and enables board hints unless explicitly
overridden in `board`. The default `'all'` retains the full bounded outline.
Rows display imported and authored SGF `TE`/`BM` assessments beside comment icons;
`getMoveAssessment(node)` returns `'good'`, `'bad'` or null without DOM access.

The returned `ViewerView` exposes `controller`, `playback`, `update(options)`, board-only diagram
exports and idempotent `dispose()`. Updating presentation/editability retains the same controller and
record. Enable editing for legal board moves/pass, grouped comments and Undo/Redo.
Nested board updates merge only explicitly supplied settings. If navigation or
record replacement makes a crop extend beyond the board, it resets to the full
board; later language, theme or visibility updates preserve that reset. Crops
that still fit are retained. Explicitly supplying an invalid crop throws without
changing the previous presentation.
Hosts can supply `board.onPoint` for other editing/inspection modes. Hosts still
own unsaved-change confirmation and file export transport.

Viewer disposal removes only its own DOM/listeners and preserves an external
controller. Playback timers/controls are disposed with the viewer. An internally
created controller is disposed with the viewer. A retained disposed handle releases
its original SGF input and record-bearing render, animation and playback snapshots;
the parsed controller owns record data, not presentation options. Host-retained
input buffers, immutable snapshots and borrowed controllers remain host-owned.
The
variation tree labels include the position's move number, for example `23 · Black Q4`.
Numbers follow each branch independently, count passes, retain the number on annotation/setup
nodes and honor SGF `MN` overrides, matching the navigation counter. The start position is
normally `0 · Start position`. Rows with nonblank `C` comments include a speech-bubble
indicator; its tooltip and accessible description use `messages.hasComment`.
Whitespace-only comments have no indicator, and comment edits/Undo/Redo update it. The tree has the same 500-node display bound as Studio; all nodes remain
accessible through controller navigation. Comments and metadata are rendered as
text. Mounting requires a DOM; importing the package on the server is safe.

This local-workspace example assumes an existing `#record` container and built SDK:

```ts
import { mountViewer } from '@0disoft/banora/viewer';

const view = mountViewer(document.querySelector<HTMLElement>('#record')!, {
  sgf: '(;FF[4]GM[1]SZ[9];B[gc];W[cg])',
});
view.update({ board: { theme: 'flat' }, comments: true });
// Call view.dispose() when the host unmounts the container.
```

## Optional Framework Adapters

Build the separate `@0disoft/banora-react`, `@0disoft/banora-vue` and `@0disoft/banora-svelte`
packages with `bun run build:adapters`, or install them alongside `@0disoft/banora`.
The initial `0.1.0` family is published on the default channel; publication and
fresh installed-consumer evidence belong to the [release guide](../ops/release.md).
Development prereleases remain available explicitly through `@dev`. Each exports `Board`
and `Viewer` components, binding the same SDK controller and renderer. Create a
`RecordController({ sgf })` to initialize a shared record; adapter viewers omit the
plain mount's initial `sgf` option. All other rendering/editability options are shared.

| Package | State binding                                                                          | Container and events                                                                  |
| ------- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| React   | `useRecordState(controller): ControllerState` via `useSyncExternalStore`               | `className`, React `style`, `ariaLabel`, `onStateChange(state)`, `onView(viewOrNull)` |
| Vue     | `useRecordState(controllerOrRefOrGetter)` in setup, returning a read-only snapshot ref | Forwarded attributes, `stateChange(state)` and `view(viewOrNull)` emissions           |
| Svelte  | `createRecordStore(controller)` returning a readable snapshot store                    | `class`, CSS text `style`, `ariaLabel`, `onStateChange(state)`, `onView(viewOrNull)`  |

Configuration updates preserve record state. Replacing the controller remounts the
view with current options, including `Board.variationHints` and
`Viewer.variationMode`. These options apply on mount and reactive updates in all
three adapters; Vue also observes nested `board.variationHints` changes.
Unmounting removes its listeners/subscriptions and retains a host controller.
Without a controller each component owns a separate record, disposed on unmount.
Subscriptions immediately report the current snapshot, including on remount;
React development Strict Mode may mount/clean up/mount effects before normal use.
The framework owns the empty container and the SDK its descendants.

View bindings expose `BoardView | ViewerView | null` for imperative diagram export.
Mount supplies the handle; cleanup clears it with null. React/Svelte callback changes
also clear the old binding and connect the new callback; memoize React callbacks to
avoid unnecessary rebinding. Vue's event listener follows native event semantics.
Treat a received handle as borrowed: use component props for configuration and let
the framework adapter own its disposal. No view binding runs during SSR.

Vue adapters accept deep refs by unwrapping their controller handle; prefer
`shallowRef` and use `toRaw` before directly calling a controller stored in a deep
ref. React hooks must follow React's hook rules; Vue bindings run inside setup.
Use a Svelte `$derived(createRecordStore(controller))` for a replaceable raw handle.

Server rendering produces host containers/state text without creating board DOM.
Client effects mount the SVG. Match server/client record content for state hydration;
rendered board HTML hydration is deferred. Svelte ships native components and their
declarations for a Svelte-aware compiler. Each isolated package consumer validates
types and SSR separately; production examples validate client lifecycle/configuration.
See [compatibility](compatibility.md), package READMEs and framework examples.

## Classic Browser Distribution

`bun run build` also creates `packages/sdk/dist/banora.global.js`, a self-contained
classic script exposing the same common SDK under the global `Banora` namespace.
It has no framework/runtime asset dependencies and does not need an ESM loader.
Copy the built file alongside a page before using this example; no package/CDN
publication is implied:

```html
<div id="record"></div>
<script src="./banora.global.js"></script>
<script>
  const view = Banora.mountViewer(document.querySelector('#record'), {
    sgf: '(;SZ[9];B[gc];W[cg])'
  });
  // Dispose the view when the host removes this container.
</script>
```

The tarball includes `dist/banora.global.d.ts` ambient namespace declarations;
reference that file when typechecking a classic TypeScript consumer. Use the normal
ESM entrypoints in applications that already have a module loader. The IIFE is a
browser script artifact, not a CommonJS or named ESM export. Importing it as ESM is
not the supported integration path. `examples/browser` consumes the exact built
artifact, including production navigation/edit/Undo and shared-controller remount.

## Logical API Surfaces and Remaining Work

| Surface                       | Responsibility                                                                                         |
| ----------------------------- | ------------------------------------------------------------------------------------------------------ |
| Core                          | Create positions/rule policies, apply actions, validate moves, inspect captures and navigate history   |
| Records / SGF                 | Parse/export SGF, inspect metadata/properties, edit branches, select a node/path                       |
| SVG renderer                  | Mount a board, update snapshots, theme/crop/transform it, emit logical input, dispose resources        |
| Viewer / editor               | Load records, navigate branches, bind controls/comments, select editing modes                          |
| React / Vue / Svelte adapters | Framework lifecycle, configuration, events and read-only state bindings over the same model/controller |
| Scoring                       | Dead-stone selection and score calculation with explicit rules                                         |
| Puzzles                       | Authored answers, scripted responses, hints, restart and feedback                                      |
| Analysis                      | Provider requests/results, cancellation, freshness and overlay normalization                           |

Except for the implemented core/records/controller/board/viewer/adapters above, these are responsibilities, not finalized
npm subpaths or exported type names.
Resolve names while implementing the first consumer example, then document actual
signatures here before publication.

## Contract Principles

- Prefer small typed configuration objects and composable interfaces.
- Keep plain-browser use straightforward; advanced consumers can supply their own
  state/controller and controls. Document who owns and mutates each object.
- Return structured move rejection reasons without partial mutation. Define parse
  diagnostics, import failures, and adapter errors explicitly.
- Publish read-only state views and action/change events. Renderers do not decide
  captures, enforce ko or maintain a competing record model.
- Use logical board coordinates in public actions/events. Display rotation,
  reflection and cropping must not change those meanings.
  Coordinates use zero-based `{ x, y }`, with the origin at the top-left. Stone
  colors use `'black'` and `'white'`; pass is a distinct action, not a coordinate.
- Specify subscription cleanup and disposal. A destroyed view rejects late work
  while host-owned records remain available.
- Separate scoring input/output from uncertain AI evaluations. Document score
  perspective, win-probability units and ownership conventions for each adapter.
- Never require a remote provider for local board, record or viewer operations.
- Keep mount/update/dispose and subscription interfaces framework-independent. Optional
  adapters must not create their own rules engine, SVG renderer or mutable record copy.
- Define the renderer-owned DOM subtree so frameworks mount a container without
  concurrently managing its internal SVG elements. Cleanup releases listeners and
  subscriptions while retaining host-owned records/controllers as documented.

## Controller and Editing Contract

One controller owns the current record, selected node/cursor and edit history.
Consumers send commands and subscribe to read-only state/change events. Views
release their own renderer, listeners and subscriptions on disposal; an externally
supplied controller remains available. Implemented names and acknowledgment semantics
are listed above, including optional framework components.

Previous/next and branch selection are navigation operations, separate from edit
Undo/Redo. Variation creation, comments and marker changes are undoable edits.
Group a comment editing session into one undo unit. Navigation adds no edit entry
and does not mark the record dirty; changing branches restores the rule-relevant
history for that path. Repetition history and edit history are separate concepts.

Dirty state compares semantic record content with the export baseline, excluding
cursor/presentation state. Import establishes a clean baseline; a successful export
advances it. Undo to that content clears dirty state. Failed/cancelled exports keep
the previous baseline. A browser download request does not prove disk persistence;
hosts acknowledge export according to their transport. This records exported content,
not verified filesystem persistence.

Studio offers Export / Discard / Cancel before replacing or closing a dirty record.
Export continues only after success, Discard allows replacement/close, and Cancel
retains the active record. The SDK exposes these operations/state without requiring
a confirmation dialog in every host. Portable checkpoints and Studio's local
autosave/backup controls are covered by the [recovery contract](recovery.md).

## API Validation Priorities

Design the initial API around two browser consumers: Banora Studio's SGF review and
basic editing flow, and a minimal read-only embedded record. Both use built public
SDK exports. Studio may compose lower-level public modules, but may not bypass the
contract through internal source imports or demo-only hooks.

Verify headless imports, browser mounting, SGF download/reopen and selective imports
in M1. In M2, exercise React, Vue, and Svelte configuration updates, state/event
bindings, remount/dispose, type/component packaging and SSR/client-mount behavior
in separate consumer examples. No shared smoke check establishes all three frameworks'
compatibility. [Initial major targets and current evidence](compatibility.md) identify
the selected peer lines, actual component packaging and tested versions.
Once analysis ships, include delayed responses,
context changes and cancellation. Migration examples must accompany breaking
changes to actions, coordinates, events, serialization or ownership semantics.
