/* MERIT frontend core: API client, router, UI helpers.
   The API address is the same host as this page on port 5000. Override with window.HB_API_ORIGIN. */
const API_ORIGIN = window.HB_API_ORIGIN || `${location.protocol === 'https:' ? 'https:' : 'http:'}//${location.hostname || 'localhost'}:5000`;
const API = API_ORIGIN + '/api';
const app = document.getElementById('app');

const $ = (s, r = document) => r.querySelector(s);
const esc = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (d) => (d ? new Date(d).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '');
const fmtT = (d) => (d ? new Date(d).toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
const money = (c) => (c === 0 ? 'Free' : `$${(c / 100).toFixed(2)}`);
const label = (s) => String(s || '').toLowerCase().replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
const csv = (s) => String(s || '').split(',').map((x) => x.trim()).filter(Boolean);

// ---------- Session ----------
const getToken = () => localStorage.getItem('hb_token');
const getUser = () => { try { return JSON.parse(localStorage.getItem('hb_user') || 'null'); } catch { return null; } };
const setSession = (token, user) => { localStorage.setItem('hb_token', token); localStorage.setItem('hb_user', JSON.stringify(user)); };
const clearSession = () => { localStorage.removeItem('hb_token'); localStorage.removeItem('hb_user'); };
async function refreshUser() { const { user } = await api('/auth/me'); localStorage.setItem('hb_user', JSON.stringify(user)); return user; }
const homeFor = (u) => (!u ? '/' : u.role === 'ADMIN' ? '/admin' : u.role === 'COMPANY' ? '/company' : '/candidate');
const can = (perm) => { const u = getUser(); return !!u?.member && (u.member.isOwner || u.member.permissions.includes(perm)); };

// ---------- API ----------
async function api(path, { method = 'GET', body, form } = {}) {
  const headers = {};
  if (getToken()) headers.Authorization = 'Bearer ' + getToken();
  let payload;
  if (form) payload = form;
  else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  let res;
  try { res = await fetch(API + path, { method, headers, body: payload }); }
  catch { throw new Error('Cannot reach the server. Check that the backend is running (npm start in the backend folder).'); }
  let data = {};
  try { data = await res.json(); } catch { /* not JSON */ }
  if (res.status === 401 && getToken() && !path.startsWith('/auth/login')) {
    clearSession();
    location.hash = '#/login';
    throw new Error(data.message || 'Please sign in again');
  }
  if (!res.ok) throw new Error(data.message || `Request failed (${res.status})`);
  return data;
}
const post = (p, body) => api(p, { method: 'POST', body: body ?? {} });
const put = (p, body) => api(p, { method: 'PUT', body });
const del = (p) => api(p, { method: 'DELETE' });

async function downloadDoc(id, name) {
  const res = await fetch(`${API}/documents/${id}/download`, { headers: { Authorization: 'Bearer ' + getToken() } });
  if (!res.ok) throw new Error('This file is not available');
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url; a.download = name || 'document'; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
const logoSrc = (u) => (u ? (u.startsWith('http') ? u : API_ORIGIN + u) : '');

// ---------- Toast & modal ----------
function toast(msg, type = 'ok') {
  const x = document.createElement('div');
  x.className = 'toast' + (type === 'error' ? ' toast-error' : '');
  x.textContent = msg;
  document.body.appendChild(x);
  setTimeout(() => x.remove(), type === 'error' ? 5000 : 2800);
}
function openModal(title, html) {
  closeModal();
  const m = document.createElement('div');
  m.className = 'modal';
  m.innerHTML = `<div class="modal-card"><div class="dash-head"><h2 style="margin:0;font-size:22px">${esc(title)}</h2><button class="btn btn-outline" data-act="closeModal">Close</button></div>${html}</div>`;
  document.body.appendChild(m);
}
function closeModal() { document.querySelectorAll('.modal').forEach((m) => m.remove()); }

// ---------- Delegated actions & form submits ----------
const actions = {};
const submits = {};
actions.closeModal = () => closeModal();
actions.logout = () => { clearSession(); location.hash = '#/'; router(); };
document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const fn = actions[el.dataset.act];
  if (!fn) return;
  e.preventDefault();
  try { await fn(el, el.dataset); } catch (err) { toast(err.message, 'error'); }
});
document.addEventListener('submit', async (e) => {
  const form = e.target.closest('form[data-submit]');
  if (!form) return;
  e.preventDefault();
  const fn = submits[form.dataset.submit];
  if (!fn) return;
  const btn = form.querySelector('button[type=submit]');
  form.querySelector('.alert')?.remove();
  if (btn) btn.disabled = true;
  try { await fn(formData(form), form, form.dataset); }
  catch (err) { form.insertAdjacentHTML('beforeend', `<div class="alert">${esc(err.message)}</div>`); }
  finally { if (btn) btn.disabled = false; }
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });

function formData(form) {
  const o = {};
  for (const el of form.elements) {
    if (!el.name || el.type === 'file' || el.type === 'submit' || el.type === 'button') continue;
    if (el.type === 'checkbox') o[el.name] = el.checked;
    else if (el.type === 'radio') { if (el.checked) o[el.name] = el.value; }
    else o[el.name] = el.value;
  }
  return o;
}

// ---------- HTML helpers ----------
function field(lbl, name, o = {}) {
  const { type = 'text', value = '', required = false, options, rows, hint, placeholder = '', attrs = '' } = o;
  if (type === 'checkbox') return `<div class="field"><label class="check"><input type="checkbox" name="${name}" ${value ? 'checked' : ''}> ${lbl}</label>${hint ? `<small class="muted">${hint}</small>` : ''}</div>`;
  let input;
  if (options) {
    input = `<select name="${name}" ${attrs}>${options.map((x) => { const [v, l] = Array.isArray(x) ? x : [x, x]; return `<option value="${esc(v)}" ${String(v) === String(value) ? 'selected' : ''}>${esc(l)}</option>`; }).join('')}</select>`;
  } else if (type === 'textarea') {
    input = `<textarea name="${name}" rows="${rows || 4}" ${required ? 'required' : ''} placeholder="${esc(placeholder)}" ${attrs}>${esc(value)}</textarea>`;
  } else {
    input = `<input type="${type}" name="${name}" value="${esc(value)}" ${required ? 'required' : ''} placeholder="${esc(placeholder)}" ${attrs}>`;
  }
  return `<div class="field"><label>${lbl}</label>${input}${hint ? `<small class="muted">${hint}</small>` : ''}</div>`;
}
const empty = (msg, action = '') => `<div class="empty card">${esc(msg)}${action ? `<div style="margin-top:12px">${action}</div>` : ''}</div>`;
function table(headers, rows, emptyMsg = 'Nothing here yet.') {
  if (!rows.length) return empty(emptyMsg);
  return `<div class="table-wrap"><table class="table"><thead><tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c ?? ''}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
const STAGE_LABEL = { APPLIED: 'Applied', SHORTLISTED: 'Shortlisted', INTERVIEW: 'Interview', OFFER: 'Offer', HIRED: 'Hired', REJECTED: 'Rejected', WITHDRAWN: 'Withdrawn' };
const pill = (text, cls = '') => `<span class="pill ${cls}">${esc(text)}</span>`;
const stagePill = (s) => pill(STAGE_LABEL[s] || s, 'st-' + s);
const statePill = (s) => pill(label(s), 'st-' + s);
const tags = (arr) => (arr?.length ? `<div class="tags">${arr.map((t) => `<span class="tag">${esc(t)}</span>`).join('')}</div>` : '');
const stat = (k, v) => `<div class="stat"><div class="muted">${esc(k)}</div><div class="num">${esc(v)}</div></div>`;
const btn = (text, act, data = {}, cls = 'btn-outline') => `<button class="btn ${cls}" data-act="${act}" ${Object.entries(data).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ')}>${esc(text)}</button>`;
const toLocalInput = (d) => { if (!d) return ''; const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16); };
const toDateInput = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '');

// ---------- Brand & icons ----------
const MARK = `<svg class="mark" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="9" fill="#0a1736"/><path d="M8 23V10.5l8 8.5 8-8.5V23" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="16" cy="9" r="2.1" fill="#c9a24b"/></svg>`;
const brandHtml = (href = '#/') => `<a class="brand" href="${href}">${MARK}<span>MERIT</span></a>`;
const ICON = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICONS = {
  dash: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
  profile: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7"/>',
  docs: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
  saved: '<path d="M6 3h12v18l-6-4-6 4z"/>',
  apps: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18"/>',
  jobs: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2"/>',
  asm: '<path d="M9 11l2 2 4-4"/><rect x="4" y="3" width="16" height="18" rx="2"/>',
  notes: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10 20a2 2 0 0 0 4 0"/>',
  notif: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10 20a2 2 0 0 0 4 0"/>',
  ints: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
  talent: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
  analytics: '<path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/>',
  team: '<circle cx="9" cy="8" r="3.5"/><path d="M2 20c0-3.5 3-6 7-6s7 2.5 7 6M17 4.5a3.5 3.5 0 0 1 0 7M22 20c0-2.6-1.7-4.6-4-5.5"/>',
  learn: '<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11.5V16c0 1.5 2.7 3 6 3s6-1.5 6-3v-4.5"/>',
  plan: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h4"/>',
  companies: '<path d="M4 21V5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v16M14 9h5a1 1 0 0 1 1 1v11M2 21h20M8 8h2M8 12h2M8 16h2"/>',
  review: '<path d="M9 12l2 2 4-4"/><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>',
  people: '<circle cx="9" cy="8" r="3.5"/><path d="M2 20c0-3.5 3-6 7-6s7 2.5 7 6M17 4.5a3.5 3.5 0 0 1 0 7M22 20c0-2.6-1.7-4.6-4-5.5"/>',
  plans: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h4"/>',
  roles: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>',
  tax: '<path d="M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.2"/>',
  subs: '<path d="M21 12a9 9 0 1 1-3-6.7M21 4v5h-5"/>',
  trials: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  addons: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><path d="M17.5 14v7M14 17.5h7"/>',
  ai: '<path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  integ: '<path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/>',
  store: '<path d="M3 9l1.5-5h15L21 9M3 9v11h18V9M3 9h18M9 20v-6h6v6"/>',
  audit: '<path d="M9 5h10M9 12h10M9 19h10M4 5h.01M4 12h.01M4 19h.01"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10 20a2 2 0 0 0 4 0"/>',
};
const icon = (k) => ICON(ICONS[k] || '<circle cx="12" cy="12" r="3"/>');
const ROLE_TITLE = { CANDIDATE: 'Candidate', COMPANY: 'Employer', ADMIN: 'Admin' };

// ---------- Layout ----------
function topNav() {
  const u = getUser();
  return `<div class="nav"><div class="container navin">
    ${brandHtml()}
    <div class="navlinks">
      <a href="#/" class="nav-home"${parseHash().path === '/' ? ' aria-current="page"' : ''}>Home</a>
      <a href="#/jobs">Jobs</a><a href="#/employers">Employers</a><a href="#/assessments">Assessments</a>
      ${u ? `<a href="#${homeFor(u)}">Dashboard</a>
        <a href="#/notifications" class="bell" title="Notifications" aria-label="Notifications">${icon('bell')}<span id="bellCount" class="badge hidden">0</span></a>
        <button class="btn btn-outline" data-act="logout">Log out</button>`
        : `<a class="btn btn-outline" href="#/login">Log in</a><a class="btn btn-primary" href="#/register">Get started</a>`}
    </div></div></div>`;
}
const footer = () => `<footer class="footer"><div class="container">${brandHtml()}<span><span class="tag-line">Talent deserves recognition.</span> &middot; &copy; 2026 MERIT &middot; <a href="#/status">System status</a></span></div></footer>`;
const pageWrap = (body) => topNav() + body + footer();

function dashLayout(title, side, active, body, actionsHtml = '') {
  const items = side.filter((s) => s[3] !== false);
  return topNav() + `<main class="dash"><div class="container"><div class="layout">
    <aside class="sidebar"><div class="side-title">${ROLE_TITLE[getUser()?.role] || 'Workspace'}</div>${items.map(([k, l, h]) => `<a class="side-link ${k === active ? 'active' : ''}" href="#${h}">${icon(k)}<span>${l}</span></a>`).join('')}</aside>
    <section class="content"><div class="dash-head"><h1>${title}</h1><div class="head-actions">${actionsHtml}</div></div>${body}</section>
  </div></div></main>` + footer();
}

// ---------- Router ----------
const routes = [];
let renderToken = 0;
function route(path, handler, roles) {
  const keys = [];
  const re = new RegExp('^' + path.replace(/:([a-zA-Z]+)/g, (m, k) => { keys.push(k); return '([^/]+)'; }) + '/?$');
  routes.push({ re, keys, handler, roles });
}
const parseHash = () => {
  const hash = location.hash.slice(1) || '/';
  const [p, qs] = hash.split('?');
  return { hash, path: p, query: Object.fromEntries(new URLSearchParams(qs || '')) };
};
async function router() {
  clearInterval(window.__timer);
  const { hash, path, query } = parseHash();
  closeModal();
  for (const r of routes) {
    const m = path.match(r.re);
    if (!m) continue;
    const u = getUser();
    if (r.roles) {
      if (!u || !getToken()) { location.hash = '#/login?next=' + encodeURIComponent(hash); return; }
      if (!r.roles.includes(u.role)) { location.hash = '#' + homeFor(u); return; }
    }
    const params = {};
    r.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); });
    const token = ++renderToken;
    app.innerHTML = topNav() + '<div class="container"><p class="muted" style="padding:50px 0">Loading...</p></div>';
    loadBell();
    try {
      const html = await r.handler(params, query);
      if (token !== renderToken) return;
      app.innerHTML = html;
      window.scrollTo(0, 0);
      loadBell();
    } catch (e) {
      if (token !== renderToken) return;
      const nf = /not found|no longer/i.test(e.message);
      app.innerHTML = pageWrap(`<div class="container"><div class="card" style="margin:50px 0;text-align:center"><h2>${nf ? 'Not found' : 'Something went wrong'}</h2><p class="muted">${esc(e.message)}</p><a class="btn btn-primary" href="#/">Go to the home page</a></div></div>`);
    }
    return;
  }
  app.innerHTML = pageWrap('<div class="container"><div class="card" style="margin:50px 0;text-align:center"><h2>Page not found</h2><a class="btn btn-primary" href="#/">Go to the home page</a></div></div>');
}
const refresh = () => router();
async function loadBell() {
  if (!getToken()) return;
  try {
    const { unread } = await api('/notifications');
    const b = $('#bellCount');
    if (b) { b.textContent = unread; b.classList.toggle('hidden', !unread); }
  } catch { /* ignore */ }
}
