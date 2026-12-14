import test from 'node:test';
import assert from 'node:assert/strict';
import { v2PlayerHeaderLabel } from '../../src/features/yasuragi/lib/practice-v2-player-label.ts';

test('public and private v2 headers remain distinct in full and mini views', () => {
  assert.equal(v2PlayerHeaderLabel('public', false), 'YASURAGI');
  assert.equal(v2PlayerHeaderLabel('public', true), 'YASURAGI');
  assert.equal(v2PlayerHeaderLabel('private-preview', false), 'PRIVÁT LEJÁTSZÓPRÓBA · NEM PUBLIKÁLT');
  assert.equal(v2PlayerHeaderLabel('private-preview', true), 'PRIVÁT PRÓBA');
});
