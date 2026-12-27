import { mkdir, mkdtemp, writeFile, readFile, copyFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { releaseInput } from './release-artifacts.js';

const root = process.cwd();
await mkdir(resolve(root, '.tmp'), { recursive: true });
const directory = await mkdtemp(resolve(root, '.tmp/packed-consumer-'));
const run = (command: string[], cwd: string) => {
  const result = Bun.spawnSync(command, { cwd, stdout: 'pipe', stderr: 'pipe' });
  if (result.exitCode !== 0)
    throw new Error(
      `${command.join(' ')} failed:\n${result.stdout.toString()}${result.stderr.toString()}`,
    );
  return result.stdout.toString();
};
const release = await releaseInput();
const supportsBackup =
  !release ||
  Bun.semver.satisfies(
    (await Bun.file(resolve(release, 'manifest.json')).json()).packages[0].version,
    '>=1.13.0',
  );
const supportsPairedGrowth =
  !release ||
  Bun.semver.satisfies(
    (await Bun.file(resolve(release, 'manifest.json')).json()).packages[0].version,
    '>=3.19.0',
  );
const supportsPracticeBatch =
  !release ||
  Bun.semver.satisfies(
    (await Bun.file(resolve(release, 'manifest.json')).json()).packages[0].version,
    '>=3.15.0',
  );
const supportsTraining =
  !release ||
  Bun.semver.satisfies(
    (await Bun.file(resolve(release, 'manifest.json')).json()).packages[0].version,
    '>=1.12.0',
  );
const supportsReviewPlan =
  !release ||
  Bun.semver.satisfies(
    (await Bun.file(resolve(release, 'manifest.json')).json()).packages[0].version,
    '>=1.11.0',
  );
const supportsResearch =
  !release ||
  Bun.semver.satisfies(
    (await Bun.file(resolve(release, 'manifest.json')).json()).packages[0].version,
    '>=1.17.0',
  );
const supportsPositionSearch =
  !release ||
  Bun.semver.satisfies(
    (await Bun.file(resolve(release, 'manifest.json')).json()).packages[0].version,
    '>=1.10.0',
  );
const supportsAsyncSearch =
  !release ||
  Bun.semver.satisfies(
    (await Bun.file(resolve(release, 'manifest.json')).json()).packages[0].version,
    '>=1.4.0',
  );
if (release) await copyFile(resolve(release, 'packages/sdk.tgz'), resolve(directory, 'sdk.tgz'));
else
  run(
    [
      process.execPath,
      'pm',
      'pack',
      '--filename',
      resolve(directory, 'sdk.tgz'),
      '--ignore-scripts',
    ],
    resolve(root, 'packages/sdk'),
  );
await writeFile(
  resolve(directory, 'package.json'),
  JSON.stringify({
    name: 'banora-packed-consumer',
    private: true,
    type: 'module',
    dependencies: { '@0disoft/banora': './sdk.tgz' },
  }),
);
run([process.execPath, 'install', '--ignore-scripts'], directory);
const playerSupport =
  !release ||
  Bun.semver.satisfies(
    (await Bun.file(resolve(release, 'manifest.json')).json()).packages[0].version,
    '>=1.8.0',
  );
const sourceChecks =
  !release ||
  Bun.semver.satisfies(
    (await Bun.file(resolve(release, 'manifest.json')).json()).packages[0].version,
    '>=3.9.0',
  );
const reviewDiagnostics =
  !release ||
  Bun.semver.satisfies(
    (await Bun.file(resolve(release, 'manifest.json')).json()).packages[0].version,
    '>=3.8.0',
  );
const asyncComparison =
  !release ||
  Bun.semver.satisfies(
    (await Bun.file(resolve(release, 'manifest.json')).json()).packages[0].version,
    '>=3.6.0',
  );
const graphDocuments =
  !release ||
  Bun.semver.satisfies(
    (await Bun.file(resolve(release, 'manifest.json')).json()).packages[0].version,
    '>=3.0.0',
  );
const consumer = `${
  sourceChecks
    ? `import {checkCourseSources,type CourseSourceCheck} from '@0disoft/banora/course';
const check39:Promise<readonly CourseSourceCheck[]>=checkCourseSources(new Blob(),[]);
await check39.then(()=>{throw Error('Accepted empty sources')},()=>{});`
    : ''
}
${
  graphDocuments
    ? `import {DocumentSession} from '@0disoft/banora/automation';
const oldBackup=${JSON.stringify(JSON.parse(await readFile(resolve(root, 'packages/sdk/test/fixtures/document-2.9.json'), 'utf8')))};
const oldBytes=JSON.stringify(oldBackup);
const convertedGraph=DocumentSession.open(DocumentSession.migrate(oldBackup.merged).createCheckpoint());
if(JSON.stringify(convertedGraph.listRevisions().map(row=>row.selection))!==JSON.stringify(oldBackup.refs)
  ||convertedGraph.exportLegacy().sgf!==oldBackup.sgf
  ||JSON.stringify(convertedGraph.createCheckpoint().redo)!==JSON.stringify(oldBackup.merged.redo)
  ||JSON.stringify(oldBackup)!==oldBytes)throw Error('2.9 migration lost references, selection, redo or original bytes');
const documentRoot=DocumentSession.fromSgf('(;SZ[9])');
const fork=DocumentSession.open(documentRoot.createCheckpoint());
const originId=fork.getSnapshot().revisionId;
documentRoot.transact({baseRevision:originId, transactionId:'local', operations:[{op:'comment',text:'note'}]});
const remote=fork.transact({baseRevision:originId, transactionId:'remote',operations:[{op:'play',point:null}]});
const joined=(await documentRoot.previewMerge(await fork.createDelta(originId))).resolve().createCheckpoint();
const reopenedGraph=DocumentSession.open(joined);
if(joined.schemaVersion!=='banora.checkpoint/v3'||reopenedGraph.listRevisions().at(-1)?.parentRevisionIds[1]!==remote.revisionId||!reopenedGraph.getSnapshot().locate(fork.getSnapshot().selection))throw Error('Lost merge parent');
${asyncComparison ? "if(JSON.stringify(await reopenedGraph.compareRevisionsAsync(remote.revisionId, joined.revisionId, {signal:new AbortController().signal}))!==JSON.stringify(reopenedGraph.compareRevisions(remote.revisionId, joined.revisionId)))throw Error('Async revision comparison differs');" : ''}
`
    : ''
}${
  playerSupport
    ? `import {mountCoursePlayer,CourseReviewSession} from '@0disoft/banora/course-player';
import type {CoursePlayerOptions} from '@0disoft/banora/course-player';
if(typeof mountCoursePlayer!=='function'||new CourseReviewSession('packed',[]).policy!=='classic')throw Error('Missing player entry');
`
    : ''
}${
  supportsBackup
    ? `import {CourseLearningHistory,learningBackupBytes} from '@0disoft/banora/course-player';
const backupSession=new CourseReviewSession('packed',[]);
const privateBackup=backupSession.exportBackup(JSON.stringify({schemaVersion:'banora.lesson-progress/v2',course:'packed',items:[]}));
if(!(backupSession.history instanceof CourseLearningHistory)||privateBackup.length>=learningBackupBytes||JSON.parse(privateBackup).schemaVersion!=='banora.learning-backup/v1')throw Error('Missing learning backup');
`
    : ''
}import { RecordController, createPosition, play, stoneAt } from '@0disoft/banora';
import {renderDiagramSvg, DIAGRAM_SVG_LIMITS} from '@0disoft/banora/diagram';
import {renderDiagramSvg as rootDiagram} from '@0disoft/banora';
import type {DiagramSource, DiagramSvgOptions} from '@0disoft/banora/diagram';
const diagramSource:DiagramSource=createPosition({width:3,height:2});
const diagramOptions:DiagramSvgOptions={width:450,title:'Packed <diagram>'};
const forbiddenDomNames=['window','document','DOMParser','XMLSerializer'];
for (const name of forbiddenDomNames) Object.defineProperty(globalThis,name,{configurable:true,get(){throw Error('Headless API touched DOM: '+name);}});
try {
  const svg=renderDiagramSvg(diagramSource,diagramOptions);
  if (renderDiagramSvg!==rootDiagram || DIAGRAM_SVG_LIMITS.maxBytes!==8388608 || !svg.includes('width="450" height="350"') || !svg.includes('Packed &lt;diagram&gt;')) throw Error('Packed headless diagram failed');
} finally { for (const name of forbiddenDomNames) Reflect.deleteProperty(globalThis,name); }
import { parseSgf } from '@0disoft/banora/sgf';
import {createStudyProject, exportStudyProject, prepareStudyProjectAsync, serializeStudyProject} from '@0disoft/banora/study-project';
import {exportStudyProject as rootStudyExport, prepareStudyProjectAsync as rootPrepareStudy} from '@0disoft/banora';
import type {StudyMaterials} from '@0disoft/banora/study-project';
const studySource=new RecordController({sgf:'(;SZ[5]XX[retain])'});
const study=await createStudyProject(studySource,{title:'Lesson',positions:[{target:{gameIndex:0,path:[]}}]});
const materials:StudyMaterials=await exportStudyProject(serializeStudyProject(study));
if (rootStudyExport!==exportStudyProject || materials.embed.viewer.sgf!==study.checkpoint.sgf ||
  materials.embed.viewer.editable || !materials.book?.pages[0]?.text.includes('Lesson')) throw Error('Packed study export failed');
const restoredStudy=new RecordController();
const preparedStudy=await prepareStudyProjectAsync(restoredStudy,study);
if (rootPrepareStudy!==prepareStudyProjectAsync || studySource.applyCheckpoint(preparedStudy.preview).ok ||
  !restoredStudy.applyCheckpoint(preparedStudy.preview).ok || preparedStudy.positionMoves[0]!==0) throw Error('Packed owned study preparation failed');
restoredStudy.dispose();
studySource.dispose();
import { searchRecord } from '@0disoft/banora/record-search';
import {DiagnosticJournal,describeDiagnosticFailure} from '@0disoft/banora/diagnostics';
import {DiagnosticJournal as RootDiagnosticJournal, diagnoseAutomation as rootDiagnose} from '@0disoft/banora';
import {diagnoseAutomation} from '@0disoft/banora/automation';
if (rootDiagnose!==diagnoseAutomation || diagnoseAutomation({}).diagnostics.events[0]?.failure?.code!=='invalid-request') throw Error('Packed diagnostic execution exports failed');
const diagnosticJournal=new DiagnosticJournal({capacity:2});
diagnosticJournal.record({operation:'import',status:'failure',failure:describeDiagnosticFailure('sgf','syntax')});
if (RootDiagnosticJournal!==DiagnosticJournal || diagnosticJournal.createReport({runtime:'node',runtimeMajor:24}).events[0]?.failure?.code!=='syntax') throw Error('Packed diagnostic exports failed');
import type { CommentChange, CommentBatchPreview } from '@0disoft/banora/controller';
const batchController=new RecordController({sgf:'(;SZ[5]C[root];B[aa]C[target])'});
const batchHit=searchRecord(batchController.getState().record,{query:'target'}).hits[0]!;
const batchChanges:readonly CommentChange[]=[{nodeId:batchHit.nodeId,text:'updated',expectedText:'target'}];
const batchResult=batchController.previewComments(batchChanges);
if (!batchResult.ok) throw Error('Packed batch preview failed');
const batchPreview:CommentBatchPreview=batchResult.preview;
if (!batchController.applyComments(batchPreview).ok || !batchController.undo().ok || batchController.getState().dirty || searchRecord(batchController.getState().record,{query:'target'}).total!==1) throw Error('Packed record tools failed');
batchController.dispose();
import {createBoardSnapshot} from '@0disoft/banora/board-state';
import {mountControlledBoard} from '@0disoft/banora/controlled-board';
import type {ControlledBoardView, ControlledBoardOptions} from '@0disoft/banora/controlled-board';
const controlledConfig:ControlledBoardOptions={state:{key:'host/1',width:2,height:2,stones:Array(4).fill(null)}};
const controlledView:ControlledBoardView|undefined=undefined;
if (typeof mountControlledBoard!=='function') throw Error('Packed controlled mount import was not SSR-safe');
const externalBoard=createBoardSnapshot({key:'host/node/1',width:2,height:3,stones:Array(6).fill(null)});
if (externalBoard.stones.length!==6 || 'rules' in externalBoard || !Object.isFrozen(externalBoard)) throw Error('Packed external board data failed');
import { opposite, comparePositions } from '@0disoft/banora/core';
import type { ControllerState } from '@0disoft/banora/controller';
import { mountViewer } from '@0disoft/banora/viewer';
import {mountPuzzle,createPuzzleMessages} from '@0disoft/banora/puzzle-view';
import type {PuzzleView,PuzzleViewOptions,PuzzleMessages} from '@0disoft/banora/puzzle-view';
import {mountAnalysis,createAnalysisMessages} from '@0disoft/banora/analysis-view';
import type {AnalysisView,AnalysisMessages,AnalysisViewOptions} from '@0disoft/banora/analysis-view';
import { mountComparison } from '@0disoft/banora/comparison';
import { createShareLink, decodeShareLink } from '@0disoft/banora/share';
import { createStoneTexture } from '@0disoft/banora/textures';
import { prepareStoneTexture } from '@0disoft/banora/board';
import type { ComparisonView } from '@0disoft/banora/comparison';
import type {PlacementAnimationOptions, BoardOptions} from '@0disoft/banora/board';
const placementAnimation:PlacementAnimationOptions={durationMs:160};
const animationConfig:BoardOptions={placementAnimation};
const diagram: ComparisonView['exportSvg'] | undefined = undefined;
if (typeof prepareStoneTexture !== 'function' || createStoneTexture('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0ioAAAAASUVORK5CYII=').width !== 1) throw Error('Packed texture exports failed');
if (typeof mountComparison !== 'function') throw Error('Comparison artifact export failed');
if (typeof mountViewer !== 'function') throw Error('Viewer artifact export failed');
const puzzleMount:typeof mountPuzzle=mountPuzzle;
const puzzleView:PuzzleView|undefined=undefined;
const puzzleOptions:PuzzleViewOptions={locale:'ko',messages:{hint:'Literal hint'}};
const puzzleMessages:PuzzleMessages=createPuzzleMessages(puzzleOptions);
if (puzzleMessages.hint!=='Literal hint' || puzzleMessages.unlisted===createPuzzleMessages().unlisted || !Object.isFrozen(puzzleMessages)) throw Error('Packed puzzle locale exports/types failed');
if (typeof puzzleMount!=='function') throw Error('Packed SSR-safe puzzle view import failed');
const analysisMount:typeof mountAnalysis=mountAnalysis;
const analysisView:AnalysisView|undefined=undefined;
const analysisOptions:AnalysisViewOptions={locale:'ja',messages:{request:'Literal analysis'}};
const analysisMessages:AnalysisMessages=createAnalysisMessages(analysisOptions);
if (analysisMessages.request!=='Literal analysis' || analysisMessages.help===createAnalysisMessages().help || !Object.isFrozen(analysisMessages)) throw Error('Packed analysis locale exports/types failed');
if (typeof analysisMount!=='function') throw Error('Packed SSR-safe analysis view import failed');
const result = play(createPosition({ width: 9 }), { x: 4, y: 4 });
if (!result.ok || stoneAt(result.position, { x: 4, y: 4 }) !== 'black') throw Error('Core artifact failed');
if (opposite('black') !== 'white') throw Error('Core subpath failed');
const controller = new RecordController({ sgf: '(;SZ[9]XX[preserve];B[aa])' });
controller.next(); controller.setComment('public artifact');
controller.setMarker({ x: 3, y: 3 }, 'label', 'A:B');
const gameInfoPatch: import('@0disoft/banora/controller').GameInfoPatch = { blackPlayer: 'Packed player', date: '2024-02-29', komi: 6.5, result: 'B+R' };
if (!controller.setGameInfo(gameInfoPatch).ok || controller.getGameInfo().blackPlayer !== 'Packed player') throw Error('Packed game information edit failed');
if (!controller.undo().ok || controller.getGameInfo().blackPlayer !== undefined || !controller.redo().ok) throw Error('Packed game information Undo/Redo failed');
const state: ControllerState = controller.getState();
const rootState = controller.inspectNode(state.path[0]!)!;
if (comparePositions(rootState.position,state.position).length !== 1 || controller.getState() !== state || rootState.recordGeneration !== 0) throw Error('Packed comparison/inspection failed');
if (!state.dirty) throw Error('Editing failed');
const shared = createShareLink(state, 'https://example.test/studio/');
if (!shared.ok) throw Error(shared.message);
const decodedShare = decodeShareLink(shared.value);
if (!decodedShare.ok) throw Error(decodedShare.message);
const sharedConsumer = new RecordController();
if (!sharedConsumer.loadSgf(decodedShare.value.sgf,{locator:decodedShare.value.locator}).ok || sharedConsumer.getState().node.properties.C?.[0] !== 'public artifact') throw Error('Packed share target failed');
sharedConsumer.dispose();
const exported = controller.prepareExport();
if (!parseSgf(exported.text).ok) throw Error('SGF subpath failed');
const reopened = new RecordController({ sgf: exported.text }); reopened.next();
if (reopened.getState().node.properties.C?.[0] !== 'public artifact') throw Error('Reopen failed');
const editor = new RecordController({sgf:'(;SZ[9]XX[keep](;B[aa])(;B[bb]))'});
editor.setSetup([{x:4,y:4,color:'white'}], 'black');
editor.setConnection({x:2,y:2},{x:3,y:3}, 'arrow');
if (!editor.addStroke([{x:1.25,y:2},{x:3,y:4.5}], {color:'#cc7733'}).ok) throw Error('Public ink editing failed');
const branch = editor.getState().node.children[1]!.id;
if (!editor.reorderBranch(branch,0).ok || !editor.removeBranch(branch).ok || !editor.undo().ok) throw Error('Extended public editing failed');
const edited = new RecordController({sgf:editor.prepareExport().text});
if (edited.getState().strokes[0]?.points[0]?.x !== 1.25 || edited.getState().strokes[0]?.color !== '#cc7733') throw Error('Packed ink round-trip failed');
if (edited.getState().connections[0]?.kind !== 'arrow' || stoneAt(edited.getState().position,{x:4,y:4}) !== 'white' || edited.getState().node.children[0]?.properties.B?.[0] !== 'bb') throw Error('Extended artifact preservation failed');
editor.dispose(); edited.dispose();
controller.acknowledgeExport(exported.id);
if (controller.getState().dirty) throw Error('Export baseline failed');
controller.dispose(); reopened.dispose();
console.log('Packed public SDK consumer passed');
`;
await writeFile(resolve(directory, 'consumer.ts'), consumer);
await writeFile(
  resolve(directory, 'tsconfig.json'),
  JSON.stringify({
    extends: resolve(root, 'tsconfig.json'),
    compilerOptions: { types: [] },
    include: ['consumer.ts'],
  }),
);
run([process.execPath, 'run', 'typecheck', '--project', resolve(directory, 'tsconfig.json')], root);
await writeFile(
  resolve(directory, 'headless.ts'),
  `import {createPosition, play} from '@0disoft/banora/core';
import {createBoardSnapshot} from '@0disoft/banora/board-state';
const external=createBoardSnapshot({key:'headless/host',width:2,height:3,stones:Array(6).fill(null)});
import {renderDiagramSvg} from '@0disoft/banora/diagram';
import type {DiagramSvgOptions} from '@0disoft/banora/diagram';
const pureDiagramOptions:DiagramSvgOptions={width:350};
if (!renderDiagramSvg(external,pureDiagramOptions).includes('height="450"')) throw Error('DOM-free declaration/runtime diagram failed');
import {executeAutomation, diagnoseAutomation as headlessDiagnose, AUTOMATION_SCHEMA} from '@0disoft/banora/automation';
if (headlessDiagnose({}).ok) throw Error('Headless diagnostic execution failed');
import {createUiMessages, createBoardLabels, formatUiMessage, formatUiFailure} from '@0disoft/banora/locale';
import {formatUiFailure as rootFormatUiFailure} from '@0disoft/banora';
if (formatUiFailure!==rootFormatUiFailure || formatUiFailure('occupied',{locale:'ko'})!=='이미 돌이 놓인 자리입니다.' || formatUiFailure('unrecognized',{locale:'en'})!=='The action could not be completed.') throw Error('Packed headless failure localization failed');
if (formatUiMessage(createUiMessages({locale:'ko'}).move,{number:23})!=='23\uC218' || createBoardLabels({locale:'ko'}).black!=='\uD751') throw Error('Packed headless localization failed');
if (createBoardLabels({locale:'ko'}).inkStarted==='Ink started. Move the cursor and add points with Space; Enter finishes.' || createBoardLabels({locale:'ko'}).failureOccupied!==formatUiFailure('occupied',{locale:'ko'})) throw Error('Packed board notice catalogs failed');
import {createRecordPlayback} from '@0disoft/banora/playback';
const playbackController=new RecordController({sgf:'(;SZ[9];B[aa])'});
const playback=createRecordPlayback(playbackController,{intervalMs:500});
playback.play(); playback.pause();
if (playback.getState().playing || playback.getState().intervalMs!==500) throw Error('Packed headless playback failed');
playback.dispose(); playbackController.dispose();
const automated=executeAutomation({schemaVersion:'banora.automation/v1',kind:'record',size:9,operations:[{op:'play',point:{x:4,y:4}}]});
if (!automated.ok || automated.snapshot.stones[40]!=='black' || !JSON.stringify(AUTOMATION_SCHEMA).includes('legal-points')) throw Error('Packed headless automation failed');
if ('rules' in external || external.stones.length!==6) throw Error('Headless external snapshot failed');
import type {RepetitionHistory, RulePolicy} from '@0disoft/banora/core';
import {getRuleProfile} from '@0disoft/banora/rules';
import {scorePosition} from '@0disoft/banora/scoring';
import type {ScoreSummary} from '@0disoft/banora/scoring';
import {PuzzleSession} from '@0disoft/banora/puzzle';
import type {PuzzleDefinition,PuzzleEvent} from '@0disoft/banora/puzzle';
import {AnalysisSession} from '@0disoft/banora/analysis';
import type {AnalysisProvider,AnalysisCancellation} from '@0disoft/banora/analysis';
import {KataGoProvider,createKataGoQuery} from '@0disoft/banora/katago';
import type {KataGoTransport} from '@0disoft/banora/katago';
import {toDisplayPoint, toLogicalPoint} from '@0disoft/banora/geometry';
import {parseSgf} from '@0disoft/banora/sgf';
import {RecordController} from '@0disoft/banora/controller';
import {parseRecordCheckpoint, CHECKPOINT_SCHEMA} from '@0disoft/banora/checkpoint';
import {searchRecord as searchHeadless} from '@0disoft/banora/record-search';
import {DiagnosticJournal as HeadlessDiagnosticJournal,describeDiagnosticFailure as safeFailure} from '@0disoft/banora/diagnostics';
const headlessEvidence=new HeadlessDiagnosticJournal();
headlessEvidence.record({operation:'analysis',status:'failure',failure:safeFailure('analysis','private provider error')});
if (headlessEvidence.createReport().events[0]?.failure?.code!=='unknown') throw Error('Packed no-DOM diagnostics failed');
const searchController=new RecordController({sgf:'(;C[headless])'});
${
  supportsAsyncSearch
    ? `import {createAsyncRecordSearchSession} from '@0disoft/banora/record-search';
const asyncSearch = await createAsyncRecordSearchSession(searchController.getState().record, {query:'headless'});
if (asyncSearch.total !== 1 || asyncSearch.page().hits[0]?.excerpt !== 'headless') throw Error('Packed async search failed');`
    : ''
}
if (searchHeadless(searchController.getState().record,{query:'headless'}).total!==1 || !searchController.setComments([{nodeId:searchController.getState().node.id,text:'headless edited'}]).ok || !searchController.undo().ok) throw Error('Packed no-DOM record tools failed');
${
  supportsPositionSearch
    ? `import {createAsyncPositionIndex,createPositionIndex} from '@0disoft/banora/record-search';
const positionSource = new RecordController({sgf:'(;SZ[3:2]AB[aa]AW[ba];B[];W[])'});
const pattern = {rows:['OX'],region:true,reflect:true};
const positionIndex = await createAsyncPositionIndex(positionSource.getState().record);
const matched = await positionIndex.searchAsync(pattern);
if(matched.total!==3 || matched.page({offset:2}).hits[0]?.target.path.join(',')!=='0,0' || createPositionIndex(positionSource.getState().record).search(pattern).total!==3) throw Error('Packed position search failed');
${supportsResearch ? "import {selectContinuation} from '@0disoft/banora/record-search'; if(selectContinuation(matched,{color:'W',move:'pass'}).page().hits[0]?.moveNumber!==1)throw Error('Packed continuation failed');" : ''}
positionSource.dispose();`
    : ''
}
searchController.dispose();
import type {RecordCheckpoint} from '@0disoft/banora/checkpoint';
const draftController=new RecordController({size:5});
draftController.play({x:2,y:2});draftController.setComment('unfinished');
const checkpoint:RecordCheckpoint=draftController.createCheckpoint();
const draftRestored=new RecordController();
if (!parseRecordCheckpoint(checkpoint).ok || !draftRestored.loadCheckpoint(checkpoint).ok || !draftRestored.getState().dirty || draftRestored.getState().node.properties.C?.[0]!=='unfinished' || !Object.isFrozen(CHECKPOINT_SCHEMA)) throw Error('Packed headless checkpoint recovery failed');
draftController.dispose();draftRestored.dispose();
import {createShareLink, decodeShareLink} from '@0disoft/banora/share';
import {createStoneTexture} from '@0disoft/banora/textures';
if (!play(createPosition(), {x:0,y:0}).ok || !parseSgf('(;SZ[9])').ok) throw Error('Headless imports failed');
const controller = new RecordController();
if (createStoneTexture('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0ioAAAAASUVORK5CYII=').height !== 1) throw Error('Headless texture factory failed');
const link = createShareLink(controller.getState(),'https://example.test/board/');
if (!link.ok || !decodeShareLink(link.value).ok) throw Error('Headless share subpath failed');
controller.dispose();
const size = {width:5,height:9}, transform = {rotation:90 as const, flipX:true};
const ko:RulePolicy['ko']='situational-superko';
const passing=createPosition({rules:getRuleProfile('aga-area').play});
if (!passing.rules.passStones || passing.passPrisoners.white!==0 || passing.consecutivePasses!==0) throw Error('Packed rule preset failed');
const score=scorePosition(passing,{profile:'aga-area',komi:0.5,handicap:3});
const report:ScoreSummary|undefined=score.ok ? score.value : undefined;
if (!report || report.white.total!==2.5 || report.black.total!==0 || report.passSequenceComplete) throw Error('Packed scoring subpath failed');
const definition:PuzzleDefinition={schemaVersion:'banora.puzzle/v1',id:'installed',title:'Installed puzzle',prompt:'Pass to finish.',
  sgf:'(;SZ[3])',rules:getRuleProfile('aga-area').play,tree:{id:'root',children:[{id:'pass',move:null,response:'reply',children:[{id:'reply',move:null,result:'correct'}]}]}};
const puzzle=new PuzzleSession(definition),puzzleEvents:PuzzleEvent[]=[];
puzzle.onEvent(event => puzzleEvents.push(event));puzzle.pass();
if (puzzle.getState().status!=='correct' || puzzle.getState().position.passPrisoners.white!==1 || puzzleEvents[0]?.type!=='answer') throw Error('Packed headless puzzle transition failed');
puzzle.restart();if (puzzle.getState().attempts!==0 || puzzle.getState().position.moveNumber!==0) throw Error('Packed puzzle restart failed');
puzzle.dispose();
${
  supportsPairedGrowth
    ? `import {compareAssignmentGrowth} from '@0disoft/banora/course';
if(typeof compareAssignmentGrowth!=='function')throw Error('Missing assignment comparison');`
    : ''
}
${
  supportsPracticeBatch
    ? `import {createPracticePuzzles} from '@0disoft/banora/puzzle';
import {analysisVariationLimit,isAnalysisProviderId,isAnalysisRequestLimits} from '@0disoft/banora/analysis';
const exercises=createPracticePuzzles({sgf:'(;SZ[9];B[aa])'},[{id:'a',title:'A',prompt:'Play',approved:[[null]]},{id:'b',title:'B',prompt:'Play',initial:{gameIndex:0,path:[0]},approved:[[null]]}]);
if(exercises.length!==2 || analysisVariationLimit(0)!==1 || !isAnalysisProviderId('katago') || isAnalysisRequestLimits({})) throw Error('Packed practice batch failed');
`
    : ''
}
${
  supportsTraining
    ? `import {createPracticePuzzle,recordPracticeAttempt} from '@0disoft/banora/puzzle';
const training=new PuzzleSession(createPracticePuzzle({sgf:'(;SZ[9])',title:'Test',id:'practice',prompt:''},[[null],[{x:1,y:1}]]));
if(!training.pass().ok||training.getState().status!=='correct'||recordPracticeAttempt(undefined,'correct',50).stage!==1)throw Error('Installed practice exports failed');
training.dispose();`
    : ''
}
const analysisRecord=new RecordController({size:5});
const analysisProvider:AnalysisProvider={id:'installed',async analyze(request,cancellation:AnalysisCancellation) {
  if (cancellation.cancelled || request.context.moves.length!==0) throw Error('Unexpected installed analysis context');
  return {requestId:request.id,contextKey:request.context.key,root:{winProbabilityBlack:0.5,scoreLeadBlack:0,visits:10},
    candidates:[{move:null,rank:0,principalVariation:[null],winProbabilityBlack:0.5,scoreLeadBlack:0,visits:10}]};
}};
const analysis=new AnalysisSession(analysisRecord,analysisProvider,{profile:'japanese-territory'});
if (analysis.getState().status!=='idle' || !(await analysis.request()).ok || analysis.getState().result?.candidates[0]?.move!==null) throw Error('Packed headless analysis failed');
${
  supportsReviewPlan
    ? `import {AnalysisReview,AnalysisReviewCache,type ReviewSelection} from '@0disoft/banora/analysis';
const cache=new AnalysisReviewCache();
const selection:ReviewSelection={indices:[0],budget:32};
const identity={engine:'fixture',executableSha256:'a'.repeat(64),configSha256:'b'.repeat(64),modelSha256:'c'.repeat(64)};
for(const origin of ['live','cache']){
 const pass=new AnalysisReview(analysisRecord,{profile:'japanese-territory'},{maxVisits:32});
 if(pass.plan(selection).visits!==32)throw Error('Packed visit plan failed');
 await pass.run(analysisProvider,identity,undefined,{...selection,cache});
 if(pass.rows[0]?.origin!==origin||pass.mistakes().length)throw Error('Packed review reuse failed');
}
cache.clear();
if(cache.size)throw Error('Packed cache retained answers');
${
  reviewDiagnostics
    ? `import type {ReviewReuseDiagnostic} from '@0disoft/banora/analysis';
import {DocumentSession} from '@0disoft/banora/automation';
const a38 = DocumentSession.fromSgf('(;SZ[9])');
const snap38 = a38.getSnapshot();
const original38=AnalysisReview.forRevision(snap38,{profile:'japanese-territory'},{maxVisits:32});
await original38.run(analysisProvider,identity);
a38.transact({transactionId:'annotate',baseRevision:snap38.revisionId,operations:[{op:'comment',text:'note'}]});
const rebased38=original38.rebaseRevision(a38.getSnapshot(),{profile:'japanese-territory'});
const diagnosis:readonly ReviewReuseDiagnostic[]=rebased38.reuseDiagnostics;
if(diagnosis[0]?.outcome!=='reused'||diagnosis[0].sources[0]?.revisionId!==snap38.revisionId)throw Error('Packed review diagnostics failed');`
    : ''
}`
    : ''
}
analysis.dispose();if (!analysisRecord.play({x:0,y:0}).ok) throw Error('Analysis disposed its borrowed record');analysisRecord.dispose();
const kataRecord=new RecordController({size:5});
let kataLine='';const kataTransport:KataGoTransport={sendLine(line){kataLine=line;}};
const kataProvider=new KataGoProvider(kataTransport,{perspective:'black'});
const kataSession=new AnalysisSession(kataRecord,kataProvider,{profile:'japanese-territory'});
const kataPending=kataSession.request();const kataQuery=JSON.parse(kataLine);
if (kataQuery.boardXSize!==5 || typeof createKataGoQuery!=='function') throw Error('Packed KataGo query failed');
kataProvider.receiveLine(JSON.stringify({id:kataQuery.id,turnNumber:0,isDuringSearch:false,
  rootInfo:{currentPlayer:'B',winrate:0.7,scoreLead:2,visits:100},
  moveInfos:[{move:'C3',order:0,winrate:0.8,scoreLead:3,visits:90,pv:['C3']}]}));
if (!(await kataPending).ok || kataSession.getState().result?.candidates[0]?.move?.x!==2) throw Error('Packed KataGo JSON integration failed');
kataSession.dispose();kataProvider.dispose();if (!kataRecord.play({x:0,y:0}).ok) throw Error('KataGo disposed its borrowed record');kataRecord.dispose();
const repetition=new RecordController({sgf:'(;SZ[5]AW[bb][ac][cc][bd]AB[ab][ba][cb];B[bc];W[];B[])',rules:{ko}});
for (let i=0;i<3;i++) repetition.next();
const before=repetition.getState(),history:RepetitionHistory|null=before.position.repetitionHistory;
const rejected=repetition.play({x:1,y:1});
if (rejected.ok || rejected.reason!=='superko' || repetition.getState()!==before || history?.size!==3) throw Error('Packed superko history/rejection failed');
repetition.setSetup([],'white');
if (!repetition.play({x:1,y:1}).ok) throw Error('Packed superko setup epoch failed');
repetition.dispose();
const shown = toDisplayPoint({x:1,y:2},size,transform);
if (toLogicalPoint(shown,size,transform).x !== 1) throw Error('Headless geometry subpath failed');
`,
);
await writeFile(
  resolve(directory, 'headless-tsconfig.json'),
  JSON.stringify({
    extends: resolve(root, 'tsconfig.json'),
    compilerOptions: { types: [], lib: ['ES2022'] },
    include: ['headless.ts'],
  }),
);
run(
  [process.execPath, 'run', 'typecheck', '--project', resolve(directory, 'headless-tsconfig.json')],
  root,
);
run(['node', resolve(directory, 'headless.ts')], directory);
// Node 24 can strip erasable types, so the exact typed consumer runs against the
// installed tarball rather than source files or workspace symlinks.
console.log(run(['node', resolve(directory, 'consumer.ts')], directory).trim());
const installed = JSON.parse(
  await readFile(resolve(directory, 'node_modules/@0disoft/banora/package.json'), 'utf8'),
);
if (installed.dependencies && Object.keys(installed.dependencies).length)
  throw new Error('Unexpected SDK runtime dependencies');
await readFile(resolve(directory, 'node_modules/@0disoft/banora/LICENSE'));
const globalDirectory = resolve(directory, 'node_modules/@0disoft/banora/dist');
const browserSource = await readFile(resolve(globalDirectory, 'banora.global.js'), 'utf8');
const browserLicense = await readFile(
  resolve(directory, 'node_modules/@0disoft/banora/LICENSE'),
  'utf8',
);
if (!browserSource.includes(browserLicense.trim()))
  throw new Error('Standalone browser distribution lost its MIT notice');
await writeFile(
  resolve(directory, 'global-consumer.ts'),
  `/// <reference path="./node_modules/@0disoft/banora/dist/banora.global.d.ts" />
const model = new Banora.RecordController({size:9});
model.setConnection({x:0,y:0}, {x:1,y:1}, 'arrow');
const viewer: typeof Banora.mountViewer = Banora.mountViewer;
model.dispose();
`,
);
await writeFile(
  resolve(directory, 'global-tsconfig.json'),
  JSON.stringify({
    extends: resolve(root, 'tsconfig.json'),
    compilerOptions: { types: [], skipLibCheck: false },
    include: ['global-consumer.ts'],
  }),
);
run(
  [process.execPath, 'run', 'typecheck', '--project', resolve(directory, 'global-tsconfig.json')],
  root,
);
await writeFile(
  resolve(directory, 'global-consumer.js'),
  `import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const context = {TextEncoder, TextDecoder, console};
runInNewContext(readFileSync(${JSON.stringify(resolve(globalDirectory, 'banora.global.js'))}, 'utf8'), context);
if (typeof context.Banora?.mountViewer !== 'function') throw Error('Missing global viewer');
const evidence=new context.Banora.DiagnosticJournal();
evidence.record({operation:'search',status:'success'});
if (evidence.createReport().schemaVersion!=='banora.diagnostics/v1') throw Error('Missing global diagnostics');
const executed=context.Banora.diagnoseAutomation({schemaVersion:'banora.automation/v1',kind:'record',size:5,operations:[{op:'play',point:{x:0,y:0}},{op:'play',point:{x:0,y:0}}]});
if (executed.ok || executed.operationIndex!==1 || executed.diagnostics.events.at(-1).failure.code!=='occupied' || 'sgf' in executed) throw Error('Classic diagnostic execution failed');
const model = new context.Banora.RecordController({size:9});
if (!model.play({x:0,y:0}).ok || model.getState().position.moveNumber !== 1) throw Error('Classic artifact failed');
if (!context.Banora.renderDiagramSvg(model.getState(),{moveNumbers:true}).includes('data-move-number="1"')) throw Error('Classic headless diagram failed');
model.dispose(); console.log('Packed classic global and ambient declarations passed');
`,
);
console.log(run(['node', resolve(directory, 'global-consumer.js')], directory).trim());
console.log(`Packed declarations, entrypoints and license checked in ${directory}`);
