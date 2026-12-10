import test from 'node:test';
import assert from 'node:assert/strict';
import { kclSourceMode } from '../../src/lib/kclWorkspace.ts';

test('local and public repository source selection fails closed on mixed flags', () => {
  assert.equal(kclSourceMode('yasuragi', {}), 'legacy');
  assert.equal(kclSourceMode('yasuragi', { KCL_LOCAL_MODE: '1', KCL_WORKSPACE_DIR: 'C:\\fixture' }), 'local');
  assert.equal(kclSourceMode('yasuragi', { KCL_YASURAGI_REPO_READ: '1' }), 'repo');
  assert.equal(kclSourceMode('yasuragi', { KCL_YASURAGI_GRADUAL_READ: '1' }), 'gradual');
  assert.equal(kclSourceMode('shiori', { KCL_SHIORI_REPO_READ: '1', KCL_YASURAGI_GRADUAL_READ: '1' }), 'repo');
  assert.throws(() => kclSourceMode('yasuragi', { KCL_YASURAGI_REPO_READ: '1', KCL_YASURAGI_GRADUAL_READ: '1' }), /conflict/i);
  assert.throws(() => kclSourceMode('yasuragi', { KCL_LOCAL_MODE: '1', KCL_YASURAGI_GRADUAL_READ: '1' }), /conflict/i);
  assert.throws(() => kclSourceMode('kaori', { KCL_LOCAL_MODE: '1', KCL_SHIORI_REPO_READ: '1' }), /conflict/i);
  assert.throws(() => kclSourceMode('kaori', { KCL_LOCAL_MODE: '1', NODE_ENV: 'production' }), /production/i);
});
