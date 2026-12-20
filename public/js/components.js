import { html, raw, esc, money, avatar, stars, safeColor } from './lib.js';
import { catById } from './store.js';

const shade = (hex, amt) => {
  const c = safeColor(hex).slice(1);
  const n = parseInt(c.length === 3 ? c.replace(/./g, '$&$&') : c.slice(0, 6), 16);
  const ch = (s) => Math.max(0, Math.min(255, ((n >> s) & 255) + amt));
  return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, '0')}`;
};

/** Gig cover: uploaded image, or a generated gradient with the category icon. */
export function cover(gig, { pill = true } = {}) {
  const cat = catById(gig.category);
  const style = `--c1:${shade(cat.color, -30)};--c2:${shade(cat.color, 60)}`;
  return html`<div class="cover" style="${raw(style)}">
    ${gig.cover
      ? html`<img src="/media/${gig.cover}" alt="" loading="lazy">`
      : html`<div class="pattern"></div><span class="emoji" aria-hidden="true">${cat.icon}</span>`}
    ${pill ? html`<span class="cat-pill">${cat.name}</span>` : ''}
  </div>`;
}

export function gigCard(g) {
  const seller = g.business_name || g.printer_name;
  return html`<a class="card gig-card" href="#/gig/${g.id}">
    ${cover(g)}
    <div class="body">
      <div class="seller">${avatar(seller, g.avatar_color, '', g.last_seen)}<b>${seller}</b></div>
      <div class="title">${g.title}</div>
      <div class="row wrap" style="gap:8px">
        ${stars(g.rating, g.review_count)}
        <span class="loc">📍 ${[g.city, g.country].filter(Boolean).join(', ')}</span>
        ${g.ships_worldwide ? html`<span class="chip">🌍 Ships worldwide</span>` : ''}
      </div>
    </div>
    <div class="foot">
      <span class="small muted">⏱ ${g.fastest_days}d delivery</span>
      <span class="price-from">From <b>${money(g.from_cents)}</b></span>
    </div>
  </a>`;
}

export const gigGrid = (gigs, empty = 'No print services found.') =>
  gigs.length
    ? html`<div class="gig-grid">${gigs.map(gigCard)}</div>`
    : html`<div class="card empty"><div class="big">🔎</div><p>${empty}</p></div>`;

export const skeletonGrid = (n = 8) =>
  html`<div class="gig-grid">${Array.from({ length: n }, () => html`<div class="skeleton" style="height:300px"></div>`)}</div>`;

export const STATUS = {
  pending: ['Awaiting printer', 'warn'],
  in_progress: ['In production', ''],
  shipped: ['Shipped', 'ok'],
  completed: ['Completed', 'ok'],
  cancelled: ['Cancelled', 'danger'],
};
export const statusChip = (s) => html`<span class="chip ${STATUS[s]?.[1] || ''}">${STATUS[s]?.[0] || s}</span>`;

export const linkify = (text) =>
  raw(esc(text).replace(/\bhttps?:\/\/[^\s<]+/g, (u) => `<a class="link" href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>`));

export const COUNTRIES = [
  'Argentina', 'Australia', 'Austria', 'Bangladesh', 'Belgium', 'Botswana', 'Brazil', 'Cameroon', 'Canada', 'Chile', 'China',
  'Colombia', "Côte d'Ivoire", 'Czechia', 'Denmark', 'Egypt', 'Ethiopia', 'Finland', 'France', 'Germany', 'Ghana', 'Greece',
  'Hong Kong', 'Hungary', 'India', 'Indonesia', 'Ireland', 'Israel', 'Italy', 'Jamaica', 'Japan', 'Kenya', 'Malaysia',
  'Mexico', 'Morocco', 'Netherlands', 'New Zealand', 'Nigeria', 'Norway', 'Pakistan', 'Peru', 'Philippines', 'Poland',
  'Portugal', 'Qatar', 'Romania', 'Rwanda', 'Saudi Arabia', 'Senegal', 'Singapore', 'South Africa', 'South Korea', 'Spain',
  'Sweden', 'Switzerland', 'Tanzania', 'Thailand', 'Turkey', 'Uganda', 'Ukraine', 'United Arab Emirates', 'United Kingdom',
  'United States', 'Vietnam', 'Zambia', 'Zimbabwe',
];
export const countryOptions = (selected = '') =>
  html`<option value="">—</option>${COUNTRIES.map((c) => html`<option ${c === selected ? 'selected' : ''}>${c}</option>`)}${
    selected && !COUNTRIES.includes(selected) ? html`<option selected>${selected}</option>` : ''
  }`;
