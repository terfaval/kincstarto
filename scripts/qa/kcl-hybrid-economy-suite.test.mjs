import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Each suite gets its own process and loader; never mix the Shiori and KCL mocks.
const root = fileURLToPath(new URL('../../', import.meta.url));
const suites = [
  ['kcl-hybrid-blob-workspace', 4],
  ['kcl-hybrid-explicit-inventory', 3],
  ['kcl-hybrid-sync', 8],
  ['shiori-private-blob-economy', 4],
  ['shiori-private-state', 8],
  ['shiori-cover-legacy-economy', 2, 'shiori-cover-test-loader.mjs'],
  ['yasuragi-cover-cache-economy', 2],
  ['kcl-hybrid-blob-boundary', 1, 'kcl02-test-loader.mjs'],
];
for (const [name, minimum, loader] of suites) {
  test(name, () => {
    // Do not inherit credentials, external loaders, or production feature flags.
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
      /^(PATH|SYSTEMROOT|WINDIR|TEMP|TMP|TMPDIR|HOME|USERPROFILE|COMSPEC|PATHEXT)$/i.test(key)));
    const args = ['--experimental-strip-types'];
    if (loader) args.push('--experimental-loader', `./scripts/qa/${loader}`);
    args.push('--test', '--test-reporter=tap', `scripts/qa/${name}.test.mjs`);
    const result = spawnSync(process.execPath, args, { cwd: root, env, encoding: 'utf8', timeout: 60000, maxBuffer: 4 * 1024 * 1024 });
    const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`;
    assert.ifError(result.error);
    assert.equal(result.status, 0, output);
    assert.ok(Number(/^# pass (\d+)$/m.exec(output)?.[1]) >= minimum, output);
    assert.match(output, /^# fail 0$/m);
    assert.match(output, /^# skipped 0$/m);
    assert.match(output, /^# cancelled 0$/m);
    assert.match(output, /^# todo 0$/m);
  });
}
