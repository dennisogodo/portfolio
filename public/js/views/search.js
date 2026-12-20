import { html, api, formData } from '../lib.js';
import { state, loadCategories, catById } from '../store.js';
import { gigGrid, skeletonGrid, countryOptions } from '../components.js';

export async function render(main, _params, query) {
  const cats = await loadCategories().catch(() => state.categories);
  const q = { sort: 'recommended', ...query };
  const go = (patch) => {
    const next = { ...q, ...patch };
    Object.keys(next).forEach((k) => (next[k] === '' || next[k] == null || next[k] === false) && delete next[k]);
    if (next.sort === 'recommended') delete next.sort;
    location.hash = '#/search?' + new URLSearchParams(next).toString();
  };
  const cat = q.category ? catById(q.category) : null;
  const shipTo = q.country ?? '';

  main.innerHTML = html`<div class="container">
    <div class="breadcrumbs"><a href="#/">Home</a> / ${cat ? html`<a href="#/search">Explore</a> / ${cat.name}` : 'Explore'}</div>
    <h1 style="margin-top:8px">${q.q ? html`Results for “${q.q}”` : cat ? html`${cat.icon} ${cat.name}` : 'Explore print services'}</h1>
    <div class="cat-scroller">
      <a href="#/search${q.q ? '?q=' + encodeURIComponent(q.q) : ''}" class="${!q.category ? 'active' : ''}">All</a>
      ${cats.map((c) => html`<a href="#" data-cat="${c.id}" class="${q.category === c.id ? 'active' : ''}">${c.icon} ${c.name}</a>`)}
    </div>
    <div class="search-layout">
      <aside class="card pad filters collapsed" id="filters">
        <button class="btn secondary block filter-toggle" type="button">⚙️ Filters</button>
        <form class="filter-body" id="filter-form">
          <div class="field"><label for="f-q">Keywords</label><input id="f-q" name="q" value="${q.q || ''}" placeholder="e.g. foil, A5, vinyl"></div>
          <div class="field"><label for="f-country">Delivers to</label>
            <select id="f-country" name="country">${countryOptions(shipTo)}</select>
            <div class="hint">Printers based in this country or shipping worldwide.</div></div>
          <div class="field"><label>Budget (starting price, USD)</label>
            <div class="row"><input name="min" type="number" min="0" placeholder="Min" value="${q.min || ''}"><input name="max" type="number" min="0" placeholder="Max" value="${q.max || ''}"></div></div>
          <div class="field"><label for="f-days">Delivery time</label>
            <select id="f-days" name="days">
              ${[['', 'Any time'], ['1', 'Within 24 hours'], ['3', 'Up to 3 days'], ['7', 'Up to 7 days'], ['14', 'Up to 2 weeks']].map(
                ([v, l]) => html`<option value="${v}" ${String(q.days || '') === v ? 'selected' : ''}>${l}</option>`
              )}
            </select></div>
          <button class="btn block">Apply filters</button>
          <button class="btn ghost block" type="button" id="clear" style="margin-top:6px">Clear all</button>
        </form>
      </aside>
      <section>
        <div class="toolbar">
          <span class="muted" id="count">Searching…</span><span class="spacer"></span>
          ${state.user?.country && !q.country ? html`<button class="btn secondary sm" id="ship-me">📍 Delivers to ${state.user.country}</button>` : ''}
          <label for="sort" class="sr-only">Sort</label>
          <select id="sort" style="width:auto">
            ${[['recommended', 'Recommended'], ['rating', 'Best rated'], ['price_asc', 'Price: low to high'], ['price_desc', 'Price: high to low'], ['fastest', 'Fastest delivery'], ['newest', 'Newest']].map(
              ([v, l]) => html`<option value="${v}" ${q.sort === v ? 'selected' : ''}>${l}</option>`
            )}
          </select>
        </div>
        <div id="results">${skeletonGrid(6)}</div>
      </section>
    </div>
  </div>`.s;

  main.querySelectorAll('[data-cat]').forEach((a) =>
    a.addEventListener('click', (e) => {
      e.preventDefault();
      go({ category: a.dataset.cat });
    })
  );
  main.querySelector('#filter-form').addEventListener('submit', (e) => {
    e.preventDefault();
    go(formData(e.target));
  });
  main.querySelector('.filter-toggle').onclick = () => main.querySelector('#filters').classList.toggle('collapsed');
  main.querySelector('#clear').onclick = () => (location.hash = '#/search' + (q.category ? `?category=${q.category}` : ''));
  main.querySelector('#sort').onchange = (e) => go({ sort: e.target.value });
  main.querySelector('#ship-me')?.addEventListener('click', () => go({ country: state.user.country }));

  const params = new URLSearchParams(q);
  const { gigs } = await api('/api/gigs?' + params.toString());
  const count = main.querySelector('#count');
  if (!count) return;
  count.textContent = `${gigs.length} service${gigs.length === 1 ? '' : 's'} available`;
  main.querySelector('#results').innerHTML = gigGrid(gigs, 'No print services match these filters yet. Try widening your search.').s;
}
