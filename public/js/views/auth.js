import { html, api, formData, busy } from '../lib.js';
import { state } from '../store.js';
import { countryOptions } from '../components.js';
import { afterLogin } from '../app.js';

export async function render(main, [mode], query) {
  if (state.user) {
    location.hash = '#/';
    return;
  }
  const register = mode === 'register';
  const role = query.role === 'printer' ? 'printer' : 'buyer';
  main.innerHTML = html`<div class="container"><div class="auth-wrap card pad">
    <h1>${register ? 'Create your free account' : 'Welcome back'}</h1>
    <p class="muted">${register ? 'Order prints or sell your print services worldwide.' : 'Sign in to message printers and manage orders.'}</p>
    <form id="auth-form">
      ${register
        ? html`<div class="role-pick">
            <label><input type="radio" name="role" value="buyer" ${role === 'buyer' ? 'checked' : ''}><span class="e">🛒</span><b>I need printing</b><span class="small muted">Find printers & order</span></label>
            <label><input type="radio" name="role" value="printer" ${role === 'printer' ? 'checked' : ''}><span class="e">🖨️</span><b>I'm a printer</b><span class="small muted">List services & get jobs</span></label>
          </div>
          <div class="field"><label for="a-name">Your name</label><input id="a-name" name="name" autocomplete="name" required></div>
          <div class="field printer-only ${role === 'printer' ? '' : 'hidden'}"><label for="a-biz">Print shop / business name</label><input id="a-biz" name="business_name" autocomplete="organization"></div>
          <div class="form-grid">
            <div class="field"><label for="a-country">Country</label><select id="a-country" name="country">${countryOptions()}</select></div>
            <div class="field"><label for="a-city">City</label><input id="a-city" name="city" autocomplete="address-level2"></div>
          </div>`
        : ''}
      <div class="field"><label for="a-email">Email</label><input id="a-email" name="email" type="email" autocomplete="email" required></div>
      <div class="field"><label for="a-pw">Password</label><input id="a-pw" name="password" type="password" minlength="${register ? 8 : 1}" autocomplete="${register ? 'new-password' : 'current-password'}" required>
        ${register ? html`<div class="hint">At least 8 characters.</div>` : ''}</div>
      <button class="btn block lg" id="a-go">${register ? 'Create account' : 'Sign in'}</button>
    </form>
    <p class="small" style="margin-top:16px;text-align:center">${register
      ? html`Already have an account? <a class="link" href="#/login">Sign in</a>`
      : html`New here? <a class="link" href="#/register">Create an account</a>`}</p>
    ${!register
      ? html`<div class="demo-box card pad" style="box-shadow:none;background:var(--bg)">
          <b>Try the demo</b> <span class="muted">(password: password123)</span><br>
          <button class="btn secondary sm" data-demo="buyer@demo.print">🛒 Buyer</button>
          <button class="btn secondary sm" data-demo="amara@demo.print">🖨️ Printer (Lagos)</button>
          <button class="btn secondary sm" data-demo="jonas@demo.print">🖨️ Printer (Berlin)</button>
        </div>`
      : ''}
  </div></div>`.s;

  const form = main.querySelector('#auth-form');
  form.querySelectorAll('[name=role]').forEach((r) =>
    r.addEventListener('change', () => form.querySelector('.printer-only').classList.toggle('hidden', form.role.value !== 'printer'))
  );
  const submit = (data) =>
    busy(main.querySelector('#a-go'), async () => {
      const { user } = await api(`/api/auth/${register ? 'register' : 'login'}`, { method: 'POST', body: data });
      await afterLogin(user);
    });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    submit(formData(form));
  });
  main.querySelectorAll('[data-demo]').forEach((b) =>
    b.addEventListener('click', () => submit({ email: b.dataset.demo, password: 'password123' }))
  );
}
