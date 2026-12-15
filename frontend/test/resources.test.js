import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveResource } from '../src/config/resources.js';

test('resolveResource resolves explicit, param, and pathname CRM resources', () => {
  assert.equal(resolveResource('contacts', undefined, '/contacts'), 'contacts');
  assert.equal(resolveResource(undefined, 'companies', '/other'), 'companies');
  assert.equal(resolveResource(undefined, undefined, '/leads/65f1234567890abcdef12345'), 'leads');
  assert.equal(resolveResource(undefined, undefined, '/campaigns'), 'campaigns');
  assert.equal(resolveResource(undefined, undefined, '/unknown'), null);
});
