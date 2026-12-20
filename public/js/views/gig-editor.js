import { html, api, busy, toast, upload } from '../lib.js';
import { state, loadCategories } from '../store.js';
import { cover } from '../components.js';

const TIERS = ['basic', 'standard', 'premium'];
const DEFAULTS = {
  basic: { name: 'Basic', price: '', delivery_days: 3, revisions: 1 },
  standard: { name: 'Standard', price: '', delivery_days: 5, revisions: 2 },
  premium: { name: 'Premium', price: '', delivery_days: 7, revisions: 3 },
};

export async function render(main, [id]) {
  const cats = await loadCategories();
  const isNew = id === 'new';
  let gig = { title: '', category: cats[0].id, description: '', tags: '', cover: null, active: 1, packages: [] };
  if (!isNew) {
    ({ gig } = await api(`/api/gigs/${id}`));
    if (gig.printer_id !== state.user.id) throw Object.assign(new Error('This is not your gig.'), { status: 403 });
  }
  const pkg = (t) => {
    const p = gig.packages.find((x) => x.tier === t);
    return p ? { ...p, price: (p.price_cents / 100).toString(), enabled: true } : { ...DEFAULTS[t], enabled: t === 'basic' || isNew };
  };
  let coverFile = gig.cover;

  main.innerHTML = html`<div class="container" style="max-width:980px">
    <div class="breadcrumbs"><a href="#/dashboard">Dashboard</a> / ${isNew ? 'New gig' : 'Edit gig'}</div>
    <h1 style="margin-top:8px">${isNew ? 'Create a print service' : 'Edit print service'}</h1>
    <form id="gig-form">
      <div class="card pad">
        <h2>1. Overview</h2>
        <div class="field"><label for="g-title">Gig title</label>
          <input id="g-title" name="title" required minlength="8" maxlength="120" value="${gig.title}" placeholder="e.g. Full-colour flyers printed on 170gsm silk, next-day">
          <div class="hint">Describe exactly what you print. Buyers search by these words.</div></div>
        <div class="form-grid">
          <div class="field"><label for="g-cat">Category</label><select id="g-cat" name="category">${cats.map(
            (c) => html`<option value="${c.id}" ${c.id === gig.category ? 'selected' : ''}>${c.icon} ${c.name}</option>`
          )}</select></div>
          <div class="field"><label for="g-tags">Search tags</label><input id="g-tags" name="tags" value="${gig.tags}" placeholder="flyers, a5, gloss, same day"></div>
        </div>
        <div class="field"><label for="g-desc">Description</label>
          <textarea id="g-desc" name="description" rows="7" placeholder="Paper stocks, sizes, finishing options, file requirements, shipping & pickup…">${gig.description}</textarea></div>
        <div class="field"><label>Cover image</label>
          <div class="row wrap" style="align-items:flex-start">
            <div id="cover-prev" style="width:240px;border-radius:12px;overflow:hidden">${cover(gig, { pill: false })}</div>
            <div><input type="file" id="g-cover" accept="image/png,image/jpeg,image/webp" style="max-width:260px">
              <div class="hint">PNG/JPG/WebP, under 4 MB. Leave empty for an automatic category cover.</div>
              <button type="button" class="btn ghost sm ${coverFile ? '' : 'hidden'}" id="rm-cover">Remove image</button></div>
          </div></div>
        <label class="check"><input type="checkbox" name="active" ${gig.active ? 'checked' : ''}> Live — visible to buyers</label>
      </div>

      <div class="card pad section">
        <h2>2. Packages & pricing (USD)</h2>
        <p class="muted">Offer up to three tiers. Buyers can always message you for a custom quote.</p>
        <div class="tier-grid">
          ${TIERS.map((t) => {
            const p = pkg(t);
            return html`<div class="card ${p.enabled ? '' : 'off'}" data-tier="${t}">
              <div class="row"><b>${t.toUpperCase()}</b><span class="spacer"></span>
                ${t === 'basic' ? html`<span class="chip">Required</span>` : html`<label class="check" style="margin:0"><input type="checkbox" data-enable ${p.enabled ? 'checked' : ''}> Offer</label>`}</div>
              <div class="field" style="margin-top:12px"><label>Name</label><input data-k="name" value="${p.name}"></div>
              <div class="field"><label>What's included</label><textarea data-k="description" rows="2">${p.description || ''}</textarea></div>
              <div class="field"><label>Quantity</label><input data-k="quantity" value="${p.quantity || ''}" placeholder="e.g. 250 cards"></div>
              <div class="form-grid" style="grid-template-columns:1fr 1fr">
                <div class="field"><label>Price $</label><input data-k="price" type="number" min="1" step="0.01" value="${p.price}"></div>
                <div class="field"><label>Days</label><input data-k="delivery_days" type="number" min="1" max="120" value="${p.delivery_days}"></div>
              </div>
              <div class="field" style="margin:0"><label>Proof revisions</label><input data-k="revisions" type="number" min="0" max="99" value="${p.revisions}"></div>
            </div>`;
          })}
        </div>
      </div>
      <div class="row" style="margin-top:20px;justify-content:flex-end">
        <a class="btn secondary" href="#/dashboard">Cancel</a>
        <button class="btn lg" id="g-save">${isNew ? 'Publish gig' : 'Save changes'}</button>
      </div>
    </form>
  </div>`.s;

  const form = main.querySelector('#gig-form');
  main.querySelectorAll('[data-enable]').forEach((cb) =>
    cb.addEventListener('change', () => cb.closest('[data-tier]').classList.toggle('off', !cb.checked))
  );
  const prev = main.querySelector('#cover-prev');
  const rm = main.querySelector('#rm-cover');
  const redrawCover = () => (prev.innerHTML = cover({ category: form.category.value, cover: coverFile }, { pill: false }).s);
  form.category.addEventListener('change', redrawCover);
  rm.onclick = () => {
    coverFile = null;
    rm.classList.add('hidden');
    redrawCover();
  };
  main.querySelector('#g-cover').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      prev.style.opacity = 0.4;
      coverFile = (await upload(f, 'cover')).file;
      rm.classList.remove('hidden');
      redrawCover();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      prev.style.opacity = 1;
    }
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const packages = {};
    main.querySelectorAll('[data-tier]').forEach((card) => {
      const t = card.dataset.tier;
      const p = { enabled: t === 'basic' || card.querySelector('[data-enable]').checked };
      card.querySelectorAll('[data-k]').forEach((i) => (p[i.dataset.k] = i.value));
      packages[t] = p;
    });
    const body = {
      title: form.title.value,
      category: form.category.value,
      tags: form.tags.value,
      description: form.description.value,
      active: form.active.checked,
      cover: coverFile,
      packages,
    };
    busy(main.querySelector('#g-save'), async () => {
      const r = await api(isNew ? '/api/gigs' : `/api/gigs/${id}`, { method: isNew ? 'POST' : 'PUT', body });
      toast(isNew ? 'Your gig is live!' : 'Saved.', 'ok');
      location.hash = `#/gig/${r.gig.id}`;
    });
  });
}
