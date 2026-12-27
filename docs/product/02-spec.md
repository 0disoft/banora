# Product Specification

## 3.19 Paired assignment comparisons and supplements

Open results for two to eight assignments. Select the later assignment in the
class dashboard and choose an earlier assignment in the comparison panel.
The direction is explicit. Match only the same course, chapter, puzzle and
grading fingerprint. Count each exact label once when both assignments have
graded attempts. A correct answer at least once counts as solved. Show
improved, maintained, relapsed and still unsolved separately from absent
submissions, absent attempts, changed grading and unidentified cases.
A label is not verified identity. The comparison cannot establish causality.

Select relapsed or still unsolved for specific puzzles. This filters existing
individual recommendations to the selected learner/puzzle pairs. Group mode
combines only identical nonempty puzzle sets. Review reasons, recipients,
excluded learners and the selected problems before queueing and publishing.
Choosing or changing the comparison starts with no selected recipients.
Changing the comparison or audience clears pending drafts. Use Clear comparison
and show all recommendations to return to manual recommendations. Teacher receipts use public
puzzle IDs. Do not store a mapping to personal training IDs.

## 3.18 Teaching diagnostics and student preview

In Personal training, choose Prepare teaching puzzles. Select the problems,
enter public IDs, titles and questions, then check the selection. Changing
membership cancels the pending check. Each confirmed batch reads the latest
revisions in one transaction, verifies each distinct SGF once and replays
each rule policy separately. A missing or mismatched source, changed approval, lost rule
history or worker failure blocks the entire attachment. Interrupted reads
are retryable conversion failures. Resolve or deselect
the affected problems and check again.

Use Preview as learner before adding to study. The player uses the exact
public puzzle JSON, including only the minimal position, rules, grading tree
and public fields. It shows the ID and remaining project capacity. Practice
in this player never records personal progress. Recheck private IDs, selected
revisions and the target study before committing. The target study still
includes its own record. Use a clean teaching tab and inspect the final course.

## 3.17 Daily review plans and recovery

Review → Personal training shows counts for the selected tag, the number
excluded by the limit and the plan time. Refresh to recalculate. Start uses
that same snapshot, with untried questions first and due questions ordered
by deadline. The 1–128 limit and 3, 7, 14 and 30 day intervals still apply.

Pause or close to keep the queue. Resume saved review restarts the unfinished
question from its initial position, ignoring the new plan filters. Only one
queue is saved per local library. Resuming in another tab takes ownership.
A grade and its cursor advance commit together. Skip advances without grading.
Finishing removes the queue. If saving the queue fails, check available
storage and retry. A failed start does not replace the saved queue. Discarding or starting over requires confirmation
and keeps prior grades. If a remaining problem changed or disappeared, refresh
and discard the saved queue or start a new one. No silent substitutions.

## 3.16 Personal training from filtered mistakes

In Review → Personal training, choose filtered mistakes. The list follows
color and minimum loss and includes verified positive restricted measurements.
Select a move to inspect the recorded move, recommendation and loss. Check
at least one answer per selected move, choose its length and optionally mark
the recorded move incorrect. The recorded move cannot be both correct and
incorrect. No answers are preselected. Deselect saved or unverified entries.
Changing the filtered set, review or active tab discards pending selections.

Approve and save writes all selected new mistakes together. An existing ID,
insufficient space or a failed transaction cancels the entire batch. Refresh
and resolve the conflict before retrying. Keep existing progress. The library
holds 128 problems and 32 MiB of unique SGFs, including comments and other
games. The eight-draft study workflow and single-move approval remain separate.

## 3.15 Shared practice compilation

Compile 1–128 approved exercises from one SGF and rule policy in input order.
Resolve each locator against the owned source and apply all single-puzzle checks.
Return no partial results on error. Studio groups backup entries within each
verified source by ko, suicide and pass-stone policy. Keep the original entry
order within each source and release replay state before changing groups.
Share provider ID, complete request limit and candidate-inclusive PV bounds
with analysis. Keep the approval cap of 31 moves, explicit backup fields,
source checks, file limits and personal training v1 format.

## 3.14 Personal problems for teaching

Select saved approvals across records in Personal training. Assign fresh
lesson IDs, titles and prompts. Export only the grading tree, rules and
minimal board setup with any necessary last move or passes. Reject an
unverified source, changed approval or unreproducible position or history.
Reject lesson IDs matching any saved personal ID, ignoring case.
Exclude original metadata, names, comments, other games, engine evidence,
tags and progress. The target study retains its own checkpoint separately.
Show remaining count and UTF-8 bytes, reject case-insensitive duplicate IDs
and commit the entire validated selection or nothing to the active study.

## 3.13 Daily practice and approval changes

Freeze the selected due and/or untried IDs and revisions at session start.
Use an inclusive deadline, optional exact tag and a 1–128 question limit.
Skip and exit do not grade. Commit only the first terminal answer, then
advance. Stop on a stale revision or failed save. Wrong answers return in
the next session. Keep this independent from the temporary review drill.

## 3.12 Personal training transfer

Only Personal training exports or restores selected mistakes. Show the whole
SGF count and byte size, including other games and comments, before export.
Keep one copy per digest in a separate banora.personal-training/v1 file.
Limit metadata to 8 MiB and sources to 32 MiB. Verify the entire file before
preview. Show new, identical, conflicting and invalid entries and projected
usage. Require explicit keep or replace decisions on every conflict. Reject
stale previews and apply all changes atomically. Never rank revisions by time.

## 3.11 Personal training storage

Keep the first approval for each mistake. Different mistakes from the same
whole SGF share one source. The 128-item cap is independent of the 32 MiB
unique SGF budget. Removing a mistake removes its own progress and releases
the original only after the last reference. Compare the item revision on
every edit or delete. Store the item, list projection, source reference and
usage in the same IndexedDB transaction.

Show tag, loss, stage, due date, last failure when present and source mismatch
without expansion. Load the approved lines and engine evidence on demand.
Keep unaffected rows and preserve focus and disclosure state across sorting.

## 3.10 Analysis preview and review navigation

Follow the SDK preview state from Studio. The board, table and external
controls select candidates by zero-based rank and share the same PV.
Return to the root without moving the source record. Offer a played
versus recommended pair only for a verified positive loss. Keep ties,
unscored moves and missing positions distinct. Opening the pair never
requests a new engine evaluation. The review chart and keyboard slider
address the same rows. Announce the one-based row number, SGF move
number, pre-move context when available and Black metrics. Keep SGF
coordinates for training approvals and board coordinates for previews.

## 3.9 Review failed course sources

Keep the original edition intact. After a failed batch, show each failed
file by its selection number and name, plus known chapters, recorded
assignments and merge evidence. Unknown scope must remain explicit.
Replace individual files, then recheck the entire selection against the
same base and fresh history. Only a complete result can enter impact
review. Closing tracking, changing the base or invalidating its history
releases the selection. Full reselection remains available. Enforce the
12-file and 96 MiB combined limits on every attempt.

## Studio workspace navigation

At 1150 CSS pixels and above, open game review, study or courses directly
from the header. On desktop the file rail groups board tabs, creation,
the example, drafts and search above display size and diagram exports.
The existing menus remain available at every size. On narrow screens,
keep the tab strip and playback near the board.

Show review selection, visit cap and estimated work before execution.
Opening a review prepares the branch without requesting engine analysis.
Keep planning help optional. Show the course update instructions and
source status without expanding a disclosure. Compare revision values
side by side where space allows, retaining explicit A/B markers when
stacked on narrow screens.

## Studio record review

The board stays between the game notes and board tabs on desktop. During
playback the variation list keeps nearby continuations in view. On narrow
screens, game information and notes follow the board before sizing and
image export. The narrowest playback layout puts speed, move count and
sound on the second row.

Local drafts separates saved drafts, v3 and v1 backups, and revision
actions. The merge view shows the common, local and incoming values before
a choice is made. Full SGF and truncated values have a paged detail view.
Source tracking and the selected course comparison stay expanded.

## 3.8 Revision analysis handoff

Studio shows row-level evidence when reusing a single review or combining
two parent reviews. Show the list even with zero accepted rows. Conflicting
results remain pending. Never submit on file selection or on opening the
plan. Confirm before replacing a different active revision. Revalidate
the prepared progress on the target board and bind it to the active tab.
The planner uses the original position numbers, existing request forecast,
session cache and visit budget. The previous file download remains available
for nonempty reviews. Above 256 visits, show the local limit and keep the
report available without offering to restore B for a blocked job.

## 3.7 Reviewing merge conflicts

Open a delta from Revision history and, if asked, choose the common
revision. Each conflict starts undecided. Compare the common, local and
incoming versions, then choose a side. Studio shows up to eight conflicts
at a time and keeps choices when navigating or filtering by SGF property
or coupled property group. Variations represents a tree conflict.

The counts cover every page and property. Next unresolved follows the
original order, wraps around, and clears the filter if the next unresolved
conflict is hidden. The selected field receives focus. No choice is
inferred from a filter or page. Preview changes requires every decision,
including those outside the current filter. Inspect the resulting revision
comparison before applying. Changing a choice invalidates the candidate,
even if you later return to the same choice. Preview the result again.

Cancel preview, changing the common revision, replacing the document,
closing history or opening another delta discards the decisions. They are
local to the preview until a merge is approved. An already applied delta
cannot be applied a second time. The 512-conflict limit is unchanged.

## 3.6 Cancellable comparison

Revision history keeps single-page first-parent comparisons synchronous.
It shows the final counts only after the selected A/B pair
finishes comparing. Cancel stops an outstanding comparison and Retry starts
the current pair again. Changing the pair replaces the previous job.
Only visible rows are read in either comparison. Cancel preview discards
the merge candidate and its comparison. Apply stays disabled until the
current result is ready. Tab switches, replacement and closing the dialog
invalidate outstanding work.

## 3.5 Revision and merge comparisons

Studio compares the same decoded SGF properties and ordered child IDs in
both views. A is the starting revision (local before a merge) and B is the
destination (proposed merge result). Game and branch numbers start at one.
Compress six or more identical consecutive branch numbers with a multiplier
(1×18 means eighteen first-child steps). A missing side uses ∅. A selection-only change updates the ◎ line without
creating a node edit. When the SDK reports a modification but exposed
values and children match, Studio says “Identical displayed values” and
does not infer the original SGF spelling. Quote both comments when a blank
value or the absent marker could be confused with literal text.

Revision history lists additions, removals and modifications in pages of
ten. Merge results list removals, modifications and additions in pages of
eight. Long values show context around the first difference. Use Compare
full text on a field to read both sides in pages, then Close comparison to
return to the excerpt. Changing pages or revisions discards the expansion.

## 3.4 Updating lessons from the second merge parent

In Source tracking a linked course can advance from the direct second
parent to the merge. Verify the published source, its selection, rules and
stable references, then check each selected line through the merge. Keep
sibling reorderings. Never substitute a new move at the same intersection.
For each chapter show adopted, removed and unverified counts and matching
published assignments. Block the batch on any unresolved selection.

Recheck publication history after preparing the candidate, before saving
a linked or editable copy and on both sides of delta generation. Discard
approval when history changes. Keep issued lessons, progress and grading
identifiers intact. Download new copies separately.

## 3.3 Analysis after a merge

In Studio history, choose a two-parent merge as B. Match each saved review
to the parent number beside its file picker. Combine parent analyses writes
a separate review for B's selected line. The first parent sets the engine
and limits. Counts beside each revision exclude shared results. Conflicts
are included in the reanalysis count. Open the new review on the merged
record in Game Review and run pending positions with the same engine.
If nothing matches, run a fresh review. Changing the target clears the files.
No engine requests are made during file verification or export.

Studio can export from an earlier revision on either parent line. The
recipient must also have that revision in the active history. Independent
resolutions of one delivery can be exchanged even at equal history depths.

## 3.2 Offline transfer between reviewers

In Studio revision history, select the two revisions A and B already held by
the recipient and share their fingerprints. On the sending side select B
as a shared earlier ancestor, then export using the received file. The file
applies to that export only. Open changes and review conflicts as usual.
If the recipient lost an additional revision, export again from the same B
using Export changes. The original document stays untouched during preview.

## 3.1 Repeated offline review

After a merge, reviewers may keep editing either original branch. Deliver
the next delta from the shared parent or an earlier ancestor. Studio shows
the selected common revision, revision counts already applied and pending,
and the current conflicts. An exchange with multiple equally recent common
revisions stops for a choice. Changing the choice discards the old candidate.
Check tab ownership and preview freshness again after replacement approval.
A legacy merge missing a parent requires one shared backup before further
divergent exchanges. Checkpoint, delta and local storage formats stay at 3.0.

## 3.0 Preserve both sides of an offline review

Document sessions retain ordered parent IDs and adopted node identities.
Selecting a merged record must show both parents. Undo uses the local parent.
A user may explicitly open either revision. A migrated historical merge with
no recorded second parent shows + ? and never infers an identity from coordinates.
The default document backup is v3. Plain board export remains v1 and asks
before dropping saved document history. Keep all original files for rollback.
New document history is linked atomically under a separate v3 draft key.

## 2.9 Review and deliver a multi-source course revision

In Course lessons → Source tracking, open one course. Choose the matching
chapter for a single file, or select several linked v2 backups or v2
studies together. Batches match by document ID and start from the same
base. Inputs share a 96 MiB allowance and cannot exceed 12 files. A new
selection replaces any previous proposal. Duplicate documents, unrelated
history, missing assigned material or conflicting source bytes reject the
whole batch. No intermediate edition is downloaded. Inspecting another
chapter keeps a multi-source candidate. A single-source proposal is tied
to its selected chapter. Studio checks publication history again before
creating the update. If the recorded course history or its storage status
changes, reopen the base and check the sources again before delivery.

Review the revision list, changed chapters and positions, puzzle impact
and recorded assignments. Missing or temporary publication history is
marked unconfirmed. Verify and download changes pins the reviewed base
and target and replays the update before download. Closing the dialog
cancels the job. Keep the original course and authoring files. The editor,
old publications and submitted learner results remain unchanged.

## 2.8 Forecasted review requests and multi-board research

Each run snapshots available cache entries. Live answers from earlier
positions cannot displace later predicted hits in that run. Explicitly
clearing the cache still invalidates outstanding reuse.

In the Studio review planner, Check engine requests explicitly connects
to the local launcher and asks for its identity. Until verified, show a
range from zero through the selection's request cap. Once verified, show
new requests, reusable results, deferred positions and the maximum live
visits. This action issues no analysis queries. Changing selection, depth,
source, cache or connection discards the estimate. Starting a review
identifies the engine again and uses current cache contents. With reuse
enabled and a zero visit cap, verified answers can still be restored.

Current-record position search keeps recently used research indexes by
board and record generation. Limit retention to four boards, 100,000 nodes
and an estimated 96 MiB (128 KiB per entry plus 1,152 bytes per node).
The estimate is a policy weight, not a measured heap limit. The active
build, records, query results and the digest-based file library are separate.
Closing or replacing a board drops its entry. Ordinary edits continue to
use the SDK replay checks. Cache eviction only affects the next build.

## 2.7 Independent branch deletion and merge review

Local drafts → Revision history → Open changes enables the SDK's optional
independent deletion policy. Both trees must be pure prunings of their
common ancestor, with disjoint removed nodes and different affected parents.
Retained children must stay under the same parents in the same order. Edits
inside a removed branch (including raw SGF escape changes), ambiguous structures, or simultaneous pruning
under the same parent require a tree choice. Independent property edits on
surviving nodes still follow the usual three-way rules.

Expand Compare full text to read the common, local and incoming versions.
Game and child numbers in the UI start at one. Tree conflicts show whole SGF.
Choose every side, then Preview changes. Review added, removed and changed
nodes, properties, child order and selection relative to the local head.
The candidate is isolated until Apply merge and any required approval.
Changing a choice discards it. Cancel preview leaves the board unchanged.
Save a fresh v2 backup after adopting the result.

## 2.6 Opt-in local revision recovery

Local drafts → Autosave revision history for this record shares the same
bound document as v2 backup, revision restore and merge. It starts with the
current board if there is no document. The setting belongs to this board
and record generation. Switching tabs flushes the outgoing owner. Opening
another record starts with history autosave off. Restoring a linked draft
restores its setting. The global autosave switch always takes precedence.

Viewing history does not append an edit. With pending changes, use Save
changes to history before comparing. A successful autosave groups changes
since the last capture into one journal revision. This preserves document
branches, selection and redo, not the editor's transient keystroke stack.
History limits still apply. Confirming the opt-out writes the current
draft without the linked history on the next successful save. Keep a v2
download before opting out or clearing browser data.

The v1 IndexedDB database stores the bounded v2 checkpoint under an array
key in drafts. One revision-checked transaction writes the draft, link,
history and study changes. Local restore verifies the link, revision and
materialized checkpoint before replacement. On broken history, explicitly
choose Restore without revision history to recover the v1 draft. This choice
applies only to the failed revision and link. If either changes, retry
normal restore before choosing again. Removing
a draft also removes its history. Portable draft backups remain v1.

## 2.5 History costs and compact edits

In Local drafts, Preview changes v2 estimates the remaining revisions,
node-operation work and bytes after saving. The first preview binds the
current board as the origin. It does not append a revision. Negative values
are flagged with a warning and indicate the excess. An unchanged preview
and save share transaction and revision IDs. History and v2 export check
the editor and base revision again before committing.
If full, download the current board with the separate v1 backup control.
This does not reset history or include it in v1.

A single current-node comment or selection uses the existing operation
only if replay matches the editor checkpoint and stable node mapping.
Other edits still travel together as one capture. Storage, automatic
drafts, undo boundaries and the v2 wire format are unchanged.

## 2.4 Incremental position research and analysis

Studio keeps the last completed position index for the active record.
Annotation-only changes reuse matching boards. Changing a move or setup
replays affected descendants. Reordering variations updates paths and next
moves. Game results update continuation statistics. Changing boards or
importing a record clears the research owner.

Local drafts → Revision history → Reuse analysis A → B reads a Studio
review for A and downloads the compatible rows for B's selected line.
No new engine is started. Open the result on B and run the remaining
positions. A file is only created if some results match. Keep the original.
With verified session reuse enabled, cached rows do not spend the live
visit budget. Changing komi invalidates analysis even when the pattern
search board can be reused.

## 2.3 Course and assignment source tracking

In Course lessons → Source tracking, open a portable v2 course or a linked
v3 edition. Select a shared source to see its chapters, document revision
and matching assignment history. Download the source record for a legacy
source, edit it through Local drafts and bring back its v2 backup. Keep
that authoring backup for future updates. For authored editions use the
original journal. A publication does not contain the author's full history.

Review the affected chapters before downloading the linked edition,
a standalone editable course or a BANORD2 update. Apply an update through
Course updates with the matching base. For another round, select the new
linked edition as the base. The current editor draft is left alone.
Downloads do not republish assignments or change submitted results.
The assignment ID stays fixed while publication scope includes the edition.
Only matching supplied or local publication records are reported.

## 2.2 Offline document changes

Exchange edits between copies of the same v2 document. In Studio, open
Local drafts → Revision history, choose an earlier ancestor as B and export
B → ●. Share the initial v2 backup before editing. Importing the same SGF
independently creates unrelated documents. On the recipient board, open
the changes from Revision history. Choose a side for every conflict, preview, apply,
approve any dirty-board replacement and download a new v2 backup.
Closing or changing boards cancels the preview. A delta can include private
comments, intermediate edits and whole record captures, including baseline
SGF. Only share it with trusted recipients.

Compatible linear updates retain their original history. Divergent edits
produce one undoable local revision. The structural choice applies to the
whole variation tree. Property decisions on shared nodes remain separate.
This workflow covers record edits only. Course packages and study attachments
continue to use their existing formats.

## 2.1 Persistent revision history

Local drafts → Revision history lists all recorded branches. Since 2.6,
pending manual changes require explicit capture or enabled history autosave. A and B select endpoints.
The preview shows additions, deletions, changed SGF properties, ordered child
IDs and the selected node. Restore revision B uses the normal board replacement
and dirty-state approval flow. The previous head stays in the journal.
Download a v2 backup to persist the result. Default autosave and SGF exports
do not store the journal. A first capture starts history at the current board.
History is scoped to the owning board and invalidated by replacement.

## 2.0 Document sessions

A document owns persistent game and node references, a revision head and
a bounded journal. All operations in one transaction publish together or
leave the head unchanged. Undo moves one transaction. A deleted reference
resolves only on a revision that contains the node. No identity is written
into SGF. Studio offers an explicit v2 record backup in Local drafts and
opens it through Open backup. Manual editor changes are captured together
at the next v2 backup. Existing automatic drafts remain independent.
Study v2 and course v3 are available through SDK and CLI conversion.

- Status: M1-M4 implementation/local exit evidence complete in the declared coverage;
  see the [delivery audit](../engineering/10-delivery-audit.md)
- Technical owner: `0disoft` (solo maintainer)
- Delivery sequence: [Roadmap](01-roadmap.md)
- Architecture decisions: [ADR index](../adr/README.md)

## Outcome

Banora is a modular Go SDK for embeddable boards, SGF viewers/editors, puzzles,
teaching tools, and analysis interfaces. A consumer can start with a complete
viewer or compose lower-level modules without adopting an application framework.

## First Consumer and Initial Workflow

Banora Studio is the initial reference consumer at `examples/studio` in this
repository. Public demo hosting remains a separate action. The initial
layout consists of the board, move controls, a variation tree, and a comments panel.
Variation rows show the position's move number alongside the move or annotation label,
using branch-local counts (including passes) and SGF `MN` overrides. Setup/comment-only
nodes retain their position's number rather than counting as moves. Studio and the
common Viewer indent all sibling paths equally below a fork. Single-child
continuations keep that indentation; nested forks add another level. Focused rows
reserve the same disclosure gutter even when no arrow is shown. Right/down arrows
share a fixed icon box and visual center. Linear moves
stay aligned with their branch and never shift left when the arrow disappears.
Studio keeps fork rows visible but folds unselected continuations. Selecting a branch, including
through playback/keyboard navigation, unfolds that path up to subsequent forks;
returning before a fork folds its continuations again. Transient A/B hints mark
distinct empty child move intersections at the current fork. Activating a hint
navigates to the existing node without editing the record. Passes and annotation
nodes remain selectable through the tree. Hints follow board transforms/crops and
are excluded from diagram exports. Setup, shape and ink tools hide the hints. Common
Viewer consumers can opt into this behavior with `variationMode: 'focused'`;
its default remains the complete bounded outline. Standalone boards expose
`variationHints` as an opt-in presentation option. Studio reuses
existing tree rows when only the selected position changes within the
same immutable record/game and current window. Outlines contain at most 500 rows
and recenter around a selection outside the window. Record/game/language changes
refresh labels and metadata; retained rows preserve keyboard focus and final page
disposal releases cached rows.
Within a record generation, edits that leave the visible row presentation unchanged
also retain the outline elements. Updating a nonblank comment without changing its
presence indicator does not rebuild hundreds of rows per keystroke. One display
model defines both row output and cache invalidation, including the selected
row, move assessments, setup captions and branch disclosure state. Record replacement,
game and language changes invalidate the presentation cache.
The common Viewer likewise retains its bounded outline within the current window,
updating only selection until a window shift is needed. Its rendered row
model also drives cache comparison: changing nonblank comment text without
changing its presence icon retains the rows, while edited captions, move
numbers, assessments and fork disclosure states update. Record generations,
games and Viewer language/message/option updates invalidate the cache. Disposal
releases cached rows and records; a borrowed controller remains host-owned.
Studio variation rows offer a right-click menu (also Shift+F10 / Context Menu)
to delete the targeted node and its descendants after confirmation. Root nodes
cannot be deleted. Sibling paths remain intact; selection stays on its existing
path unless that path is removed, in which case it returns to the target's parent.
Undo/Redo restores/removes the subtree as one edit. Menu and confirmation targets
are scoped to the current immutable record and workspace generation so a stale
action cannot remove a similarly named node in another board or imported record.
Studio setup-point tools ignore clicks where the requested placement already
matches the board, avoiding empty edits/children and preserving Undo history.
An identical plain one-point setup child is reused by navigation rather than
duplicated; children with authored comments, titles or other properties are not
merged or replaced.
Actual setup changes after a move remain separate SGF nodes; consecutive changes
on that setup node reuse it. Non-move setup rows show localized black/white
placement, stone removal (with a coordinate for a single point), or mixed setup
change captions instead of Annotation. Authored `N` titles keep priority. This
does not change the SDK's explicit setup/repetition-reset semantics.
Studio and the common Viewer mark rows with nonblank SGF `C` comments using a small speech
bubble, a localized tooltip and an accessible description. Editing, clearing and
Undo/Redo update the indicator without copying comment text into the row label.
Studio's Good move / Bad move tools apply SGF `TE[1]` / `BM[1]` to a clicked
recorded stone or immediate fork candidate, preserving the selected position.
Target lookup reads the current immutable snapshot's SGF nodes without inspecting
ancestor board states. An immediate child at the clicked point takes priority;
otherwise the latest selected-path move at that point matching the visible stone's
color is used. Empty points and setup-only stones without such a move have no target.
Erase marker removes an existing move assessment before point markup. Assessments
are mutually exclusive with `TE`, `BM`, `DO`, and `IT`; clearing removes these
move annotations. Imported emphasis values remain intact until explicitly edited.
Studio and common Viewer rows show a check/cross circle with localized tooltip and
accessible description beside any comment indicator. Undo/Redo and SGF export/
import retain assessments. This is manual authoring, not engine evaluation.
The controller exposes `setMoveAssessment(value, nodeId?)`, and automation accepts
`{ op: 'move-assessment', value: 'good' | 'bad' | null, target?: locator }`.
Studio offers one always-visible Small / Default / Large / Custom dropdown. Default
uses the available viewport height and board container width, capped at 789px;
Small and Large use 85% / 115% of that size, constrained by the container.
The edges and four corners have transparent resize targets with directional mouse
cursors, without overlay icons. The bottom-right target remains keyboard-accessible,
with 10px arrow steps (50px with Shift) and Escape cancellation. Direct resizing
selects Custom; choosing Custom explicitly holds the current width. Custom width
remains in the current session; selecting a preset clears it. Only preset choices
persist as preferences.
This scales the rendered board without changing SGF dimensions, selection, rules
or editing history. The versioned local size preference falls back to Default
when invalid or unavailable; valid legacy values migrate safely.

A localized fullscreen icon beside the board menu requests native, whole-page
fullscreen from a user gesture, retaining the sidebar, tabs and all board controls.
It switches to an exit icon while active; clicking again or the browser's Escape
action exits. Native fullscreen-change events synchronize the icon and accessible
pressed state, including external exit. Unsupported/permission-denied environments
retain normal editing. Fullscreen is not persisted and changes no record state.

1. Open a local SGF by drag-and-drop/file selection, or choose a bundled example.
2. Move through the record and inspect comments and existing variations.
3. Return to an earlier position and play a different move to create a continuation.
4. Add or edit comments and labels/shape markers on the selected node.
5. Download an SGF and reopen it with the supported changes preserved.

Studio also authors manual life-and-death exercises through **Create puzzle**
in either board menu. The selected position supplies the start and descendants
supply answer moves. Authors explicitly select correct/incorrect endings and
automatic opponent replies, may exclude branches and add feedback/hints, and
can try the exercise before downloading the existing `banora.puzzle/v1` JSON.
This does not objectively adjudicate life/death or change the original SGF.
The twelve-locale dialog retains authored text and trial state across language
changes; source changes revoke it. Closing discards its non-autosaved draft.
See [Studio puzzle authoring](../sdk/studio-puzzles.md) for limits and ownership.

The Studio UI uses public SDK package exports exclusively. It must not import
internal source files or require demo-only SDK hooks. A second, minimal read-only
embedding example verifies that the API also fits simpler consumers. Accounts,
cloud storage and AI analysis are not part of Studio's initial workflow.

Studio, the common Viewer and position comparison support English, Chinese, Hindi,
Spanish, French, Russian, Indonesian, Japanese, Vietnamese, Korean, Thai and Malay.
SDK locale
selection is explicit, preserves record state and never translates authored SGF text.
Studio variation pass captions use the SDK locale template for both empty and
legacy `tt` passes, preserving SGF move-number overrides and the authored encoding.
Missing komi is a localized presentation label; it never inserts a default `KM`
property into the record.
The controller exposes typed, atomic, undoable game-information patches for player
names, game name, FF4 date, komi and result on the current game root. Unspecified
authored properties and other games remain untouched; unknown SGF properties and
raw values survive export/reopen/checkpoints. When the current canonical export
has been validated, game-information patches validate the game root and the exact
collection byte limit before committing. Unverified exports and failed root
validation use full candidate validation. Missing/removed komi remains absent.
Studio's game-information dialog edits these six fields through the public API.
Only fields changed from the opening snapshot are submitted; invalid input leaves
the entire edit unapplied. Cancel/Escape and a changed record, game, tab or selected
node revoke the form. Labels support all twelve locales without translating inputs.
Studio also opts in to explicit scoring-result persistence. Its confirmation shows
the existing RE, proposed RE, used komi and manual-status/pass warnings. Only RE is
patched as one Undo unit; komi, live rules, dead/seki marks and other games stay
unchanged. Cancel/Escape, source edits/navigation/replacement, tab/game changes and
recalculated previews revoke approval. Draws save as RE[0]; finite fractional scores
use ordinary SGF decimal notation. Default scoring consumers remain preview-only;
opening or changing a preview never writes a result or establishes player agreement.
Studio and the common Viewer keep variation outlines bounded to 500 rows. A
selection beyond the initial prefix opens a nearby window with continuation and
fork choices rather than appending an isolated selected row. Navigation within
the current window reuses rows. Window shifts preserve global depth/indentation,
move-number overrides, focused folding, authored text and export/Undo behavior;
the localized limit notice describes nearby rows, not the first 500 nodes.
Comparison follows Studio language changes while open, translating pane labels,
node captions, counts, empty-comment fallbacks, limits and accessibility labels.
Move captions use board coordinates rather than SGF point codes or internal IDs.
Difference summaries use concise counts and + / − / ↔ legends. Locale changes
preserve pinned positions, the main cursor, Undo history and authored text.

Studio prioritizes controls and record content over introductory or promotional
copy. File actions sit in a compact 60px desktop header directly above the workspace;
on narrow screens the header wraps with reduced vertical padding.
Keyboard guidance is available
through localized tooltips rather than persistent paragraphs; texture help lists
only accepted formats and size limits. The idle status is empty. Transient action
feedback, including rejected moves and file/export messages, disappears three
seconds after the latest notice. Rejections and import, share, scoring, texture and
file failures use human explanations in all twelve languages; machine codes and
arbitrary exception text do not appear as ordinary action feedback. These messages
follow a language switch while visible. A newer notice restarts its timer, language
changes do not extend it or revive expired feedback, and disposal clears pending
timers. The separate unsaved-record indicator and unsaved-change confirmations
remain visible while relevant. Sharing includes
a concise link-access notice. Korean, Chinese, Japanese, Hindi and Thai Studio UI
prioritize self-hosted Noto Sans KR, SC, JP, Devanagari and Thai respectively for
all text, including Latin text and numbers, controls and dialog headings. English,
Spanish, French, Indonesian and Malay use Noto Sans. Vietnamese uses Be Vietnam
Pro and Russian uses PT Sans. KR,
Devanagari and Thai remain available as fallbacks for multilingual language names,
followed by system fonts. Language switches update the font
without reloading. Base text uses weight 400, ordinary buttons 500 and headings
600; Vietnamese loads real 400/500/600/700 faces and Russian uses real 400/700
faces with bold buttons and headings. Selected states retain their emphasis.
Unicode subsets load as needed from
the same origin and apply only to Studio; SDK consumers choose their own fonts.
Authored SGF text, the Latin wordmark and exported diagram fonts remain unchanged.
Sharing controls report clipboard completion or failure only for the latest copy
request, provided no newer link creation or import has superseded its feedback.
Clipboard writes use the exact displayed link and leave the record unchanged.
Default UI text sizes in Studio, the shared widgets and examples are increased by
one CSS pixel across desktop and mobile tiers. Root-relative sizes retain the
browser's root font preference, with a one-pixel addition rather than proportional
page scaling. SVG coordinates, stone numbers and diagram labels retain their
board-space sizing so they continue to scale with the board.

Single-select dropdowns in Studio, shared widgets and examples place their chevron
12px inside the trailing edge and reserve 32px of trailing padding for the label.
They remain native controls, with system appearance restored in forced-colors mode.
SDK styles are scoped to owned widgets; host dropdowns and listboxes are unaffected.

Studio's board and application header menus share a viewport-bounded nonmodal
popover. Its compact desktop home has two aligned columns: six direct actions
(record/edit, search, comparison, scoring, sharing and local drafts) on the left,
and editable board theme, stone-image access, animation/duration and touch settings
on the right. Help and All settings sit in a separated footer. There is no
separate launcher page for each small setting. At narrow widths the columns stack
with bounded vertical scrolling. Record/edit combines collection information and
editing tools; All settings combines appearance, rotation, stone-image uploads,
animation, touch and saved-preference reset. SVG/PNG remain in the visible rail.
The combined destinations use titled sections with consistent row spacing:
record/edit separates record information, editing tools and next-player actions;
All settings separates view, stone images, animation, touch and saved settings.
The detailed stone-image uploads are initially folded behind a native disclosure
so ordinary display settings remain compact; the direct Change action still opens
the image controls immediately.
The reset action is visually distinct, while existing controls retain their
original handlers and per-field preference ownership.
Existing controls are borrowed temporarily and restored on Back, outside click,
Escape or close; values, handlers and record history are shared. Help's action
search opens the consolidated destination or focuses an inline setting directly.
Comparison/scoring open on selection without resetting an already-open session.
The menu follows all twelve Studio languages and restores keyboard focus on close.
Escape also returns to the menu trigger when the final Undo disables its focused
button and the browser moves focus to the document body. An independently focused
dialog or outside control retains ownership of its keyboard interaction.

Studio uses Saylo Core 2 for its twelve local UI catalogs, page title and
dynamic status messages. The English source keys bind only owned text and
attributes. Filenames and other values enter messages as literal arguments.
Authored SGF data stays outside translation. Switching languages uses bundled
catalogs and never fetches remote translations. The SDK retains its own
locale API. The puzzle editor uses keyed Saylo messages in all twelve languages.
Course, class, study, selection, KataGo, search, training and review controls
use keyed translations in all twelve languages. English ships in the initial
Studio bundle. Load other languages on demand from the same deployment and
keep the last successful selection if loading fails. Studio embeds the selected
lesson messages when publishing, previewing or generating a supplement.
Learners can use the downloaded HTML without fetching a language pack.

Studio restores language, display size/theme, move-number visibility, rotation/
reflection, touch mode/magnifier, animation enablement/duration, playback interval
and autosave from validated per-field local preferences. Each interaction writes
only its field; open tabs keep independent session values. **All settings → Reset
saved settings** restores browser-language/default presentation and pauses playback
without changing SGF, selection, Undo, dirty/export baseline, drafts or unrelated
storage. Corrupt/future settings remain untouched until that explicit reset;
unavailable storage leaves session controls usable. An unreadable/invalid autosave
preference starts off. [ADR 0018](../adr/0018-versioned-studio-preferences.md) owns
the bounded format and legacy migration; the SDK persists no preferences.
Its bounds follow the visual viewport, including pinch zoom, panning and on-screen
keyboard resizing, rather than assuming the layout viewport remains fully visible.

Studio control separators leave clearance on both sides: 16px on desktop and
14px on narrow screens. Board, playback and workspace boundaries add the missing
clearance before their separator; consecutive control rows use their existing
padding without doubling the gap. Hidden rows leave no empty spacing.
Navigation controls wrap inside the available width instead of expanding the
mobile workspace beyond the viewport.

## Capability Scope

| Area                      | Capability                                                                                                      | First milestone |
| ------------------------- | --------------------------------------------------------------------------------------------------------------- | --------------- |
| Board                     | 9x9, 13x13, 19x19 and configurable dimensions; coordinates and cropped views                                    | M1              |
| Presentation              | SVG, flat/wood themes, CSS variables, letters, shapes, move numbers                                             | M1              |
| Input                     | Pointer/touch/keyboard input, placement preview, responsive layout                                              | M1              |
| Rules                     | Captures, suicide policy, simple ko, pass, komi/handicap configuration, history                                 | M1              |
| Records                   | SGF import/export, metadata, comments, setup stones, branches and navigation                                    | M1              |
| Viewer / Studio           | Navigation controls, variation tree, comments panel, player information, local/example loading and SGF download | M1              |
| Basic editing             | Create a continuation, edit comments, add/remove labels and shape markers                                       | M1              |
| Integration               | Framework-independent API, selective ESM imports, Studio and read-only public-package consumers                 | M1              |
| Additional integrations   | Official optional React, Vue, and Svelte adapters/examples and browser script build                             | M2              |
| Advanced presentation     | Rotation/reflection, custom stone textures, placement animation                                                 | M2              |
| Extended editing/teaching | Branch removal/reorganization, free setup, lines, arrows, pen annotations                                       | M2              |
| Mobile placement          | Magnified aim, drag-and-release selection, optional confirmation                                                | M2              |
| Comparison                | Side-by-side variations and changed-stone highlighting                                                          | M2              |
| Sharing/export            | Position/node links, static diagrams, PNG and SVG output                                                        | M2              |
| Rule profiles             | Explicit superko semantics and documented named profiles                                                        | M3              |
| Scoring                   | Manual dead stones; territory/area, prisoners, komi and relevant rule adjustments                               | M3              |
| Puzzles                   | Authored answer branches, scripted responses, hints, restart and answer events                                  | M3              |
| Analysis display          | Candidate moves, win probability, score/move loss, principal variations and ownership                           | M4              |
| Analysis integration      | External provider adapters, including a KataGo JSON integration                                                 | M4              |

Milestones describe delivery sequence; exact implemented coverage is owned by the
current API/compatibility evidence. Komi configuration alone does not imply a
complete scoring system. A puzzle response follows an authored tree; arbitrary
AI responses belong to a separate integration.

## State and Rules Contract

Studio prepares distant tree selections, search jumps and last-node moves
cooperatively. Cancelling a pending jump preserves the visible selection.
A tab change or close revokes that tab's navigation work. Synchronous SDK
navigation remains available. Position preparation and editing share the
existing immutable record and the same bounded replay cache.

Record consumers support opt-in timed forward replay at 0.5 through 5 seconds per
recorded node. Replay never creates stones/moves, stops at the end and pauses on
manual navigation, edits or record replacement. Shared navigation shortcuts must
preserve editable-field behavior and the board's existing cursor/ink keyboard
controls. See the [playback contract](../sdk/playback.md).

Agents can operate on records and inspect external snapshots through a DOM-free,
versioned JSON request/response boundary and an optional terminal executable.
The [automation decision](../adr/0013-machine-readable-terminal-automation.md)
requires command discovery, checked logical inputs, bounded isolated batches and
structured failures; it adds no automatic control over another application's state.

Headless whole-record literal search traverses all games/variations independently
of visible tree limits and returns paginated matches with portable targets. The
controller supports immutable comment-change previews, guarded atomic application
and one-step Undo across multiple selected nodes. Content changes invalidate a
preview; browsing preserves it and application keeps the current cursor/export
baseline. Bounds and ownership are specified in
[ADR 0019](../adr/0019-record-search-and-atomic-comment-batches.md). SDK methods
and terminal commands are implemented. Terminal operations expose portable targets,
preview-only comment diffs and optional exact-source conditions for cross-request
review. Studio exposes Search record above the board and through its quick menu.
Search all record text or comments, navigate a result, or select up to 256 positions
across pages. Preview a common replacement comment before applying it as one Undo
unit; an empty replacement clears selected comments. Closing/cancelling or source
changes discard approval while retaining typed text. Imports clear old selection.
Search and preview text stays local to the current session; authored text is never
interpreted as markup or translated with the interface. Paginated results and
before/after diffs scroll independently of the modal's controls.
Within one immutable record and search criterion, paging and page-size changes
reuse a bounded search session. Only the requested page builds portable locators.
Changing records, including by edit or Undo, or switching tabs invalidates the
previous results and navigation actions. Studio shows provisional match and
visited-node counts during long searches. Cancel stops the scan. Previous match
and Next match (Shift+F3 and F3) move focus across pages. Go to position
navigates to the focused hit. Search terms remain in memory for reuse.

Hosts may keep rules, records and revisions in an external server/native engine.
The additive [controlled-board decision](../adr/0012-host-controlled-board-and-presentation-boundary.md)
defines a plain snapshot/intention integration without requiring a Banora record
controller, SGF conversion or a selected transport. The host remains authoritative;
display primitives and input handling are shared with the existing record boards.
The contracts below describe Banora-managed records, not a requirement to migrate
an external application's rules or persistence into the SDK.

- One authoritative state transition path handles moves, setup, pass, history,
  and branch navigation. Renderers and framework adapters never implement rules.
- Invalid actions return a structured reason and leave the active state unchanged.
- Rule profiles state exact capture, suicide, repetition, handicap, and scoring
  behavior. A familiar rule-system name must not imply unsupported edge cases.
- Coordinate transforms affect presentation only; logical coordinates stay stable.
  Public coordinates are zero-based `{ x, y }` from the top-left, and colors are
  `'black'` / `'white'`.
- Browser and server cores produce equivalent results for the same action history.
- One controller owns the active record, selected node and edit history. Consumers
  send commands and receive read-only state/change events. Disposing a view releases
  its resources while preserving an externally supplied controller.

## Editing History and Unsaved Changes

Studio uses the Atelier workspace with a pine header, a pale writing surface,
left-side record metadata, variations and comment editor, a toolbar beside the
board, and a compact playback dock. Save status sits beside the SGF actions.
The current turn, capture counts, dimensions and komi remain visible with the
players. The variation list keeps its selected row in view across resizes.
Analysis estimates and request counts remain visible when plan settings are closed.
Advanced controls are available through both
the header and board menus; each control has one DOM owner and is temporarily
borrowed into the active menu. Menus return controls and focus to their original
locations. Narrow screens place the board first and the record panels below it.
This is consumer presentation, not a required SDK skin or framework dependency.
Studio embeds validated raster stone tiles through the public texture API and
uses wood grain as display decoration. Standalone image exports retain an opaque
SDK board and embedded stones. Materials are excluded from record/share data.
Modal dialogs own their body-level surface independently of borrowed controls;
moving or hiding a menu cannot hide an active recovery, search, or help dialog.
Search, Local drafts and Help entries close the popover and launch their existing
dialogs directly, without a second launcher screen. Closing returns focus to the
invoking header/board menu unless a dialog action intentionally navigates elsewhere.
Comparison and scoring entries reveal their working controls immediately; reopening
retains an active comparison/scoring session instead of restarting it. Help retains
the example links in its own dialog. Settings groups continue to borrow one set of
existing controls, preserving listener, history and state ownership.

Studio starts with an empty 19 × 19 board. A vertical workspace rail to the right
of the board selects
19, 13 or 9 lines for a new board; this is distinct from the Small / Default /
Large display-size preference. New board adds and activates an internal tab
without replacing another record or requesting its discard. Each tab retains
its actual SDK controller, selected node, comments, Undo/Redo and export baseline.
Opening an SGF, example, shared record, backup or saved draft captures the active
tab before reading or requesting approval. Switching tabs, including switching
away and back, closing the source tab, or replacing its record cancels the pending
operation. A late approval cannot export or discard work in either tab. The new
filename is published with the replacement record, and SGF collection selection
remains within that tab.
Studio prepares a controller-owned immutable import before replacement approval
and applies that exact preview afterward without decoding/parsing the input again.
Approval freshness, issuing-controller/generation checks and custom SGF limits
remain enforced. Cancelled preparation does not replace or mark the record saved.
Local files from 128 KiB through 5 MiB use the SDK's worker when the browser can
run it. Studio shows indeterminate progress with a Cancel button and keeps the
current record available during preparation. New file selections and edits to
the source record cancel the pending import. Smaller files, samples and shared
records keep the synchronous parser flow.
Tab titles use authored game names or localized defaults, with an unsaved indicator.
An empty authored game name falls back to the filename, matching the main heading.
Move navigation and comment edits reuse existing tab elements when titles, dirty
indicators, dimensions and selection are unchanged; language changes still refresh
all tab labels and accessible close names.

Tabs support mouse selection and Up/Down/Left/Right/Home/End keyboard navigation without
triggering record playback shortcuts. A switch pauses playback and invalidates
pending imports/search previews and position comparison. Closing a dirty tab
requires Export / Discard / Cancel; closing the last tab creates a fresh 19-line
board. The browser exit guard includes inactive dirty tabs. Up to 20 boards may
remain open; no work is silently evicted. The stable controller facade retains
the SDK prototype but owns no tab controller, so closing the initial tab releases
its record/history references just like closing subsequent tabs. These in-memory sessions are not restored
automatically on reload. Local draft autosave flushes outgoing sessions and keeps
independent, revision-checked owners, including rapid switches with queued writes.
Workspace change observers run before controller-state observers. A synchronous exception in
one notification cannot suppress later observers or autosave; only a fixed channel
label is logged, without the thrown value. A failed immediate subscription removes
its registration and rethrows the original value. Notifications skip observers
removed before their turn and stop after disposal. These rules also cover rename
and close notifications; outgoing-session preparation hooks retain their existing
fail-fast behavior and order.
Reentrant controller-state publications drain synchronously without nesting their
batches. A nested switch supersedes the remaining stale batch; later observers
receive the current board after workspace-change observers. The source's initial
subscription only captures state: its unsubscribe handle is installed before
publishing, so a switch from an observer cannot overwrite the new tab's handle
or let an inactive controller change the active draft owner or generation.
Studio ties pending SGF opens, restores, selected-position analysis and exports
to the originating tab activation and record revision. Switching tabs invalidates
that work, including when the user returns to the same tab. Closing the active tab
uses the same boundary. Closing an inactive clean tab leaves the active tab's
work running. A dirty tab is selected for its close approval. Navigation within
an unchanged record keeps its task ownership.
Record edits and replacements invalidate pending results. A newer replacement
request cancels the previous one, including between SGF and draft recovery.
Where browser APIs cannot cancel a file read or image encoding, Studio ignores
the late result and its error. Only an owned completion may replace a record,
publish analysis rows, start a download or update its status. A connected local
KataGo session can still be reused across tabs after its previous queries are
terminated.
Below 1001px tabs run horizontally above the board. At 700px or less,
creation, display size and diagram controls follow playback.
SVG and PNG export buttons stay visible together on one row in the workspace rail,
after display sizing. Compact format labels retain localized
save-action tooltips and accessible names. The View menu sticky heading uses the
menu surface color.

DOM-free `renderDiagramSvg` also exports one selected record state, rules Position
or controlled BoardSnapshot as standalone SVG in Node/SSR. It shares static vector
primitives with the mounted renderer, preserves annotations and optional move
numbers, and owns bounded/escaped output without a DOM shim or external assets.
Crop, rotation/reflection, visibility and dimming retain the geometry/controlled
contracts. Batch page splitting, numbering resets and replay footnotes are not
implemented by this one-position API. See [diagrams](../sdk/diagrams.md).

The optional CLI exposes `diagram --input SGF` or `diagram --state JSON`, with
bounded options JSON, game/child-path selection and mainline-end defaults. It
returns one JSON response containing either SVG or an atomically saved output
path, preserves every input file and disposes its temporary record controller.
Existing CLI commands do not require the new optional SDK diagram capability.

Studio search can turn up to 32 distinct selected positions into A4 SVGs
in selection order. The book includes a downloadable position manifest,
captions, a move-number range and optional authored puzzle JSON. Opening a
diagram or saving it does not edit the SGF. The headless SDK and
`banora diagram-book` use the same renderer. See [diagram books](../sdk/diagrams.md#diagram-books).

The same selection can start a comparison batch in Studio. At most two
positions run at once there. Each row shows its current status, Black win
probability, Black score lead and visits when available. The local KataGo
launcher serves Studio and connects its batches to the user's engine over a
same-origin loopback WebSocket. The regular static Studio retains the manual
JSON Lines option. Closing Search, switching tabs or replacing the record
cancels pending work and clears the comparison. Disconnecting closes the
browser connection and stops its KataGo process.
The launcher supports named engine profiles, with an explicit four-visit
preflight before opening Studio. File paths stay with the launcher. Both
Batch analysis and Review game show the profile name and use the same
position diagnosis and recovery guidance.
See [running Studio with local KataGo](../../examples/katago-cli/README.md#run-studio-with-local-katago).
See [selected-position analysis](../sdk/analysis.md#selected-position-analysis).

In **Review game**, **Analysis budget and selection** shows the conditions
and request estimate directly. Choose
32 or 256 visits for a new review. Filter by the inclusive timeline numbers
(starting at #1), side to play or an ordered comma-separated list. A visit
cap applies to each run. The estimate shows scheduled positions, requested
visits, deferred positions and cache counts. Retry keeps completed rows.
After a 32-visit pass, prepare a separate 256-visit review for mistakes
meeting the loss threshold, then check the selection and run it. Switch
between passes during the session. Each has its own export and autosave.
Selection controls and the pairing are not persisted. Verify the selection
again when resuming a saved job.

Optional reuse is local to the Studio session. Clear the cache in the same
panel. Reloading also discards it. Selected results report source and actual
visits. The launcher connection and identity check are still required.

**Review game** in the Studio menu opens a separate, nonmodal review of the
active game's selected variation. Review follows the path from the root to the
selected node, then takes first children to the branch end. The timeline covers
the root, moves and setup changes up to the 512-position limit. Analysis runs
at most two requests at a time and reports position counts as results arrive.
Black win probability and score lead are charted separately. Setup boundaries
and unsupported positions interrupt the graphs. The mistakes list uses the
played move's loss from the preceding position. Filter it by player and
minimum points lost. Missing candidates report unavailable loss. Selecting a
mistake opens the preceding SGF position and its candidates. The two
graphs move beside the board with the played and recommended moves,
or below the board on narrow displays. A recommended
principal variation can seed an ungraded draft in the puzzle author.
Practice the filtered mistakes in descending loss order on an isolated board.
Show the saved recommendation after a legal trial or pass. Allow retries and
skip previously revealed positions on request. Only scored mistakes with
a recommendation qualify. Completion is local to the current review.
Select several scored mistakes to queue practice drafts. Each proposed answer
and scripted reply needs approval in the existing editor. Add the approved
drafts together to the current study, within its puzzle and file limits.
The queue shows positions already added and belongs to the live review and
its tab. Approved puzzles use the ordinary study and offline course formats.

### Personal training across reviews

Use **Personal training** in the Review game header to open and focus the
training section. The current position and saved exercises appear side by side
on wide screens. Select a positive-loss position
with an identified engine, including a move with a verified restricted
estimate. Compare the SGF coordinates, loss, visits and black lead of
the analyzed candidates. Choosing a line length does not approve an answer. Choose at least one answer explicitly. The
default is one move. Approving a longer displayed principal variation
also approves its scripted opponent replies. The recorded move is graded
incorrect only when the separate option is selected. A move cannot be
both correct and incorrect. Other legal moves remain unlisted.

Save a tagged mistake to retain the approved tree, played move, analysis
identity, limits, loss and a snapshot of the **entire SGF**, including
other games and comments. The browser-local IndexedDB database
`banora.studio.personal-training` stores up to 128 items and 32 MiB
of unique SGF snapshots. Repeated mistakes keep the first approval. For explicit edits,
reopen the same source position and matching analysis evidence. Compare
approved lines, replies and incorrect grading before applying. A tag-only
edit preserves progress. A grading change requires a personal backup of
the previous item and confirmation before starting with fresh progress.
Deletion removes its history and releases its source reference.
This storage is independent of workspace autosave and course progress.

Sort by due date, loss, latest failure or tag. Practice uses a separate
puzzle board and records only the first terminal answer per opening.
Independent solves advance the next review by 3, 7, 14 and then 30 days.
An explicit incorrect answer resets the streak and is due immediately.
Open source navigates to the saved position if the active SGF matches.
A different SGF with the same filename shows a mismatch warning. Opening
a saved copy follows Studio's usual replacement approval. Studio does
not watch files on disk. The training list is local to this browser
and is not included in course, review or SGF exports. Only explicitly
selected teaching puzzles can be attached to a study. Only personal
training backups transfer the approval evidence and practice history.

### Review measurements and recovery

For unavailable losses, show whether the recorded move is absent from the
candidates, the analysis is incomplete, or the position is unsupported.
With the original local KataGo engine, remeasure a selected missing move
and its reference candidate at the preceding position. Each search uses a
maximum of 64 visits. Show their difference as a separate estimate and
offer a separate file tied to the source review and engine settings.

Cancel keeps completed results. Retry requests unfinished or failed positions.
Users can download a separate review JSON file when the launcher can identify
the engine, model and configuration. Reopening it validates the branch and
analysis contexts before replacing the displayed review. Viewing completed
results works offline. Resuming requires the same engine provenance and request
limits. Annotations can change without invalidating a matching saved review.
With autosave enabled, the browser keeps up to four local reviews with their
own source checkpoints. A job fixes the branch, rules, komi, search budget and
engine provenance. Saving appends completed or skipped positions under that
job's revision. **Restore local review** opens the selected review paused and asks for the existing
record replacement approval if the active board has unsaved edits. Switching,
closing, and changing the source record revoke the active Studio tasks. Use
**Test local KataGo** to check the current position with a small live request.
See [game review](../sdk/analysis.md#game-review).

The terminal can review an ordered manifest of SGF files using local KataGo.
It uses the same readiness query and engine file identity checks as the
Studio launcher. Each job selects its record branch and analysis budget,
owns an atomic checkpoint and produces a Studio-readable review archive on
success. Resume reuses completed positions for the same source bytes and
engine settings. A failed or interrupted job preserves earlier successful
archives. See [resumable terminal batches](../sdk/analysis.md#resumable-terminal-batches).

**Study project** in the Studio menu organizes the active board's selected
positions, authored puzzles and an optional saved review. Add the current
position in Study project or add the selected position from Review game.
Each position can open the existing puzzle author at its exact SGF node.
Authors explicitly set outcomes, explanations and opponent responses before
attaching a puzzle. Positions and puzzles can be reordered independently.

Download project preserves the current checkpoint, including the selected
variation and the SGF export baseline. A later project open validates the
checkpoint, positions, puzzles and review before asking for approval to
replace a dirty board. Project work follows the initiating tab. To use a
previous local draft, restore it through Local drafts, then download a
project from the restored board. Each project has its own local JSON file.
Studio uses browser workers where available for project validation,
checkpoint preparation and teaching file generation. The initiating
tab's ownership still governs approval, adoption and download availability.
Project open uses the same validated checkpoint for attachment checks and
the replacement preview. In addition to portable project downloads, enabled
autosave stores the current study with the corresponding record checkpoint.
Local drafts can restore the study title, ordered positions and captions,
authored puzzles and saved review. The existing revision check covers both
the checkpoint and the separately stored attachments.

Publish materials makes A4 diagram pages and a JSON bundle available for
download. The separately downloadable embed data uses the existing Viewer
and Puzzle View APIs. The CLI uses the same exporter. See the
[project and materials formats](../sdk/study-project.md).

**Course lessons** groups existing study projects into ordered chapters. The
teacher can add the current study or open study files, pick positions and puzzles,
reorder chapters, recover each original project, and download a course bundle.
References bind to the exact validated study source. After replacing a source,
the teacher can reselect previously chosen puzzles with unchanged grading.
The teacher chooses diagrams and changed puzzles again. The read-only edition
comparison shows changed chapter references, affected published assignments,
and position, caption, comment and grading differences. Unresolved mappings
require reselection. Studio saves publication references separately from drafts
and can import or export a publication history sidecar. Draft edits or closing
the editor clear the comparison. Course files have chapter and aggregate size limits.

With autosave enabled, Studio keeps up to 20 named course drafts per browser
origin. The selector reads metadata alone after migration. Each draft has its
own revision and refers to exact study Blobs shared by digest. Small edits update
metadata without reading or rewriting the study Blobs. Deleting the last library
reference also removes its shared Blob in the same transaction. Studio preserves
the previous single-slot keys when it migrates that draft. A competing writer can
download its own course, restore the current copy or explicitly replace it.
Recovery verifies all sources before updating the course editor.

The offline lesson download contains selected position diagrams, captions,
comments and playable puzzles. It opens directly in a browser using the same
Viewer and Puzzle widgets. Studio's learner preview uses the same compiled lesson,
in a sandboxed frame. Practice there starts empty and clears on closing the
preview, editing or switching the draft. Current learner results use the course,
edition and assignment identities together with the chapter, puzzle and grading
fingerprint. A different edition or assignment has its own records. Earlier
v1/v2 backups can be viewed as history. Each attempt updates one puzzle in a
transaction. Learners can download progress for the active publication. With
storage disabled, the player holds attempts in memory and still supports transfer.

Teachers can restore a draft from the course library and compare learner
submissions against its selected puzzles. The teacher assigns a label to each
learner and groups that learner's progress files. Matching v3 attempts
merge by replica within a learner. The report identifies changed grading,
missing attempts, removed puzzles with progress and files from another course
or edition. Only current matching records contribute to current puzzle counts.
Teachers can remove a selected submission and add a replacement. Changing the
roster invalidates the displayed report. Repeating a comparison for the same
lesson or ordered assignment list reuses validated submissions and unaffected
learner rows. Rebuild an affected learner from all remaining files so that
removing the highest counter also removes its effect on the total.
Studio holds submissions and results for the open course session. The CLI
accepts an explicitly grouped manifest and can write the same JSON report.

The offline review list prioritizes mistakes and hints before other due puzzles.
An incorrect result or an unfinished assisted attempt is immediately due. A
correct result is due after one day if assisted, or three days otherwise. The
review list opens the selected puzzle and retains normal chapter navigation.
Classic scheduling is the default. Adaptive review extends the interval
after consecutive observed independent solves to 3, 7, 14 and 30 days.
Hints, assisted answers and mistakes reset the streak. Never infer a streak
from older totals. Offer up to 5, 10 or 20 puzzles from the due and new
items, latest mistakes or hinted work. Preserve the unfinished queue and
mastery locally per lesson and publication, separately from portable progress.
Keep review buttons and keyboard focus when updating the list.

In a non-preview lesson, **Personal backup and learning history** can
download a separate private backup and restore it to the same lesson
and assignment. Merge progress using its existing replica IDs. Replacing
the local review settings, mastery and pending queue and importing history
are separate choices, both off by default. Skip conflicting review entries
and display the count. Do not include the private state in teacher submissions.

Recording learning events is optional. Show seven-day attempts, hints,
independent solve rate and repeat-error rate with unmeasured rates when
no denominator is available. Let learners choose retention, disable
recording and delete events. Show memory fallback, last successful progress
write when known, backup guidance and an explicit storage retry. Preserve
the in-memory work if recovery fails.
See [learning transfers](../sdk/course.md#personal-backups-and-learning-history).

An optional course player mounts a verified course in its own shadow root.
Vanilla JS, React, Vue and Svelte consumers can supply progress storage and
observe successful writes. Preview sessions stay in memory. Unmounting
releases the view, timer, event handlers, download URL and store.
The course worker reuses verified study sources across opening, comparing, and
publishing. Current selections are checked on each operation. Replacement
sources are verified before use, and closing the editor releases the worker.
Course input errors show their reason and chapter when available. After a
correction, publication can reuse the current worker and its verified sources.
A compiler can reuse the last verified lesson across assignments. Check each
new source and the ordered selections before reuse. Generate fresh publication
references for the current course, assignment and position IDs.
The worker shares bounded verified source proofs and diagram projections across
courses in the same runtime. Reuse requires checking the exact source bytes.
The CLI can publish one lesson, extract a chapter, check publication readiness,
or publish a manifest with a separate result for each course. See the
[course formats](../sdk/course.md).

**Course updates and assignment comparison.** Studio and the CLI can package
the exact target manifest and only the missing sources for an archived base.
Applying an update verifies both versions and creates an independent portable
course. The original package remains available for rollback, and learners
continue to use standalone lesson HTML. Teachers can group uploaded progress
under their own learner labels and compare across archived assignments.
Each attempt remains scoped to its publication. Only matching puzzle grading
shares a comparison group, and historical files appear separately.

**Teacher follow-up.** The class matrix shows one assignment at a time,
with separate counts for every learner and puzzle. Attempt rates include
the full roster. Only graded answers count as attempts. A hint alone is
visible even when the learner has not answered. Sort and filter by errors,
hints and missing attempts. No first-attempt accuracy or time is inferred.
Roster files contain teacher labels and filenames. A teacher reviews and
confirms suggested file associations before they are applied.
A teacher can review the filtered puzzles, remove any from the proposed
selection and approve a separate offline supplement. Verify the original
publication and selected grading fingerprints before publishing under a
fresh assignment ID. Preserve the source course and submitted progress.

Compare successive assignments in teacher-supplied order by course, chapter,
puzzle and grading. Keep optional event counts separate from cumulative
progress. Require teacher review for individual or common-weakness groups.
Issue independent assignments with a private mapping and per-item failures.

Studio's playback dock includes a localized placement-sound toggle. It defaults
off and persists through the existing validated, per-field preferences. Enabling
it permits a short locally synthesized Web Audio wood impact for a forward stone
placement, including recorded playback. Passes, rejected moves, comments,
Undo/Redo, imports, tab switches and initial rendering remain silent. Muting
stops pending sounds without pausing playback. Audio initializes after a user
gesture, uses no external recording or network resource, and is disposed with
the consumer. A crisp broadband attack and rapidly damped, fixed-frequency wooden
resonances replace the softer filtered click and pitch sweep. The cached waveform
retains amplitude headroom and fades to silence. Unsupported browsers retain
silent editing with a disabled toggle.

Keep previous/next/branch navigation separate from edit Undo/Redo. Variation creation,
comment changes and marker changes are undoable; a comment editing session is one
undo unit. Navigation creates no edit entry and restores the selected path's rule
history. Edit history must not substitute for repetition history.
Comment-only single and batch edits retain the bounded position cache: they change
no moves, setup, move numbers or rule history. Their controller-private index
refreshes changed node/ancestor references, skips identical immutable subtrees,
and retains unchanged parent/game maps. Only trusted topology-preserving C-only
builders use this path. Other edits, Undo/Redo and record or checkpoint replacement
continue full indexing and invalidate replayed positions.
Immutable path edits and comment batches share unchanged ancestor properties and
original escaping data. Rebuilt child arrays remain frozen; changing a node's own
properties still creates a defensive immutable copy.
Comment-only edits may reuse a controller-local weak proof that the exact immutable
source's canonical export passed its fixed SGF limits. They still check the entire
candidate's UTF-8 bytes using the proven source byte count plus exact old/new
C-only export deltas, and validate each changed C value, including preserved raw
escaping, through the existing serializer/parser. Within one validation call,
reuse the immediately preceding probe's parse result and UTF-8 byte count only
when its complete serialized text is identical; retain at most one probe and
nothing across calls. Delta probes use identical root headers; only the final batch size is checked so removals can offset additions.
The first unproven export and all non-comment edits retain full validation; unchanged
node/depth/property limits are
inherited only for internal C-only builders. Preview validation remains atomic.
Empty or single-target comment previews may use the controller's exact-source
index to retain the unchanged record or rebuild only the target's parent path.
This shortcut requires at most 50,000 indexed nodes; oversized/multi-target records
retain the full bounded builder and existing failure ordering. Preview ownership,
fixed SGF limits and content freshness remain unchanged.

Dirty state compares semantic record content with its export baseline, excluding
navigation and presentation. Imported records start clean. Successful export advances
the baseline; Undo returning to it clears dirty state. Failed/cancelled export leaves
the prior baseline intact. A browser download cannot establish actual disk persistence.
The controller compares immutable record trees directly, skipping shared subtrees
and shared property maps. Changed properties use the same exact per-node semantic
normalization, including root headers, point lists and ink. IDs remain irrelevant;
collection/branch order and tree shape remain significant. Export tickets retain
their immutable record snapshot without another whole-record signature string.
A weak per-property baseline token cache handles separately parsed checkpoint
baselines and resets on import, restoration, acknowledgment and disposal.

Before Studio replaces or closes a dirty record, offer Export / Discard / Cancel.
Only successful export or explicit discard allows the pending operation; cancellation
retains the current record. Hosts own this UI; the SDK supplies state and operations.
A queued confirmation-close event preserves focus if the user has already moved
to another visible control. Only abandoned, hidden or dialog-owned focus returns
to the invoking control or its visible menu fallback.
Studio ignores late file reads and read errors after a newer file selection,
record replacement or page exit, so earlier input cannot overwrite the current record.
Portable SDK/terminal checkpoints preserve the working record, export baseline,
selected location and explicit rules. Hosts own persistence; Studio implements
bounded local autosave, guarded restore, selected/current portable backups and
explicit revision-checked deletion. Recovery validates once before approval,
passes the owned immutable checkpoint internally, and leaves final validation
under the destination SDK controller's limits intact. Selection changes and starting/applying a
refreshed draft list cancel prior deletion confirmation and its prompt; a new
selection/revision requires confirmation again. Sessions/tabs keep distinct drafts, storage
failure retains editing/SGF export, and no unsaved work is silently evicted.
Closing recovery cancels pending restore/backup reads; late results cannot alter
newer feedback, and cancelled backup reads skip JSON/checkpoint parsing.
A draft deletion waiting for autosave is also cancelled before submission when
recovery closes; already-submitted storage transactions may still commit.
Exit durability is best-effort; Undo/presentation are not stored in backups.
See [recovery](../sdk/recovery.md) and the
[API contract](../sdk/public-api.md).

## Position search and local SGF library

Open Search record and expand Position search & local SGF library. Copy the
current board or an optional SGF area such as aa:dd. Edit the pattern and
search the open collection or filtered files. A library result opens its
original file with the usual replacement approval and selects the exact node.

Adding files is explicit. The browser stores metadata and original SGF files
separately in IndexedDB. The library accepts 64 names, 5 MiB per file and
64 MiB in total. Search by filename, player, date, result, game title or size.
A matching name and SHA-256 digest is unchanged. A changed file with the same
name requires approval. Each update checks the prior digest in the write
transaction. A failed file does not discard earlier successful imports.
Deleting a record removes its stored source and metadata together.

Two workers search filtered files, grouping identical source digests. Results
appear in library order as files finish. Each lane keeps one session and up
to four indexes totaling 25,000 nodes or a single larger index up to 50,000.
A separate IndexedDB cache survives reload. A checksum or format miss triggers
replay. Source writes can reclaim this cache on quota failure. Worker startup
failure falls back to local search. Canceling stops active work.

Next moves show frequency and known-result win rate for the player moving.
Each matching main-line node with a direct continuation contributes once per
file. Coordinates start at the pattern's top left after reversing symmetry.
Select a row to open its first matching position. These are historical samples.
Use Examples beside a move to browse all contributing parent positions, ten
per page, and choose a contributing file. Opening a hit still checks its source.
The count button continues to open the first example.

After a successful open-record pattern search or a completed search across
one or more filtered library files, name and save the search in this browser.
Run again restores the pattern and symmetry flags or the text and comments
scope. Library searches restore their file filter and read the current library.
Open-record searches target the active record. Saved searches hold criteria
only. They do not pin games, results or files. Confirm replacement and removal.
Up to 32 named searches share local storage on this origin. Names have a
64-character limit and saved filters have a 512-character limit.
Queries stay local. Storage denial leaves open-record position search available.
Keep independent copies of the original SGF files.

## SGF Preservation

Initially target SGF FF4 for Go: moves/pass, setup stones, branches, comments,
player/game metadata, labels and shape markers. Preserve branch order and unknown property values
through supported read/edit/write workflows. Preserve decoded property semantics,
not byte-for-byte whitespace, property order, or original text formatting.
The parser freezes its private property arrays in place and retains raw value
slices instead of concatenating characters while scanning. Escaped delimiters and
raw UTF-16 value limits are still checked at the same offsets.
Plain values use a combined backslash/closing-bracket boundary search; values with
escapes or missing boundaries retain the character scanner and its diagnostics.
It avoids rebuilding decoded plain values without escapes or line endings. Public node construction still copies caller
input; normalization, raw escaping preservation and all SGF limit checks remain.
Point-list validation uses row bitsets for compressed rectangles and enforces a
collection-wide expanded area budget (one million points by default, configurable
with `maxExpandedPoints`). Empty permitted lists cost zero. Setup conflicts and
within-property duplicates remain errors, including across 32-bit word boundaries.
The same collection budget charges one per label/connection (`LB`/`LN`/`AR`).
Classic rendered markers and connections additionally share a 4,096-entry bound
per node, counting compressed marker rectangles by expanded area. Labels must
have unique coordinates within each node. Setup/visibility/territory/ink retain
their separate checks. Rejected imports/edits leave the active record, selection,
history, dirty baseline and checkpoint unchanged; no annotations are truncated.

Decode file bytes according to declared encoding; string input is already decoded.
Export UTF-8. Implemented encoding/default/limit policies are documented in
[record compatibility](../sdk/compatibility.md#record-compatibility); broader property
behavior needs evidence before claiming full FF4 conformance.
Unsupported or malformed input must produce an explicit error or diagnostic, not
silently discard data. Imports should be validated before replacing the active
record. Keep the original record available if an import fails.

## Scoring and Analysis

Separate score calculation for an agreed dead-stone selection from prediction of
ownership, life/death, or the likely final result. Users can correct suggested
dead stones. Document treatment of seki and rule-specific edge cases.
Studio preserves manual scoring marks and adjustments across comment/annotation
edits and their Undo. Navigation, import, move/setup history, board dimensions or
komi/handicap metadata changes rebind scoring to the current position.
An open Studio scoring pane uses recorded komi immediately after an edit or its
Undo. An SDK analysis session following recorded komi updates its context and
invalidates requests and results for the previous value. Explicit analysis komi
overrides retain precedence.
Counting-position reconstruction serializes and validates only the selected
game's root-to-cursor path, preserving ancestor setup/turn/properties and recorded
history. Other games, sibling branches and later moves are excluded. The source
collection remains validated at adoption, and the temporary prefix still passes
ordinary SGF validation before replay under the counting preset. AGA pass prisoners
are recomputed; the live move-policy Position is never substituted. Source data,
selection, edit history, scoring cache invalidation and result confirmation remain
unchanged. Temporary replay controllers are disposed even when inspection fails.

AI computation is supplied by an external engine/service. Display overlays are
SDK features; they do not mean the SDK can independently find strong moves.
Match every response to its position, rules, komi, side to move, and any relevant
history context. Cancellation and stale-response rejection are required.

## Consumer Experience

Destructive/replacement confirmation dialogs have explicit accessible names tied
to their localized visible titles. Native modal focus prevents background controls
from receiving keyboard focus; Escape cancels without removing continuations or
replacing dirty work. These confirmations remain operable at narrow layout widths.
Reference framework sharing guards use their actual English UI; broad physical
assistive-device/browser-engine compatibility is not inferred from Chrome checks.

The optional CLI embeds original reusable JSON requests, discoverable through
`recipe` and `recipe --name NAME`. Discovery executes nothing. Requests exercise
study creation/checkpoints, branch search, explicit review previews, agreed scoring
and an intentional failure. The [workflow guide](../../examples/automation/README.md)
connects save/reuse, cross-process resume and guarded preview approval/Undo; actual
installed consumers verify those paths. Host scheduling and live-state authority
remain separate responsibilities.

Repository operational checks validate checkpoints/Studio backups by actual isolated
restoration and fixed content-free comparisons, never modifying source files or
opening live browser storage. Authored recovery drills and concrete incident/config/
secret/backup runbooks are described in the
[operational contract](../ops/00-operational-contract.md). No hosted infrastructure,
service SLA, remote release/rollback or disk-durability claim follows from these tools.

Optional headless diagnostics provide explicit bounded operation evidence and
safe failure/recovery identifiers. The automation SDK and optional terminal diagnose
command execute canonical requests once on isolated state and return reviewed,
bounded evidence without authored output; explicit CLI report publication protects
input files and retains SDK failures. No implicit analytics, global error interception,
authored data, raw messages/stacks, arbitrary metadata or environment fingerprint
strings are recorded. Hosts own opt-in, reviewed download/sharing and retention;
reports summarize retained local events only. See
[ADR 0020](../adr/0020-explicit-redacted-diagnostics.md) and the
[diagnostic contract](../sdk/diagnostics.md). Studio Help provides localized action/
settings discovery and session-only opt-in, report inspection/clear/download. A
consent epoch invalidates old diagnostic completions on clear/disable/re-enable;
file import captures that epoch before reading. No record/draft/export state is
changed by diagnostic actions. Its repository Issues link has no private prefill;
the exact instrumented operation scope is listed in the consumer contract.

- No account or remote dependency for local board, rules, or SGF functionality.
- All framework adapters are optional. The headless core and record parser import
  no DOM, React, Vue, or Svelte; the shared browser SDK requires no UI framework.
- Optional features have explicit imports and do not enter a minimal board bundle.
- Dispose renderers, subscriptions, adapters, and pending work explicitly.
- Provide runnable viewer, React/Vue/Svelte board, puzzle, and analysis examples as their
  milestones ship. Design documents must not present proposed code as usable API.
- Studio and the read-only example consume public SDK exports from the build/packed
  artifact; internal source imports cannot substitute for consumer evidence.
- Keyboard navigation, visible focus, accessible controls, and move announcements
  are part of the board/viewer design, alongside touch support.
- Ordinary mouse hover updates only a transient preview layer; it never replaces
  board/grid/stone elements. Read-only/pinned boards skip hover work, including
  read-only boards with point callbacks. Cropping, transforms, visibility masks
  and diagram preview exclusion remain effective. Semantic changes, keyboard
  focus, ink and touch interactions retain their existing rendering lifecycle.
- Touch confirmation prompt and group accessible name, alongside confirm/cancel
  buttons, use the twelve-locale board-label contract. This does not translate
  authored content. Touch/ink/keyboard interaction announcements and comparison
  accessible descriptions share optional twelve-locale BoardLabels notices.
  Existing controller failure codes retain their values; owned UI explanations
  are localized. Label updates relocalize owned announcements, preserving literal
  host announcements; cancellation and recovered pin announcements reflect the
  actual current input/availability state.
- Puzzle widget controls, progress, help, board labels, default feedback and
  rejected/unlisted-answer guidance use explicit twelve-locale feature catalogs.
  Language updates preserve exact session state and authored content, including
  authored text identical to a system English message. Invalid updates are atomic.
- Analysis widget controls, metrics labels, guidance, PV/pass captions and SDK
  failure explanations use explicit twelve-locale feature catalogs. Locale updates
  preserve pending requests, result/PV/ownership selection and source records.
  Explicitly public provider diagnostics retain their original text via optional
  failure provenance, without guessing from their language or message contents.

## Framework Support Contract

Plain browser use is supported by design from M1 through public mount/update/dispose
and state/action interfaces. React, Vue, and Svelte are official optional adapter
targets for M2, with no framework-exclusive SDK features. Adapters connect lifecycle,
props/configuration, subscriptions and events to the same controller and renderer;
they must not duplicate rules, record state or board drawing.

Each adapter ships a runnable public-package consumer and documented tested versions.
Verify configuration updates, state notifications, remount/cleanup, type/component
packaging, and the SSR/client-mount boundary for that framework. Integration is not
considered validated merely because a DOM container can be mounted manually.
Use one common SDK package and separate React, Vue and Svelte adapter packages in
the same repository. Initial targets are Node 24 LTS, React 19, Vue 3 and Svelte 5;
tested coverage is recorded in compatibility. Headless core/records can run on
the server; board views mount on the client. Server-rendered board HTML/hydration
are deferred. Exact implemented exports, declared peers, compiler/artifact details
and tested versions are owned by the SDK contracts; broader floors remain unclaimed.
See [ADR 0005](../adr/0005-initial-api-record-and-package-contracts.md)
and [compatibility](../sdk/compatibility.md).

## Out of Scope

Banora does not provide accounts, matchmaking, rankings, payments, server-side
match authority, AI training, or hosted storage in its initial release. Hosts own
network authentication, persistence, provider credentials, and service billing.
Legacy WGo.js/Goban/Shudan/jGoBoard API compatibility is not promised.

## First-Release Acceptance

1. Open a real SGF or bundled example in Studio and display its metadata, comments,
   markers and variation tree.
2. Navigate forward/backward, select a branch, and create a new continuation at an
   earlier position while preserving the original branch.
3. Edit comments/markers; captures, illegal-move rejection and undo/redo remain consistent.
4. Download and reopen the SGF with supported edits, original properties and branches preserved.
5. Run Studio, a small read-only embedding example and a headless core consumer
   through documented public package exports, without private source imports.
6. Complete keyboard/mobile Studio smoke checks in the declared test matrix,
   without requiring an account, cloud storage or AI service.
7. Verify package contents, license/provenance, and runnable consumer examples.

Implemented API symbols/exports, SGF input limits and tested runtime versions are
recorded in the SDK contracts and delivery audit. Broader browser floors and measured
performance budgets remain unclaimed. The [risk register](03-risk-register.md)
tracks these follow-up decisions.
