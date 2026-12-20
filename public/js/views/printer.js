import { html, api, avatar, stars, plural, ago } from '../lib.js';
import { state } from '../store.js';
import { gigGrid } from '../components.js';
import { reviewItem, contactModal } from './gig.js';

export async function render(main, [id], _q, path) {
  if (path === '/printers') return renderList(main);
  const { printer, gigs, reviews } = await api(`/api/printers/${id}`);
  const name = printer.business_name || printer.name;
  const mine = state.user?.id === printer.id;
  main.innerHTML = html`<div class="container">
    <div class="card profile-hero">
      ${avatar(name, printer.avatar_color, 'lg', printer.last_seen)}
      <div style="flex:1;min-width:240px">
        <h1 style="margin:0">${name}</h1>
        <div class="muted">${printer.tagline}</div>
        <div class="row wrap small" style="margin-top:8px">
          ${stars(printer.rating, printer.review_count)}
          <span class="loc">📍 ${printer.city}, ${printer.country}</span>
          ${printer.ships_worldwide ? html`<span class="chip">🌍 Ships worldwide</span>` : html`<span class="chip grey">Local delivery</span>`}
          <span class="muted">Last active ${ago(printer.last_seen)}</span>
        </div>
      </div>
      ${mine
        ? html`<a class="btn secondary" href="#/settings">Edit profile</a>`
        : html`<button class="btn lg" id="contact">💬 Contact printer</button>`}
    </div>
    <div class="stats section" style="margin-top:20px">
      <div class="card stat"><div class="v">${printer.orders_done}</div><div class="l">Orders completed</div></div>
      <div class="card stat"><div class="v">${printer.rating ?? '—'}</div><div class="l">Average rating</div></div>
      <div class="card stat"><div class="v">${gigs.length}</div><div class="l">Print services</div></div>
      <div class="card stat"><div class="v">${printer.in_queue}</div><div class="l">Jobs in production</div></div>
    </div>
    ${printer.bio || printer.equipment
      ? html`<section class="section card pad"><h2>About</h2><p class="prose">${printer.bio}</p>
         ${printer.equipment ? html`<p><b>Equipment:</b> <span class="muted">${printer.equipment}</span></p>` : ''}</section>`
      : ''}
    <section class="section"><h2>Services by ${name}</h2>${gigGrid(gigs, 'This printer has not listed any services yet.')}</section>
    <section class="section"><h2>${plural(reviews.length, 'review')}</h2>
      ${reviews.length ? html`<div class="card pad">${reviews.map(reviewItem)}</div>` : html`<p class="muted">No reviews yet.</p>`}</section>
  </div>`.s;
  main.querySelector('#contact')?.addEventListener('click', () => contactModal(printer));
}

async function renderList(main) {
  const { printers } = await api('/api/printers');
  main.innerHTML = html`<div class="container">
    <h1 style="margin-top:24px">Printers on PrintBazaar</h1>
    <p class="muted">Independent print shops from around the world. Open a profile to see their services or send a message.</p>
    <div class="gig-grid">
      ${printers.map(
        (p) => html`<a class="card pad" href="#/printer/${p.id}" style="display:flex;flex-direction:column;gap:10px">
          <div class="row">${avatar(p.business_name || p.name, p.avatar_color, 'md', p.last_seen)}
            <div><b>${p.business_name || p.name}</b><div class="loc">📍 ${p.city}, ${p.country}</div></div></div>
          <div class="small muted">${p.tagline}</div>
          <div class="row wrap small">${stars(p.rating, p.review_count)}<span class="chip grey">${plural(p.gig_count, 'service')}</span>
            ${p.ships_worldwide ? html`<span class="chip">🌍 Worldwide</span>` : ''}</div>
        </a>`
      )}
    </div></div>`.s;
}
