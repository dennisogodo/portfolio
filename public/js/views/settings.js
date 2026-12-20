import { html, api, formData, busy, toast, avatar } from '../lib.js';
import { state, set } from '../store.js';
import { countryOptions } from '../components.js';
import { logout } from '../app.js';

export async function render(main) {
  const u = state.user;
  const printer = u.role === 'printer';
  const canNotify = 'Notification' in window;

  main.innerHTML = html`<div class="container" style="max-width:760px">
    <div class="row" style="margin:24px 0 16px">${avatar(u.name, u.avatar_color, 'md')}<div><h1 style="margin:0">Settings</h1><div class="small muted">${u.email} · ${printer ? 'Printer account' : 'Buyer account'}</div></div></div>
    <form id="profile" class="card pad">
      <h2>Profile</h2>
      <div class="form-grid">
        <div class="field"><label for="s-name">Your name</label><input id="s-name" name="name" value="${u.name}" required></div>
        ${printer ? html`<div class="field"><label for="s-biz">Business name</label><input id="s-biz" name="business_name" value="${u.business_name}"></div>` : ''}
        <div class="field"><label for="s-country">Country</label><select id="s-country" name="country">${countryOptions(u.country)}</select></div>
        <div class="field"><label for="s-city">City</label><input id="s-city" name="city" value="${u.city}"></div>
      </div>
      ${printer
        ? html`<div class="field"><label for="s-tag">Tagline</label><input id="s-tag" name="tagline" maxlength="140" value="${u.tagline}" placeholder="e.g. Same-day flyers & banners in Nairobi"></div>
          <div class="field"><label for="s-bio">About your print shop</label><textarea id="s-bio" name="bio" rows="4">${u.bio}</textarea></div>
          <div class="field"><label for="s-eq">Equipment</label><textarea id="s-eq" name="equipment" rows="2" placeholder="Presses, wide-format printers, finishing machines…">${u.equipment}</textarea></div>
          <label class="check field"><input type="checkbox" name="ships_worldwide" ${u.ships_worldwide ? 'checked' : ''}> 🌍 I ship internationally</label>`
        : html`<div class="field"><label for="s-bio">About you</label><textarea id="s-bio" name="bio" rows="3">${u.bio}</textarea></div>`}
      <button class="btn" id="s-save">Save profile</button>
    </form>

    <div class="card pad section">
      <h2>Notifications</h2>
      <p class="muted">Get an alert when a printer or buyer messages you while the app is in the background.</p>
      ${canNotify
        ? html`<button class="btn secondary" id="notif">${Notification.permission === 'granted' ? '✓ Notifications enabled' : '🔔 Enable notifications'}</button>`
        : html`<p class="small muted">Your browser doesn't support notifications. Install the app to your home screen for the best experience.</p>`}
    </div>

    ${!printer
      ? html`<div class="card pad section"><h2>Sell your print services</h2>
          <p class="muted">Own a print shop? Create a separate printer account to list services and receive orders.</p>
          <button class="btn secondary" id="become">Create a printer account</button></div>`
      : ''}

    <div class="card pad section"><button class="btn danger" id="out">Sign out</button></div>
  </div>`.s;

  main.querySelector('#profile').addEventListener('submit', (e) => {
    e.preventDefault();
    busy(main.querySelector('#s-save'), async () => {
      const data = formData(e.target);
      if (!printer) Object.assign(data, { business_name: '', tagline: '', equipment: '', ships_worldwide: false });
      const { user } = await api('/api/me', { method: 'PUT', body: data });
      set({ user });
      localStorage.setItem('pb_user', JSON.stringify(user));
      toast('Profile saved.', 'ok');
    });
  });
  main.querySelector('#notif')?.addEventListener('click', async (e) => {
    const p = await Notification.requestPermission();
    e.target.textContent = p === 'granted' ? '✓ Notifications enabled' : 'Notifications blocked in browser settings';
  });
  main.querySelector('#become')?.addEventListener('click', async () => {
    await logout();
    location.hash = '#/register?role=printer';
  });
  main.querySelector('#out').addEventListener('click', logout);
}
