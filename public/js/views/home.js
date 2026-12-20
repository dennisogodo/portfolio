import { html, api } from '../lib.js';
import { state, loadCategories } from '../store.js';
import { gigGrid, skeletonGrid } from '../components.js';

export async function render(main) {
  const cats = await loadCategories().catch(() => state.categories);
  main.innerHTML = html`
    <section class="hero">
      <div class="container">
        <h1>Print anything, from trusted printers anywhere.</h1>
        <p>Compare prices from local and international print shops, chat directly about your job, get a custom quote, and order — all in one place.</p>
        <form class="hero-search" id="hero-search" role="search">
          <input name="q" placeholder="Try “business cards”, “banner Accra”, “3D print”…" aria-label="Search print services">
          <button class="btn lg">Search</button>
        </form>
        <div class="popular"><span>Popular:</span>
          <a href="#/search?category=business-cards">Business cards</a>
          <a href="#/search?category=apparel">T‑shirts</a>
          <a href="#/search?category=banners-signage">Banners</a>
          <a href="#/search?category=3d-printing">3D printing</a>
          <a href="#/search?category=packaging">Packaging</a>
        </div>
      </div>
    </section>

    <div class="container">
      <section class="section">
        <div class="section-head"><h2>Browse by print job</h2><a class="link" href="#/search">See all services →</a></div>
        <div class="cat-grid">
          ${cats.map(
            (c) => html`<a class="card cat-tile" href="#/search?category=${c.id}">
              <span class="ico" style="background:${c.color}22">${c.icon}</span>
              <b>${c.name}</b><span class="small muted">${c.count} ${c.count === 1 ? 'service' : 'services'}</span></a>`
          )}
        </div>
      </section>

      <section class="section">
        <div class="section-head"><h2>Top‑rated print services</h2><a class="link" href="#/search?sort=rating">More →</a></div>
        <div id="top">${skeletonGrid(4)}</div>
      </section>

      <section class="section">
        <h2>How it works</h2>
        <div class="steps">
          <div class="card pad step"><div class="num">1</div><h3>Find a printer</h3><p class="muted">Filter by job type, price, delivery time and whether they ship to your country.</p></div>
          <div class="card pad step"><div class="num">2</div><h3>Chat & share files</h3><p class="muted">Message the printer, send artwork (PDF, AI, PNG, STL…) and get a custom offer.</p></div>
          <div class="card pad step"><div class="num">3</div><h3>Order & track</h3><p class="muted">Order a package or accept an offer, follow production and shipping, then leave a review.</p></div>
        </div>
      </section>

      <section class="section">
        <div class="section-head"><h2>Fresh on PrintBazaar</h2><a class="link" href="#/search?sort=newest">More →</a></div>
        <div id="new">${skeletonGrid(4)}</div>
      </section>

      ${state.user?.role !== 'printer'
        ? html`<section class="section cta">
            <div><h2 style="margin:0 0 6px">Own a print shop?</h2><p style="margin:0;opacity:.85">List your services, set your own prices per package and reach customers worldwide.</p></div>
            <a class="btn lg" href="${state.user ? '#/settings' : '#/register?role=printer'}">Start selling</a>
          </section>`
        : ''}
    </div>`.s;

  main.querySelector('#hero-search').addEventListener('submit', (e) => {
    e.preventDefault();
    location.hash = `#/search?q=${encodeURIComponent(e.target.q.value.trim())}`;
  });

  const [top, fresh] = await Promise.all([
    api('/api/gigs?sort=rating&limit=8').catch(() => ({ gigs: [] })),
    api('/api/gigs?sort=newest&limit=4').catch(() => ({ gigs: [] })),
  ]);
  const t = main.querySelector('#top');
  const n = main.querySelector('#new');
  if (t) t.innerHTML = gigGrid(top.gigs).s;
  if (n) n.innerHTML = gigGrid(fresh.gigs).s;
}
