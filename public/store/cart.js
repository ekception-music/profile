// Cart shared by /store and /orders. Saved in localStorage; prices shown here are for display —
// the server works out the real total from the catalog at checkout.
(function () {
  const KEY = 'ekception-cart-v1';
  const listeners = new Set();
  let catalog = null;

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  function money(satang, cur) {
    const currency = (cur || catalog?.currency || 'thb').toUpperCase();
    const amount = satang / 100;
    return new Intl.NumberFormat(currency === 'THB' ? 'th-TH' : undefined, {
      style: 'currency', currency, minimumFractionDigits: amount % 1 ? 2 : 0,
    }).format(amount);
  }

  function read() {
    try {
      const items = JSON.parse(localStorage.getItem(KEY) || '[]');
      return Array.isArray(items) ? items.filter((i) => i && i.kind && i.id) : [];
    } catch { return []; }
  }
  function write(items) {
    localStorage.setItem(KEY, JSON.stringify(items));
    listeners.forEach((fn) => fn(items));
  }

  const cart = {
    items: read,
    has: (kind, id) => read().some((i) => i.kind === kind && i.id === id),
    add(kind, id) { if (!cart.has(kind, id)) write([...read(), { kind, id }]); },
    remove(kind, id) { write(read().filter((i) => !(i.kind === kind && i.id === id))); },
    toggle(kind, id) { cart.has(kind, id) ? cart.remove(kind, id) : cart.add(kind, id); },
    clear() { write([]); },
    onChange(fn) { listeners.add(fn); },
  };
  window.addEventListener('storage', (e) => { if (e.key === KEY) listeners.forEach((fn) => fn(read())); });

  // ── Catalog helpers (mirror netlify/functions/_lib/catalog.mjs) ──
  const findRelease = (id) => catalog.releases.find((r) => r.id === id);
  function findTrack(id) {
    for (const r of catalog.releases) { const t = r.tracks.find((x) => x.id === id); if (t) return { track: t, release: r }; }
    return null;
  }
  const findBundle = (id) => (catalog.bundles || []).find((b) => b.id === id);
  const bundleReleases = (b) => (b.releases === 'all' ? catalog.releases : b.releases.map(findRelease).filter(Boolean));
  function bundlePrice(b) {
    const full = bundleReleases(b).reduce((s, r) => s + r.price, 0);
    return { full, price: Math.round((full * (1 - (b.discount_percent || 0) / 100)) / 100) * 100 };
  }

  /** Cart lines with anything already covered by a bigger item marked as included. */
  function priceCart(items) {
    const covered = new Set();
    items.filter((i) => i.kind === 'bundle').forEach((i) => { const b = findBundle(i.id); if (b) bundleReleases(b).forEach((r) => covered.add(r.id)); });
    const ownedRelease = new Set(covered);
    items.filter((i) => i.kind === 'release').forEach((i) => ownedRelease.add(i.id));

    const lines = [];
    for (const item of items) {
      if (item.kind === 'bundle') {
        const b = findBundle(item.id); if (!b) continue;
        const rels = bundleReleases(b);
        lines.push({ item, title: b.title, sub: `Bundle · ${rels.length} releases`, cover: rels[0]?.cover, amount: bundlePrice(b).price });
      } else if (item.kind === 'release') {
        const r = findRelease(item.id); if (!r) continue;
        const inBundle = covered.has(r.id);
        lines.push({ item, title: r.title, sub: `${r.type} · ${r.year}`, cover: r.cover, amount: inBundle ? 0 : r.price, note: inBundle ? 'Included in your bundle' : '' });
      } else if (item.kind === 'track') {
        const f = findTrack(item.id); if (!f) continue;
        const inRelease = ownedRelease.has(f.release.id);
        lines.push({ item, title: f.track.title, sub: `Track · ${f.release.title}`, cover: f.release.cover, amount: inRelease ? 0 : f.track.price, note: inRelease ? 'Included with the full release' : '' });
      }
    }
    return { lines, total: lines.reduce((s, l) => s + l.amount, 0) };
  }

  // ── Drawer UI ──
  function mountDrawer() {
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div class="drawer-backdrop" data-close></div>
      <aside class="drawer" role="dialog" aria-modal="true" aria-labelledby="drawer-title" aria-hidden="true">
        <div class="drawer-head">
          <h2 id="drawer-title">Your Cart</h2>
          <button class="drawer-close" data-close aria-label="Close cart">✕</button>
        </div>
        <div class="drawer-body" id="cart-lines"></div>
        <div class="drawer-foot">
          <div class="drawer-total"><span>Total</span><span id="cart-total">—</span></div>
          <p class="drawer-fine">Pay securely by card or PromptPay. Your downloads (MP3 + WAV) appear straight after payment.</p>
          <button class="btn block" id="checkout-btn">Checkout →</button>
          <p class="drawer-error" id="checkout-error" role="alert"></p>
        </div>
      </aside>`;
    document.body.append(...wrap.children);
    document.querySelectorAll('[data-close]').forEach((el) => el.addEventListener('click', closeCart));
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeCart(); });
    document.getElementById('cart-lines').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-remove]');
      if (btn) cart.remove(btn.dataset.kind, btn.dataset.id);
    });
    document.getElementById('checkout-btn').addEventListener('click', checkout);
  }

  let lastFocus = null;
  function openCart() {
    lastFocus = document.activeElement;
    document.querySelector('.drawer').classList.add('open');
    document.querySelector('.drawer').setAttribute('aria-hidden', 'false');
    document.querySelector('.drawer-backdrop').classList.add('open');
    document.querySelector('.drawer-close').focus();
  }
  function closeCart() {
    const d = document.querySelector('.drawer');
    if (!d || !d.classList.contains('open')) return;
    d.classList.remove('open');
    d.setAttribute('aria-hidden', 'true');
    document.querySelector('.drawer-backdrop').classList.remove('open');
    if (lastFocus) lastFocus.focus();
  }

  function render() {
    const items = read();
    document.querySelectorAll('.cart-count').forEach((el) => { el.textContent = items.length; el.dataset.empty = String(!items.length); });
    if (!catalog) return;
    const { lines, total } = priceCart(items);
    const box = document.getElementById('cart-lines');
    box.innerHTML = lines.length
      ? lines.map((l) => `
        <div class="cart-line">
          ${l.cover ? `<img src="${esc(l.cover)}" alt="">` : '<span></span>'}
          <div>
            <div class="cart-line-title">${esc(l.title)}</div>
            <div class="cart-line-sub">${esc(l.sub)}</div>
            ${l.note ? `<div class="cart-line-note">${esc(l.note)}</div>` : ''}
          </div>
          <div class="cart-line-right">
            <div>${l.amount ? money(l.amount) : '—'}</div>
            <button class="cart-remove" data-remove data-kind="${esc(l.item.kind)}" data-id="${esc(l.item.id)}">Remove</button>
          </div>
        </div>`).join('')
      : '<p class="cart-empty">Your cart is empty.</p>';
    document.getElementById('cart-total').textContent = money(total);
    document.getElementById('checkout-btn').disabled = !lines.length;
  }

  async function checkout() {
    const btn = document.getElementById('checkout-btn');
    const err = document.getElementById('checkout-error');
    btn.disabled = true; btn.textContent = 'Opening secure checkout…'; err.textContent = '';
    try {
      const res = await fetch('/api/checkout', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: read() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.url) {
        if (data.error === 'unknown-item') {
          cart.remove('release', data.detail); cart.remove('track', data.detail); cart.remove('bundle', data.detail);
          throw new Error('Something in your cart is no longer for sale and was removed. Please check and try again.');
        }
        throw new Error('Checkout is unavailable right now. Please try again, or email ekception@gmail.com.');
      }
      window.location.href = data.url;
    } catch (e) {
      err.textContent = e.message;
      btn.disabled = false; btn.textContent = 'Checkout →';
    }
  }
  // Coming back from Stripe with the browser's Back button
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) { const b = document.getElementById('checkout-btn'); if (b) { b.textContent = 'Checkout →'; render(); } }
  });

  async function init() {
    mountDrawer();
    document.querySelectorAll('[data-open-cart]').forEach((b) => b.addEventListener('click', openCart));
    cart.onChange(render);
    render();
    catalog = await fetch('/store/catalog.json').then((r) => r.json());
    render();
    return catalog;
  }

  window.EkStore = { cart, money, esc, openCart, init, bundlePrice, bundleReleases, findTrack, get catalog() { return catalog; } };
})();
