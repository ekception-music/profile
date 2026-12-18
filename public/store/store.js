// Store page: renders the catalog, the free-listening player and add-to-cart buttons.
(async function () {
  const { cart, money, esc, openCart, bundlePrice, bundleReleases } = window.EkStore;

  const PLAY = '<svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M4 2l10 6-10 6z"/></svg>';
  const PAUSE = '<svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M3 2h4v12H3zM9 2h4v12H9z"/></svg>';

  let catalog;
  try {
    catalog = await window.EkStore.init();
  } catch {
    document.getElementById('releases').innerHTML = '<p>The store could not load. Please refresh the page.</p>';
    return;
  }

  if (new URLSearchParams(location.search).get('checkout') === 'cancelled') {
    const n = document.getElementById('notice');
    n.textContent = 'Checkout cancelled — your cart is still here whenever you\'re ready.';
    n.hidden = false;
  }

  // ── Render bundles ──
  const bundlesEl = document.getElementById('bundles');
  const bundles = (catalog.bundles || []).filter((b) => bundleReleases(b).length > 1);
  if (bundles.length) {
    bundlesEl.hidden = false;
    bundlesEl.innerHTML = bundles.map((b) => {
      const rels = bundleReleases(b);
      const { full, price } = bundlePrice(b);
      return `
        <article class="bundle">
          <div class="bundle-covers">${rels.slice(0, 3).map((r) => `<img src="${esc(r.cover)}" alt="">`).join('')}</div>
          <div>
            <p class="bundle-tag">${rels.length} releases · ${b.discount_percent}% off</p>
            <h3>${esc(b.title)}</h3>
            <p>${esc(b.description || '')}</p>
            <div class="bundle-buy">
              <span class="price">${money(price)}<s>${money(full)}</s></span>
              <button class="btn small" data-add="bundle" data-id="${esc(b.id)}">Add to cart</button>
            </div>
          </div>
        </article>`;
    }).join('');
  }

  // ── Render releases ──
  const queue = []; // every playable track, in page order
  document.getElementById('releases').innerHTML = catalog.releases.map((r) => {
    const singleBuy = r.tracks.length === 1 && r.tracks[0].price === r.price; // buying the track = buying the release
    const tracks = r.tracks.map((t) => {
      const qi = t.stream ? queue.push({ track: t, release: r }) - 1 : -1;
      return `
        <li class="track" data-track="${esc(t.id)}">
          ${qi >= 0 ? `<button class="track-play" data-play="${qi}" aria-label="Play ${esc(t.title)}">${PLAY}</button>` : '<span></span>'}
          <span class="track-name">${t.n}. ${esc(t.title)}</span>
          ${singleBuy ? '' : `<span class="track-price">${money(t.price)}</span>
          <button class="track-add" data-add="track" data-id="${esc(t.id)}" aria-label="Add ${esc(t.title)} to cart">Add</button>`}
        </li>`;
    }).join('');
    const firstQi = queue.findIndex((q) => q.release.id === r.id);
    const formats = Object.keys(r.files || {}).map((f) => f.toUpperCase()).join(' + ');
    return `
      <article class="release" id="${esc(r.id)}">
        <button class="cover-btn" ${firstQi >= 0 ? `data-play="${firstQi}"` : 'disabled'} aria-label="Play ${esc(r.title)}">
          <img src="${esc(r.cover)}" alt="${esc(r.title)} cover" loading="lazy">
          ${firstQi >= 0 ? `<span class="cover-play">${PLAY}</span>` : ''}
        </button>
        <p class="release-meta">${esc(r.type)} · ${esc(r.year)}</p>
        <h3>${esc(r.title)}</h3>
        ${r.description ? `<p class="release-desc">${esc(r.description)}</p>` : ''}
        <div class="release-buy">
          <div><div class="price">${money(r.price)}</div><div class="formats">${formats}</div></div>
          <button class="btn small" data-add="release" data-id="${esc(r.id)}">Add to cart</button>
        </div>
        ${!singleBuy ? `
        <details class="tracklist" ${r.tracks.length <= 3 ? 'open' : ''}>
          <summary>Tracklist · ${r.tracks.length} track${r.tracks.length > 1 ? 's' : ''}</summary>
          <ol class="tracks">${tracks}</ol>
        </details>` : `<ol class="tracks" style="border-top:0">${tracks}</ol>`}
      </article>`;
  }).join('');

  // ── Cart buttons ──
  function syncButtons() {
    document.querySelectorAll('[data-add]').forEach((b) => {
      const inCart = cart.has(b.dataset.add, b.dataset.id);
      b.setAttribute('aria-pressed', String(inCart));
      if (b.classList.contains('track-add')) b.textContent = inCart ? 'In cart' : 'Add';
      else { b.textContent = inCart ? 'In cart ✓' : 'Add to cart'; b.classList.toggle('in-cart', inCart); }
    });
    if (current >= 0) {
      const { track, release } = queue[current];
      const owned = cart.has('track', track.id) || cart.has('release', release.id);
      document.getElementById('pl-buy').textContent = owned ? 'In cart ✓' : `Buy · ${money(track.price)}`;
    }
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-add]');
    if (!b) return;
    const wasIn = cart.has(b.dataset.add, b.dataset.id);
    cart.toggle(b.dataset.add, b.dataset.id);
    if (!wasIn && !b.classList.contains('track-add')) openCart();
  });
  cart.onChange(syncButtons);

  // ── Player ──
  const audio = document.getElementById('pl-audio');
  const bar = document.getElementById('player');
  const seek = document.getElementById('pl-seek');
  const fmt = (s) => (isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '0:00');
  let current = -1;

  function play(i) {
    if (i < 0 || i >= queue.length) return;
    if (i === current) { audio.paused ? audio.play() : audio.pause(); return; }
    current = i;
    const { track, release } = queue[i];
    audio.src = `/api/play/${encodeURIComponent(track.id)}`;
    audio.play().catch(() => {});
    document.getElementById('pl-cover').src = release.cover;
    document.getElementById('pl-title').textContent = track.title;
    document.getElementById('pl-sub').textContent = `${catalog.artist} · ${release.title}`;
    bar.classList.add('open');
    document.documentElement.style.setProperty('--player-h', '76px');
    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({ title: track.title, artist: catalog.artist, album: release.title, artwork: [{ src: release.cover, sizes: '640x640' }] });
    }
    syncButtons();
    syncPlaying();
  }
  function syncPlaying() {
    const playing = !audio.paused;
    const id = current >= 0 ? queue[current].track.id : null;
    document.getElementById('pl-toggle').innerHTML = playing ? PAUSE : PLAY;
    document.getElementById('pl-toggle').setAttribute('aria-label', playing ? 'Pause' : 'Play');
    document.querySelectorAll('.track').forEach((li) => {
      const on = li.dataset.track === id;
      li.classList.toggle('is-playing', on);
      const btn = li.querySelector('.track-play');
      if (btn) btn.innerHTML = on && playing ? PAUSE : PLAY;
    });
    document.querySelectorAll('.cover-btn[data-play]').forEach((btn) => {
      const q = queue[btn.dataset.play];
      const on = playing && current >= 0 && q.release.id === queue[current].release.id;
      const icon = btn.querySelector('.cover-play');
      if (icon) icon.innerHTML = on ? PAUSE : PLAY;
    });
  }

  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-play]');
    if (!b) return;
    const i = Number(b.dataset.play);
    // Cover button toggles the release if it's already playing
    if (b.classList.contains('cover-btn') && current >= 0 && queue[current].release.id === queue[i].release.id) {
      audio.paused ? audio.play() : audio.pause();
      return;
    }
    play(i);
  });
  document.getElementById('pl-toggle').addEventListener('click', () => (audio.paused ? audio.play() : audio.pause()));
  document.getElementById('pl-prev').addEventListener('click', () => (audio.currentTime > 3 ? (audio.currentTime = 0) : play(current - 1)));
  document.getElementById('pl-next').addEventListener('click', () => play(current + 1));
  document.getElementById('pl-buy').addEventListener('click', () => {
    if (current < 0) return;
    const { track, release } = queue[current];
    // A single whose track costs the same as the release: buy the release (gets the ZIP too)
    if (release.tracks.length === 1 && track.price === release.price) cart.add('release', release.id);
    else cart.add('track', track.id);
    openCart();
  });
  audio.addEventListener('play', syncPlaying);
  audio.addEventListener('pause', syncPlaying);
  audio.addEventListener('ended', () => (current < queue.length - 1 ? play(current + 1) : syncPlaying()));
  audio.addEventListener('error', () => {
    document.getElementById('pl-sub').textContent = 'This track can\'t be streamed right now.';
  });
  audio.addEventListener('timeupdate', () => {
    document.getElementById('pl-cur').textContent = fmt(audio.currentTime);
    document.getElementById('pl-dur').textContent = fmt(audio.duration);
    if (audio.duration && !seek.matches(':active')) seek.value = String(Math.round((audio.currentTime / audio.duration) * 1000));
  });
  seek.addEventListener('input', () => { if (audio.duration) audio.currentTime = (seek.value / 1000) * audio.duration; });
  if ('mediaSession' in navigator) {
    navigator.mediaSession.setActionHandler('previoustrack', () => play(current - 1));
    navigator.mediaSession.setActionHandler('nexttrack', () => play(current + 1));
  }

  syncButtons();
  if (location.hash) document.querySelector(location.hash)?.scrollIntoView();
})();
