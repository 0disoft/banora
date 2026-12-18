import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { copyFile, mkdir, mkdtemp, readFile, realpath, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import {
  artifactParent,
  RELEASE_PACKAGES,
  RELEASE_PACKAGE_NAMES,
  verifyRelease,
} from './release-artifacts.js';
import type { ReleaseManifest } from './release-artifacts.js';
import baseline from './release-upgrade-baseline.json';

const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const bun = process.execPath;

function run(cwd: string, stage: string, ...command: string[]) {
  const result = Bun.spawnSync(command, {
    cwd,
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'pipe',
    timeout: 180_000,
  });
  if (result.exitCode !== 0) {
    writeFileSync(
      resolve(cwd, 'upgrade-check-failure.log'),
      Buffer.concat([result.stdout, result.stderr]),
      { mode: 0o600 },
    );
    throw new Error(`Upgrade check failed at ${stage}.`);
  }
  return result.stdout.toString();
}

type Family = { version: string; packages: string; manifest?: ReleaseManifest };

async function pack(root: string, directory: string): Promise<Family> {
  await mkdir(directory);
  let version = '';
  for (const name of RELEASE_PACKAGES) {
    const from = resolve(root, 'packages', name);
    const metadata = await Bun.file(resolve(from, 'package.json')).json();
    version ||= metadata.version;
    if (metadata.name !== RELEASE_PACKAGE_NAMES[name] || metadata.version !== version)
      throw new Error('Upgrade check requires a coherent package family.');
    run(
      from,
      'pack ' + name,
      bun,
      'pm',
      'pack',
      '--filename',
      resolve(directory, name + '.tgz'),
      '--ignore-scripts',
    );
  }
  return { version, packages: directory };
}

async function retained(directory: string, allowCandidate: boolean): Promise<Family> {
  const { manifest, directory: checked } = await verifyRelease(directory, allowCandidate);
  return {
    version: manifest.packages[0]!.version,
    packages: resolve(checked, 'packages'),
    manifest,
  };
}

export async function checkReleaseUpgrade(
  root: string,
  currentPath?: string,
  previousPath?: string,
) {
  const node = Bun.which('node');
  const npm = Bun.which('npm');
  if (!node || !npm || !/^v24\./.test(run(root, 'Node runtime', node, '--version')))
    throw new Error('Upgrade check requires Node 24 and npm.');
  // Windows npm.cmd can choose the Node binary beside the shim over the one on PATH.
  const npmCli =
    process.platform === 'win32'
      ? resolve(dirname(npm), 'node_modules/npm/bin/npm-cli.js')
      : await realpath(npm);
  const directory = await mkdtemp(resolve(await artifactParent(root, 'restores'), 'upgrade-'));
  const consumer = resolve(directory, 'consumer');
  const previousSource = resolve(directory, 'previous-source');
  await mkdir(consumer);
  await mkdir(previousSource);
  const retainedPrevious = previousPath ? await retained(previousPath, false) : undefined;
  const source = retainedPrevious?.manifest?.source.commit ?? baseline.commit;
  if (!/^[a-f0-9]{40}$/.test(source)) throw new Error('Invalid upgrade baseline commit.');
  const tar = resolve(directory, 'baseline.tar');
  run(
    root,
    'archive baseline source',
    'git',
    'archive',
    '-o',
    tar,
    source,
    ...(previousPath ? ['examples', 'package.json', 'packages/sdk/package.json'] : []),
  );
  run(directory, 'extract baseline source', 'tar', '-xf', tar, '-C', previousSource);

  const sourcePackage = await Bun.file(resolve(previousSource, 'packages/sdk/package.json')).json();
  if (sourcePackage.version !== (retainedPrevious?.version ?? baseline.version))
    throw new Error('The baseline source does not match its recorded version.');
  const candidate = currentPath
    ? await retained(currentPath, true)
    : await pack(root, resolve(directory, 'candidate'));
  let previous: Family;
  if (retainedPrevious) previous = retainedPrevious;
  else {
    run(
      previousSource,
      'install baseline build dependencies',
      bun,
      'install',
      '--frozen-lockfile',
      '--ignore-scripts',
    );
    run(previousSource, 'build previous SDK and adapters', bun, 'run', 'build:adapters');
    run(previousSource, 'build previous CLI', bun, 'scripts/build-cli.ts');
    previous = await pack(previousSource, resolve(directory, 'previous'));
  }
  if (
    Bun.semver.order(previous.version, '0.19.0') < 0 ||
    Bun.semver.order(previous.version, candidate.version) >= 0
  )
    throw new Error('Upgrade check requires an earlier package family at v0.19.0 or newer.');

  // Keep the exact same consumer source and dependency lock through both installs.
  run(directory, 'copy baseline consumer', 'tar', '-xf', tar, '-C', consumer, 'examples');
  const previousMetadata = await Bun.file(resolve(previousSource, 'package.json')).json();
  const dependencies: Record<string, string> = {};
  for (const name of Object.keys(previousMetadata.devDependencies)) {
    if (
      name === '@0disoft/saylo-core' ||
      name.startsWith('@fontsource') ||
      /^(?:@phosphor-icons\/core|@sveltejs\/vite-plugin-svelte|@types\/react(?:-dom)?|react(?:-dom)?|svelte|typescript|vite|vue)$/.test(
        name,
      )
    ) {
      const installed = await Bun.file(resolve(root, 'node_modules', name, 'package.json')).json();
      dependencies[name] = installed.version;
    }
  }
  await copyFile(
    resolve(root, 'scripts/fixtures/release-upgrade-probe.mjs'),
    resolve(consumer, 'probe.mjs'),
  );
  await copyFile(
    resolve(root, 'scripts/fixtures/release-upgrade-types.mts'),
    resolve(consumer, 'consumer.mts'),
  );
  const pkg = resolve(consumer, 'package.json');
  const sdkGlobal = resolve(consumer, 'packages/sdk/dist');
  await mkdir(sdkGlobal, { recursive: true });
  const install = async (family: Family, label: string) => {
    for (const member of RELEASE_PACKAGES) {
      const file = resolve(family.packages, member + '.tgz');
      const destination = resolve(consumer, label + '-' + member + '.tgz');
      await copyFile(file, destination);
      if (
        family.manifest &&
        hash(await readFile(destination)) !==
          family.manifest.files.find(({ path }) => path === 'packages/' + member + '.tgz')?.sha256
      )
        throw new Error('Upgrade check detected a changed package archive.');
      dependencies[RELEASE_PACKAGE_NAMES[member]] = './' + label + '-' + member + '.tgz';
    }
    await writeFile(pkg, JSON.stringify({ private: true, type: 'module', dependencies }));
    run(
      consumer,
      'install ' + label,
      node,
      npmCli,
      'install',
      '--strict-peer-deps',
      '--ignore-scripts',
      '--no-audit',
      '--no-fund',
      '--prefer-offline',
    );
    for (const key of RELEASE_PACKAGES) {
      const name = RELEASE_PACKAGE_NAMES[key];
      const metadata = await Bun.file(
        resolve(consumer, 'node_modules', name, 'package.json'),
      ).json();
      if (metadata.name !== name || metadata.version !== family.version)
        throw new Error('Upgrade check installed an unexpected package.');
    }
    await copyFile(
      resolve(consumer, 'node_modules', RELEASE_PACKAGE_NAMES.sdk, 'dist/banora.global.js'),
      resolve(sdkGlobal, 'banora.global.js'),
    );
    run(
      consumer,
      'typecheck ' + label,
      node,
      'node_modules/typescript/bin/tsc',
      '--ignoreConfig',
      '--noEmit',
      '--target',
      'ES2022',
      '--module',
      'ESNext',
      '--moduleResolution',
      'Bundler',
      '--skipLibCheck',
      'consumer.mts',
    );
    run(
      consumer,
      'build Studio and framework consumers ' + label,
      node,
      'node_modules/vite/bin/vite.js',
      'build',
      '--config',
      'examples/vite.config.ts',
    );
    run(consumer, 'round trip saved files ' + label, node, 'probe.mjs', label);
    console.log(
      `Installed ${family.version}, built the original consumer and checked its portable files.`,
    );
  };
  await install(previous, 'previous');
  await install(candidate, 'candidate');
  if (Bun.semver.order(candidate.version, '1.0.0') >= 0) {
    await install(previous, 'rollback');
  }
  return { previous: previous.version, candidate: candidate.version, platform: process.platform };
}

if (import.meta.main) {
  const flags = new Map<string, string>();
  const args = process.argv.slice(2);
  for (let index = 0; index < args.length; index += 2) {
    const key = args[index]!;
    const value = args[index + 1];
    if (
      !['--release-bundle', '--previous-bundle'].includes(key) ||
      !value ||
      value.startsWith('--') ||
      flags.has(key)
    )
      throw new Error('Expected [--release-bundle DIR] [--previous-bundle DIR].');
    flags.set(key, resolve(value));
  }
  console.log(
    await checkReleaseUpgrade(
      process.cwd(),
      flags.get('--release-bundle'),
      flags.get('--previous-bundle'),
    ),
  );
}
