import { appendFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';

export interface CheckPlan {
  readonly mode: 'docs' | 'code';
  readonly browser: readonly string[];
  readonly adapters: boolean;
  readonly starter: boolean;
  readonly audit: boolean;
  readonly upgrade?: true;
}
const focused: readonly [RegExp, string][] = [
  [/^scripts\/(browser-zoom\.ts|zoom-scenario\.js)$/, '--zoom-only'],
  [/^scripts\/(tree-navigation|viewer-tree)-scenario\.js$/, '--tree-only'],
  [/^scripts\/hover-scenario\.js$/, '--hover-only'],
  [/^scripts\/browser-performance-scenario\.js$/, '--performance-only'],
  [/^scripts\/study-performance(\.ts|-fixture\.ts|-scenario\.js)$/, '--study-performance-only'],
  [
    /^(packages\/sdk\/(?:src|test)\/course|packages\/cli\/src\/course\.ts|examples\/studio\/course[.-]|scripts\/course(?:-recovery|-learning|-retry|-library|-preview|-results)?-scenario\.js$)/,
    '--course-only',
  ],
  [
    /^(packages\/sdk\/(src\/study-|test\/study-project\.test\.ts$)|examples\/studio\/study-project-|scripts\/study-project-scenario\.js$)/,
    '--study-only',
  ],
  [/^scripts\/browser-memory(-scenario\.js|\.ts|\.test\.ts)$/, '--memory-only'],
  [/^scripts\/accessibility-scenario\.js$/, '--accessibility-only'],
  [
    /^(examples\/studio\/(diagnostics|support-controls)\.ts|scripts\/(support-scenario\.js|studio-diagnostics\.test\.ts))$/,
    '--support-only',
  ],
  [
    /^(examples\/studio\/(search-controls|selection-tools|katago-diagnostics)\.ts|scripts\/(search|studio-katago)-scenario\.js)$/,
    '--search-only',
  ],
  [
    /^(examples\/studio\/(preferences|preference-controls)\.ts$|scripts\/preferences(-scenario\.js|\.test\.ts)$)/,
    '--preferences-only',
  ],
  [
    /^(examples\/studio\/(draft-session|draft-save-client|draft-save-worker|recovery-controls)\.ts$|scripts\/(recovery-scenario\.js|draft-(store|session)\.test\.ts)$)/,
    '--recovery-only',
  ],
  [
    /^(packages\/sdk\/(src\/analysis-review\.ts|test\/analysis-review\.test\.ts)|packages\/cli\/src\/katago-host\/[\w-]+\.ts|examples\/studio\/(game-review|review-journal|review-practice|training-teaching|training-puzzle(?:-worker)?|training-batch|training-session|training-checkpoint|training-store|personal-training|katago-connection|katago-diagnostics)\.ts|examples\/katago-cli\/studio(?:-profiles|-preflight)?\.ts|scripts\/(game-review|review-recovery|review-library|review-practice|training-batch)-scenario\.js)$/,
    '--review-only',
  ],
  [
    /^(packages\/sdk\/src\/analysis|examples\/analysis\/|scripts\/analysis(?:-locale)?-scenario\.js$)/,
    '--analysis-only',
  ],
  [
    /^(packages\/sdk\/src\/puzzle|examples\/puzzle\/|scripts\/puzzle(?:-locale)?-scenario\.js$)/,
    '--puzzle-only',
  ],
  [/^(packages\/sdk\/src\/playback|scripts\/playback-scenario\.js$)/, '--playback-only'],
  [
    /^(packages\/sdk\/src\/(locale|board-notice)|examples\/ui-|scripts\/(locale|touch-labels|board-notices)-scenario\.js$)/,
    '--locale-only',
  ],
  [
    /^(packages\/sdk\/src\/scoring|examples\/scoring-controls|scripts\/scoring-scenario\.js$)/,
    '--scoring-only',
  ],
  [
    /^(packages\/sdk\/src\/share|examples\/sharing-controls|scripts\/share-scenario\.js$)/,
    '--share-only',
  ],
  [
    /^(packages\/sdk\/src\/placement-animation|scripts\/animation-(consumer-)?scenario\.js$)/,
    '--animation-only',
  ],
  [
    /^(packages\/sdk\/src\/(stone-textures|texture-loader|textures)|examples\/texture-controls|scripts\/texture-(consumer-)?scenario\.js$)/,
    '--texture-only',
  ],
  [/^(examples\/studio\/board-menu\.ts$|scripts\/menu-scenario\.js$)/, '--menu-only'],
];
export function planChecks(paths: readonly string[] | null): CheckPlan {
  if (paths && paths.length && paths.every((path) => /\.(md|mmd)$/.test(path)))
    return { mode: 'docs', browser: [], adapters: false, starter: false, audit: false };
  if (!paths || !paths.length)
    return {
      mode: 'code',
      browser: ['all'],
      adapters: true,
      starter: true,
      audit: true,
      upgrade: true,
    };
  const browser = new Set<string>();
  let adapters = false,
    starter = false,
    audit = false,
    upgrade = false;
  for (const path of paths.map((path) => path.replaceAll('\\', '/'))) {
    if (/\.(md|mmd)$/.test(path)) continue;
    const upgradeRunner = /^scripts\/(?:fixtures\/)?release-upgrade[.-]/.test(path);
    upgrade ||= upgradeRunner || /^packages\/(sdk|cli|react|vue|svelte)\/package\.json$/.test(path);
    if (path === 'bun.lock' || /(^|\/)package\.json$/.test(path)) {
      audit = true;
      adapters = true;
      starter = true;
      browser.add('all');
    } else if (/^packages\/(react|vue|svelte)\//.test(path)) {
      adapters = true;
      browser.add('all');
    } else if (
      path.startsWith('examples/standalone/') ||
      /^scripts\/(packed-starter\.ts|starter-browser-smoke\.ts|starter-scenario\.js)$/.test(path)
    ) {
      starter = true;
    } else if (path === 'scripts/packed-adapters.ts') {
      adapters = true;
    } else if (
      [
        '.github/workflows/prepare-release.yml',
        '.github/workflows/publish.yml',
        '.github/workflows/pages.yml',
      ].includes(path)
    ) {
      // Manual-only orchestration; source/runtime changes in the same diff still select their gates.
    } else if (path === 'scripts/build-adapters.ts' || path.startsWith('.github/workflows/')) {
      adapters = true;
      starter = true;
      browser.add('all');
    } else if (
      upgradeRunner ||
      /^scripts\/(packed-consumer|packed-cli|build-cli)\.ts$/.test(path)
    ) {
      // These commands already execute inside check.
    } else if (/^packages\/cli\//.test(path) || /^packages\/sdk\/test\//.test(path)) {
      // Installed CLI and SDK tests are already part of check.
    } else {
      const match = focused.find(([pattern]) => pattern.test(path));
      if (path === 'packages/sdk/src/widget-messages.ts') {
        browser.add('--puzzle-only');
        browser.add('--analysis-only');
      } else if (/^examples\/studio\/study-project-(?:client|jobs|worker)\.ts$/.test(path)) {
        browser.add('--study-only');
        browser.add('--course-only');
      } else if (/^examples\/studio\/draft-(?:store|errors)\.ts$/.test(path)) {
        browser.add('--recovery-only');
        browser.add('--course-only');
      } else if (match) browser.add(match[1]);
      else if (path.startsWith('packages/sdk/src/katago')) browser.add('--analysis-only');
      else if (
        /^(scripts\/(ci|security|repository-policy|development|operations|performance|release|release-test-fixtures|release-check|source-backup|registry-health|registry-transport|registry-read|registry-process|publication|publication-plan|publication-candidate|channel-plan|consumer-recovery|package-compatibility|demo-recovery|demo-archive|demo-health|demo-backup|demo-backup-contract)(\.test)?\.ts|scripts\/consumer-recovery-probe\.js$|config\/|\.github\/dependabot\.yml)/.test(
          path,
        )
      ) {
        // Local policy/planner tests and security gates cover these changes.
      } else browser.add('all');
    }
  }
  return {
    mode: 'code',
    browser: browser.has('all') ? ['all'] : [...browser].sort(),
    adapters,
    starter,
    audit,
    ...(upgrade && { upgrade: true as const }),
  };
}
export function changedPaths(base?: string, head = 'HEAD'): string[] | null {
  if (!base || /^0+$/.test(base)) return null;
  const commit = (ref: string): string | null => {
    const result = spawnSync(
      'git',
      ['rev-parse', '--verify', '--end-of-options', `${ref}^{commit}`],
      { encoding: 'utf8', timeout: 5000 },
    );
    return result.status === 0 && /^[a-f\d]{40,64}\s*$/.test(result.stdout)
      ? result.stdout.trim()
      : null;
  };
  const before = commit(base),
    after = commit(head);
  if (!before || !after) return null;
  const changed = spawnSync(
    'git',
    ['diff', '--name-only', '--no-renames', '-z', before, after, '--'],
    { encoding: 'utf8', timeout: 5000 },
  );
  return changed.status === 0 ? changed.stdout.split('\0').filter(Boolean) : null;
}
export function commandsFor(plan: CheckPlan): string[][] {
  const commands =
    plan.mode === 'docs'
      ? [
          ['run', 'format'],
          ['run', 'docs'],
          ['run', 'security:files'],
        ]
      : [
          ['run', 'check'],
          ['run', 'security:files'],
        ];
  if (plan.audit) commands.push(['run', 'security:deps']);
  if (plan.upgrade) commands.push(['scripts/release-upgrade.ts']);
  // check already produced fresh SDK, adapter and CLI artifacts in this job.
  if (plan.adapters) commands.push(['scripts/packed-adapters.ts']);
  if (plan.browser.length) {
    commands.push(['run', 'build:examples:prepared']);
    for (const scope of plan.browser)
      commands.push(['scripts/browser-smoke.ts', ...(scope === 'all' ? [] : [scope])]);
  }
  if (plan.starter) commands.push(['scripts/packed-starter.ts', '--browser']);
  return commands;
}
if (import.meta.main) {
  const [intent, ...args] = process.argv.slice(2);
  let base: string | undefined,
    head = 'HEAD',
    output: string | undefined,
    dryRun = false;
  for (let index = 0; index < args.length; index++) {
    const key = args[index];
    if (key === '--dry-run') dryRun = true;
    else if (['--base', '--head', '--github-output'].includes(key!) && args[index + 1]) {
      const value = args[++index]!;
      if (key === '--base') base = value;
      else if (key === '--head') head = value;
      else output = value;
    } else
      throw Error(
        'Expected --base <commit>, --head <commit>, --github-output <file> or --dry-run.',
      );
  }
  if (intent !== 'plan' && intent !== 'run') throw Error('Expected CI plan or run.');
  const paths = changedPaths(base, head),
    plan = planChecks(paths),
    commands = commandsFor(plan);
  console.log(JSON.stringify({ paths, plan, commands }, null, 2));
  if (output)
    await appendFile(
      output,
      `browser=${plan.browser.length > 0 || plan.starter}\nmode=${plan.mode}\n`,
    );
  if (intent === 'run' && !dryRun) {
    for (const command of commands) {
      const child = Bun.spawn([process.execPath, ...command], {
        stdout: 'inherit',
        stderr: 'inherit',
      });
      const code = await child.exited;
      if (code) {
        process.exitCode = code;
        break;
      }
    }
  }
}
