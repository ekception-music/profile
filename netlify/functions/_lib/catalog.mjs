// Catalog logic shared by every store function. The catalog file is the single
// source of truth for prices: the browser only sends item IDs, never amounts.
import catalog from '../../../public/store/catalog.json' with { type: 'json' };

export { catalog };

export const currency = catalog.currency || 'thb';

export function findRelease(id, cat = catalog) {
  return cat.releases.find((r) => r.id === id) || null;
}

export function findTrack(id, cat = catalog) {
  for (const release of cat.releases) {
    const track = release.tracks.find((t) => t.id === id);
    if (track) return { track, release };
  }
  return null;
}

export function findBundle(id, cat = catalog) {
  return (cat.bundles || []).find((b) => b.id === id) || null;
}

export function bundleReleases(bundle, cat = catalog) {
  if (bundle.releases === 'all') return cat.releases;
  return bundle.releases.map((id) => findRelease(id, cat)).filter(Boolean);
}

/** Bundle price: sum of its releases minus the discount, rounded to whole currency units. */
export function bundlePrice(bundle, cat = catalog) {
  const full = bundleReleases(bundle, cat).reduce((sum, r) => sum + r.price, 0);
  const discounted = full * (1 - (bundle.discount_percent || 0) / 100);
  return { full, price: Math.round(discounted / 100) * 100 };
}

/**
 * Turn cart items ({kind, id}) into Stripe line items plus the purchase keys to
 * store on the order. Anything already covered by a larger item is dropped, so
 * nobody pays twice for the same song.
 *   keys: "r:<releaseId>" for a whole release, "t:<trackId>" for a single track.
 */
export function resolveCart(items, cat = catalog) {
  if (!Array.isArray(items) || items.length === 0) throw new CartError('empty-cart');
  if (items.length > 100) throw new CartError('too-many-items');

  const bundles = new Map();
  const releases = new Map();
  const tracks = new Map();

  for (const item of items) {
    if (!item || typeof item.id !== 'string') throw new CartError('bad-item');
    if (item.kind === 'bundle') {
      const b = findBundle(item.id, cat);
      if (!b) throw new CartError('unknown-item', item.id);
      bundles.set(b.id, b);
    } else if (item.kind === 'release') {
      const r = findRelease(item.id, cat);
      if (!r) throw new CartError('unknown-item', item.id);
      releases.set(r.id, r);
    } else if (item.kind === 'track') {
      const found = findTrack(item.id, cat);
      if (!found) throw new CartError('unknown-item', item.id);
      tracks.set(found.track.id, found);
    } else {
      throw new CartError('bad-item');
    }
  }

  const coveredByBundle = new Set();
  for (const b of bundles.values()) bundleReleases(b, cat).forEach((r) => coveredByBundle.add(r.id));

  const lines = [];
  const keys = new Set();

  for (const b of bundles.values()) {
    const { price } = bundlePrice(b, cat);
    const rels = bundleReleases(b, cat);
    lines.push({ name: `${b.title} (bundle)`, amount: price, image: rels[0]?.cover });
    rels.forEach((r) => keys.add(`r:${r.id}`));
  }
  for (const r of releases.values()) {
    if (coveredByBundle.has(r.id)) continue;
    lines.push({ name: `${r.title} — ${r.type}`, amount: r.price, image: r.cover });
    keys.add(`r:${r.id}`);
  }
  for (const { track, release } of tracks.values()) {
    if (keys.has(`r:${release.id}`)) continue;
    lines.push({ name: `${track.title} (from ${release.title})`, amount: track.price, image: release.cover });
    keys.add(`t:${track.id}`);
  }

  return { lines, keys: [...keys] };
}

/** Everything a set of purchase keys gives access to, ready for the downloads page. */
export function entitlements(keys, cat = catalog) {
  const out = [];
  const ownedReleases = new Set();
  for (const key of keys) {
    if (key.startsWith('r:')) {
      const r = findRelease(key.slice(2), cat);
      if (!r) continue;
      ownedReleases.add(r.id);
      out.push({
        key,
        kind: 'release',
        title: r.title,
        subtitle: `${r.type} · ${r.year}`,
        cover: r.cover,
        formats: Object.keys(r.files || {}),
        tracks: r.tracks.map((t) => ({ key: `t:${t.id}`, n: t.n, title: t.title, formats: Object.keys(t.files || {}) })),
      });
    }
  }
  for (const key of keys) {
    if (key.startsWith('t:')) {
      const found = findTrack(key.slice(2), cat);
      if (!found || ownedReleases.has(found.release.id)) continue;
      out.push({
        key,
        kind: 'track',
        title: found.track.title,
        subtitle: `from ${found.release.title}`,
        cover: found.release.cover,
        formats: Object.keys(found.track.files || {}),
      });
    }
  }
  return out;
}

/** Can someone who bought `keys` download `itemKey`? Returns the file record or null. */
export function fileFor(keys, itemKey, format, cat = catalog) {
  const owned = new Set(keys);
  if (itemKey.startsWith('r:')) {
    const r = findRelease(itemKey.slice(2), cat);
    if (!r || !owned.has(itemKey) || !r.files?.[format]) return null;
    return { path: r.files[format], name: `${cat.artist} - ${r.title} (${format.toUpperCase()})` };
  }
  if (itemKey.startsWith('t:')) {
    const found = findTrack(itemKey.slice(2), cat);
    if (!found || !found.track.files?.[format]) return null;
    if (!owned.has(itemKey) && !owned.has(`r:${found.release.id}`)) return null;
    return { path: found.track.files[format], name: `${cat.artist} - ${found.track.title}` };
  }
  return null;
}

/** Stripe metadata values max out at 500 characters, so long key lists are split. */
export function keysToMetadata(keys) {
  const meta = {};
  let chunk = '';
  let i = 0;
  for (const key of keys) {
    if (chunk && chunk.length + key.length + 1 > 490) {
      meta[`items_${i++}`] = chunk;
      chunk = '';
    }
    chunk = chunk ? `${chunk},${key}` : key;
  }
  if (chunk) meta[`items_${i}`] = chunk;
  return meta;
}

export function keysFromMetadata(metadata = {}) {
  return Object.keys(metadata)
    .filter((k) => /^items_\d+$/.test(k))
    .sort((a, b) => Number(a.slice(6)) - Number(b.slice(6)))
    .flatMap((k) => metadata[k].split(','))
    .filter(Boolean);
}

export class CartError extends Error {
  constructor(code, detail) {
    super(code);
    this.code = code;
    this.detail = detail;
  }
}
