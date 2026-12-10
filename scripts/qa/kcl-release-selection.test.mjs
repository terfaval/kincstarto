import test from 'node:test';
import assert from 'node:assert/strict';
import { requestedKclModules } from '../../src/lib/kclReleaseSelection.ts';

test('submitted empty module selection stays empty; first open defaults to ready modules', () => {
  assert.deepEqual(requestedKclModules(undefined, undefined, ['shiori','kaori']), ['shiori','kaori']);
  assert.deepEqual(requestedKclModules(undefined, '1', ['shiori','kaori']), []);
  assert.deepEqual(requestedKclModules(['shiori','kaori'], '1', ['shiori','kaori']), ['shiori','kaori']);
  assert.deepEqual(requestedKclModules('shiori,kaori', '1', ['shiori','kaori']), ['shiori','kaori']);
});
