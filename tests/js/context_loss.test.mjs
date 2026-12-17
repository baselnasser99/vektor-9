// The context-loss reload (stage.js reloadOnce): reloads once per tab session, and never throws or reloads where
// sessionStorage itself throws (some privacy modes).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reloadOnce } from '../../web/src/stage.js';

function setGlobals(storage) {
  const reloads = { count: 0 };
  Object.defineProperty(globalThis, 'sessionStorage', { value: storage, configurable: true, writable: true });
  Object.defineProperty(globalThis, 'location', { value: { reload: () => reloads.count++ }, configurable: true, writable: true });
  return reloads;
}

test('reloads once per tab session', () => {
  const kept = new Map();
  const reloads = setGlobals({ getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) });
  reloadOnce();
  reloadOnce();
  assert.equal(reloads.count, 1);
});

test('a throwing sessionStorage neither throws nor reloads', () => {
  const fail = () => { throw new DOMException('denied', 'SecurityError'); };
  const reloads = setGlobals({ getItem: fail, setItem: fail });
  assert.doesNotThrow(reloadOnce);
  assert.equal(reloads.count, 0);
});
