// Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveCart, entitlements, fileFor, bundlePrice, keysToMetadata, keysFromMetadata, CartError, catalog,
} from '../netlify/functions/_lib/catalog.mjs';

process.env.DOWNLOAD_SECRET = 'test-secret-that-is-long-enough';
const { signToken, verifyToken } = await import('../netlify/functions/_lib/tokens.mjs');

const cat = {
  currency: 'thb',
  artist: 'Test',
  releases: [
    { id: 'a', title: 'A', type: 'EP', year: 2020, price: 20000, files: { mp3: 'a.zip', wav: 'aw.zip' },
      tracks: [{ id: 'a1', n: 1, title: 'A1', price: 4900, files: { mp3: 'a1.mp3', wav: 'a1.wav' } },
               { id: 'a2', n: 2, title: 'A2', price: 4900, files: { mp3: 'a2.mp3' } }] },
    { id: 'b', title: 'B', type: 'Single', year: 2022, price: 5000, files: { mp3: 'b.zip' },
      tracks: [{ id: 'b1', n: 1, title: 'B1', price: 5000, files: { mp3: 'b1.mp3' } }] },
  ],
  bundles: [{ id: 'all', title: 'All', releases: 'all', discount_percent: 25 }],
};

test('real catalog file is valid', () => {
  assert.ok(catalog.releases.length > 0);
  const ids = new Set();
  for (const r of catalog.releases) {
    assert.ok(Number.isInteger(r.price) && r.price > 0, `${r.id} price`);
    for (const t of r.tracks) {
      assert.ok(!ids.has(t.id), `duplicate track id ${t.id}`);
      ids.add(t.id);
      assert.ok(Number.isInteger(t.price) && t.price > 0, `${t.id} price`);
    }
  }
});

test('prices come from the catalog, and tracks inside a bought release are free', () => {
  const { lines, keys } = resolveCart([{ kind: 'release', id: 'a' }, { kind: 'track', id: 'a1' }, { kind: 'track', id: 'b1' }], cat);
  assert.deepEqual(keys, ['r:a', 't:b1']);
  assert.equal(lines.reduce((s, l) => s + l.amount, 0), 20000 + 5000);
});

test('a bundle covers its releases and rounds to whole baht', () => {
  assert.deepEqual(bundlePrice(cat.bundles[0], cat), { full: 25000, price: 18800 });
  const { lines, keys } = resolveCart([{ kind: 'release', id: 'b' }, { kind: 'bundle', id: 'all' }, { kind: 'track', id: 'a2' }], cat);
  assert.equal(lines.length, 1);
  assert.equal(lines[0].amount, 18800);
  assert.deepEqual(keys.sort(), ['r:a', 'r:b']);
});

test('unknown or malformed items are rejected', () => {
  assert.throws(() => resolveCart([], cat), CartError);
  assert.throws(() => resolveCart([{ kind: 'release', id: 'nope' }], cat), CartError);
  assert.throws(() => resolveCart([{ kind: 'free', id: 'a' }], cat), CartError);
  assert.throws(() => resolveCart([{ kind: 'release', id: 'a', price: 1 }, null], cat), CartError);
});

test('downloads are only allowed for purchased items', () => {
  assert.equal(fileFor(['t:a1'], 't:a1', 'wav', cat).path, 'a1.wav');
  assert.equal(fileFor(['t:a1'], 't:a2', 'mp3', cat), null);
  assert.equal(fileFor(['t:a1'], 'r:a', 'mp3', cat), null);
  assert.equal(fileFor(['r:a'], 't:a2', 'mp3', cat).path, 'a2.mp3');
  assert.equal(fileFor(['r:a'], 't:a2', 'wav', cat), null, 'format not available');
  assert.equal(fileFor(['r:a'], 'r:a', 'wav', cat).path, 'aw.zip');
});

test('entitlements list releases with their tracks, without duplicates', () => {
  const items = entitlements(['r:a', 't:a1', 't:b1'], cat);
  assert.deepEqual(items.map((i) => i.key), ['r:a', 't:b1']);
  assert.equal(items[0].tracks.length, 2);
});

test('purchase keys survive Stripe metadata limits', () => {
  const keys = Array.from({ length: 120 }, (_, i) => `t:some-long-track-id-number-${i}`);
  const meta = keysToMetadata(keys);
  for (const v of Object.values(meta)) assert.ok(v.length <= 500);
  assert.ok(Object.keys(meta).length <= 50);
  assert.deepEqual(keysFromMetadata({ ...meta, other: 'x' }), keys);
});

test('tokens: valid, tampered, wrong type, expired', () => {
  const t = signToken({ t: 'dl', s: 'cs_test_123' }, 60);
  assert.equal(verifyToken(t, 'dl').s, 'cs_test_123');
  assert.equal(verifyToken(t, 'email'), null);
  const [body, sig] = t.split('.');
  const forged = Buffer.from(JSON.stringify({ t: 'dl', s: 'cs_other', exp: 9e9 })).toString('base64url');
  assert.equal(verifyToken(`${forged}.${sig}`, 'dl'), null);
  assert.equal(verifyToken(`${body}.x`, 'dl'), null);
  assert.equal(verifyToken(signToken({ t: 'dl' }, -1), 'dl'), null);
  assert.equal(verifyToken('garbage'), null);
});
