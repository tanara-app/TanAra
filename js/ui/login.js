// One-time sign-in. The account is created in the Supabase dashboard; there is no sign-up. (oauth.js has a form of its own: that page
// always comes from the network, and must not wait for this file's new version.)
import { full, brand, cta, err } from './kit.js';

export function renderLogin(root, sb) {
  root.innerHTML = full(`<div class="fill">${brand}<p class="mutd once">یک بار وارد شو؛ بعد از آن روی این دستگاه وارد می‌مانی.</p>
    <form class="stack" novalidate>
      <label class="f"><span>ایمیل</span><input name="email" type="email" autocomplete="username" dir="ltr"></label>
      <label class="f"><span>رمز</span><input name="password" type="password" autocomplete="current-password" dir="ltr"></label>
      <div class="says"></div>${cta('ورود')}
    </form></div>`, 'login');
  const form = root.querySelector('form'), key = form.querySelector('button'), says = form.querySelector('.says');
  form.onsubmit = async e => {
    e.preventDefault();
    key.disabled = true; says.innerHTML = '';
    const { error } = await sb.auth.signInWithPassword({ email: form.elements.email.value.trim(), password: form.elements.password.value });
    key.disabled = false;
    if (error) says.innerHTML = err(/invalid/i.test(error.message) ? 'ایمیل یا رمز درست نیست.' : 'اتصال برقرار نشد. اینترنت را بررسی کن.');
  };
}
