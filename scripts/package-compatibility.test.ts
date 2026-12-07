import { expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { RELEASE_PACKAGES, RELEASE_PACKAGE_NAMES } from './release-artifacts.js';

test('release units agree and SDK peers stay within the tested minor', async () => {
  const sdk = JSON.parse(await readFile('packages/sdk/package.json', 'utf8'));
  expect(sdk.version).toMatch(/^\d+\.\d+\.\d+$/);
  const [major, minor] = sdk.version.split('.').map(Number) as [number, number];
  const start = `${major}.${minor}.0`;
  const end = `${major}.${minor + 1}.0`;
  const earlier = minor > 0 ? [`${major}.${minor - 1}.99`] : [];
  const lock = Bun.JSONC.parse(await readFile('bun.lock', 'utf8')) as {
    workspaces: Record<string, { version: string; peerDependencies: Record<string, string> }>;
  };
  for (const key of RELEASE_PACKAGES) {
    const metadata = JSON.parse(await readFile(`packages/${key}/package.json`, 'utf8'));
    expect(metadata.name).toBe(RELEASE_PACKAGE_NAMES[key]);
    expect(metadata.version).toBe(sdk.version);
    const locked = lock.workspaces[`packages/${key}`]!;
    expect(locked.version).toBe(metadata.version);
    if (key === 'sdk') continue;
    const peer = metadata.peerDependencies['@0disoft/banora'];
    expect(peer).toBe(`>=${start} <${end}`);
    expect(locked.peerDependencies['@0disoft/banora']).toBe(peer);
    for (const version of [start, sdk.version, `${major}.${minor}.1`, `${major}.${minor}.99`])
      expect(Bun.semver.satisfies(version, peer)).toBe(true);
    for (const version of [...earlier, `${start}-dev.0`, end, `${major + 1}.0.0`])
      expect(Bun.semver.satisfies(version, peer)).toBe(false);
  }
});
