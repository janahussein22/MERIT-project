/* Public pages, sign in / register, notifications */

const jobCard = (j, savedIds = null) => `
  <div class="job"><div class="job-top"><div>
    <h3><a href="#/job/${j.id}">${esc(j.title)}</a></h3>
    <div class="company"><a href="#/companies/${j.company.id}">${esc(j.company.name)}</a>${j.location ? ' &middot; ' + esc(j.location) : ''}</div>
  </div><div>${j.salaryMin ? `<strong>${esc(j.salaryMin)}${j.salaryMax ? ' - ' + esc(j.salaryMax) : '+'}</strong>` : ''}</div></div>
  <div class="tags"><span class="tag">${label(j.type)}</span><span class="tag">${label(j.workMode)}</span>${j.specialization ? `<span class="tag">${esc(j.specialization)}</span>` : ''}${(j.skills || []).map((s) => `<span class="tag">${esc(s.skill.name)}</span>`).join('')}</div>
  <div class="job-bottom"><span class="muted">${j.closingDate ? 'Closes ' + fmt(j.closingDate) : ''}</span><div class="row">
    ${savedIds ? btn(savedIds.includes(j.id) ? 'Saved' : 'Save', 'toggleSave', { id: j.id, saved: savedIds.includes(j.id) ? 1 : 0 }) : ''}
    <a class="btn btn-primary" href="#/job/${j.id}">View job</a></div></div></div>`;

// ---------- Home ----------
const PUBLIC_CV_PATH = '/candidate/documents';
const publicCvAuthLink = (page) => `#/${page}?next=${encodeURIComponent(PUBLIC_CV_PATH)}`;
const publicCvDestination = (user) => user?.role === 'CANDIDATE' ? PUBLIC_CV_PATH : homeFor(user);

route('/', async () => {
  let jobs = [];
  try { jobs = (await api('/public/jobs')).jobs.slice(0, 3); } catch { /* home must still load */ }
  const user = getToken() ? getUser() : null;
  const cvAction = !user
    ? `<a class="btn btn-primary" href="${publicCvAuthLink('register')}">Build my CV <span aria-hidden="true">&rarr;</span></a>`
    : user.role === 'CANDIDATE'
      ? `<a class="btn btn-primary" href="#${PUBLIC_CV_PATH}">Build my CV <span aria-hidden="true">&rarr;</span></a>`
      : `<a class="btn btn-primary" href="#${homeFor(user)}">Go to dashboard</a>`;
  const cvNote = !user
    ? `<p class="cv-hero-note"><a href="${publicCvAuthLink('register')}">Create account</a> or <a href="${publicCvAuthLink('login')}">log in</a> as a candidate to build your CV.</p>`
    : user.role === 'CANDIDATE'
      ? '<p class="cv-hero-note">Your CV uses the information you add to your candidate profile.</p>'
      : '<p class="cv-hero-note">The CV Builder is available to candidate accounts.</p>';
  return pageWrap(`
  <section class="hero cv-hero" aria-labelledby="cv-hero-title"><div class="container hero-grid">
    <div class="cv-hero-copy">
      <span class="eyebrow cv-hero-eyebrow">MERIT &middot; CV Builder</span>
      <h1 id="cv-hero-title">Build your CV.<br><em>Get hired on merit.</em></h1>
      <p>Turn your profile, skills, education and experience into a professional CV. Build it with MERIT, preview it, save it to your documents and use it when you apply.</p>
      <div class="hero-actions">${cvAction}<a class="btn btn-outline" href="#/jobs">Explore jobs</a></div>
      ${cvNote}
      <div class="trust"><span>${icon('review')}Verified employers</span><span>${icon('analytics')}Skill-based matching</span><span>${icon('asm')}Built-in assessments</span></div>
    </div>
    <div class="cv-hero-visual" aria-label="Illustration of a sample CV">
      <div class="cv-hero-visual-head"><span>${icon('docs')} CV Builder</span><span class="cv-hero-preview-label">SAMPLE CV</span></div>
      <div class="cv-hero-paper">
        <div class="cv-hero-paper-head"><div class="cv-hero-avatar" aria-hidden="true">${icon('profile')}</div><div><strong>Your Name</strong><span>Your professional headline</span></div></div>
        <div class="cv-hero-paper-block"><strong>Professional summary</strong><span class="cv-hero-line"></span><span class="cv-hero-line cv-hero-line-short"></span></div>
        <div class="cv-hero-paper-block"><strong>Skills</strong><div class="cv-hero-skills"><span>Technical</span><span>Communication</span><span>Problem solving</span></div></div>
        <div class="cv-hero-paper-block"><strong>Experience &amp; education</strong><span class="cv-hero-line"></span><span class="cv-hero-line cv-hero-line-short"></span></div>
      </div>
      <div class="cv-hero-steps"><span><b>01</b> Complete profile</span><span><b>02</b> Build CV</span><span><b>03</b> Apply</span></div>
    </div>
  </div></section>
  <section class="section cv-home-jobs" aria-labelledby="cv-home-jobs-title"><div class="container">
    <div class="section-head"><span class="kicker">Your next opportunity</span><h2 id="cv-home-jobs-title">Find your next job</h2><p class="section-sub">Explore published jobs from verified companies.</p></div>
    <div class="cv-home-jobs-grid">
      <form class="form card" data-submit="publicQuickSearch">
        <h3 style="margin:0">Quick job search</h3>
        ${field('Job title or keyword', 'search', { placeholder: 'e.g. Developer' })}
        ${field('Location', 'location', { placeholder: 'e.g. Cairo' })}
        <button class="btn btn-primary" type="submit">Search jobs</button>
      </form>
      <div class="hero-card cv-home-job-list"><h3>Latest jobs</h3>
        ${jobs.length ? jobs.map((j) => `<div class="match-card"><div class="match-row"><strong><a href="#/job/${j.id}">${esc(j.title)}</a></strong></div><p class="muted">${esc(j.company.name)} &middot; ${label(j.workMode)}${j.location ? ' &middot; ' + esc(j.location) : ''}</p>${tags((j.skills || []).slice(0, 3).map((s) => s.skill.name))}</div>`).join('') : '<div class="empty">Jobs will appear here once companies publish them.</div>'}
      </div>
    </div>
  </div></section>
  <section class="section public-motion-platform"><div class="container"><div class="section-head"><span class="kicker">The platform</span><h2>Everything you need in one place.</h2><p class="section-sub">One platform for candidates, companies and administrators.</p></div>
  <div class="cards">
    <div class="card"><div class="icon">${icon('profile')}</div><h3>For candidates</h3><p class="muted">Build a profile, generate a CV with the CV Builder, upload documents, get a skill match score, apply, take assessments and track every step.</p></div>
    <div class="card"><div class="icon">${icon('companies')}</div><h3>For companies</h3><p class="muted">Verified employer pages, job publishing, applicant pipeline, interviews, team roles and analytics.</p></div>
    <div class="card"><div class="icon">${icon('review')}</div><h3>For admins</h3><p class="muted">Verify companies, review jobs, manage plans, trials, notifications and see a full audit log.</p></div>
  </div></div></section>
  <section class="cta public-motion-cta"><div class="container"><div class="cta-box"><div><h2>Talent deserves recognition.</h2><p>Join MERIT and let skills do the talking.</p></div><a class="btn" href="#/register">Get started</a></div></div></section>`);
});

// Quick search from the home page uses the existing public job filters.
submits.publicQuickSearch = async (d) => {
  const qs = new URLSearchParams();
  for (const key of ['search', 'location']) {
    const value = String(d[key] || '').trim();
    if (value) qs.set(key, value);
  }
  location.hash = '#/jobs' + (qs.toString() ? '?' + qs.toString() : '');
};

// ---------- Jobs ----------
route('/jobs', async (p, q) => {
  const tax = await api('/public/taxonomies');
  const qs = new URLSearchParams(Object.entries(q).filter(([, v]) => v)).toString();
  const { jobs } = await api('/public/jobs' + (qs ? '?' + qs : ''));
  const u = getUser();
  let saved = null;
  if (u?.role === 'CANDIDATE') { try { saved = (await api('/candidate/saved')).ids; } catch { saved = null; } }
  return pageWrap(`<main class="dash public-motion-jobs"><div class="container"><div class="dash-head"><div><h1>Find a job</h1><p class="muted">Only published jobs from verified companies are listed.</p></div></div>
  <form class="toolbar" data-submit="jobFilters">
    <input name="search" placeholder="Search title or keyword" value="${esc(q.search || '')}">
    <input name="location" placeholder="Location" value="${esc(q.location || '')}">
    <select name="specialization"><option value="">All specializations</option>${tax.specializations.map((s) => `<option ${q.specialization === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>
    <select name="type"><option value="">Any type</option>${['FULL_TIME', 'PART_TIME', 'INTERNSHIP', 'CONTRACT'].map((s) => `<option value="${s}" ${q.type === s ? 'selected' : ''}>${label(s)}</option>`).join('')}</select>
    <select name="workMode"><option value="">Any mode</option>${['ONSITE', 'REMOTE', 'HYBRID'].map((s) => `<option value="${s}" ${q.workMode === s ? 'selected' : ''}>${label(s)}</option>`).join('')}</select>
    <button class="btn btn-primary" type="submit">Search</button>
    <button class="btn btn-outline" type="button" data-act="clearJobFilters">Clear Filters</button>
  </form>
  <div class="jobs">${jobs.length ? jobs.map((j) => jobCard(j, saved)).join('') : empty('No jobs match your search right now.')}</div></div></main>`);
});
submits.jobFilters = async (d) => {
  const qs = new URLSearchParams(Object.entries(d).filter(([, v]) => v)).toString();
  location.hash = '#/jobs' + (qs ? '?' + qs : '');
};
// Clear all job filters and reload unfiltered jobs.
actions.clearJobFilters = () => {
  if (location.hash === '#/jobs') {
    refresh();
  } else {
    location.hash = '#/jobs';
  }
};
actions.toggleSave = async (el) => {
  const saved = el.dataset.saved === '1';
  await (saved ? del(`/candidate/saved/${el.dataset.id}`) : post(`/candidate/saved/${el.dataset.id}`));
  toast(saved ? 'Removed from saved jobs' : 'Job saved');
  refresh();
};

route('/job/:id', async ({ id }) => {
  const { job } = await api('/public/jobs/' + id);
  const u = getUser();
  let panel;
  if (!u) panel = `<p class="muted">Sign in to apply for this job.</p><a class="btn btn-primary" href="#/login?next=${encodeURIComponent('/job/' + id)}">Log in to apply</a> <a class="btn btn-outline" href="#/register">Create account</a>`;
  else if (u.role !== 'CANDIDATE') panel = '<p class="muted">Only candidate accounts can apply for jobs.</p>';
  else {
    const [apps, docs, saved] = await Promise.all([api('/candidate/applications'), api('/candidate/documents'), api('/candidate/saved')]);
    const mine = apps.applications.find((a) => a.job.id === job.id);
    panel = mine
      ? `<p>You applied on ${fmt(mine.appliedAt)}.</p>${stagePill(mine.stage)}<p><a href="#/candidate/application/${mine.id}">View my application</a></p>`
      : `<form class="form" data-submit="apply" data-job="${job.id}">
          ${field('CV', 'documentId', { options: [['', docs.documents.length ? 'No CV attached' : 'No CV uploaded yet'], ...docs.documents.map((d) => [d.id, d.name])] })}
          ${field('Cover note (optional)', 'coverNote', { type: 'textarea', rows: 4 })}
          <button class="btn btn-primary" type="submit">Apply now</button></form>
          <div style="margin-top:10px">${btn(saved.ids.includes(job.id) ? 'Saved' : 'Save job', 'toggleSave', { id: job.id, saved: saved.ids.includes(job.id) ? 1 : 0 })}</div>`;
  }
  return pageWrap(`<main class="dash public-motion-details"><div class="container"><div class="layout" style="grid-template-columns:1fr 340px">
    <section class="content"><div class="card"><h1 style="margin-top:0">${esc(job.title)}</h1>
      <div class="company"><a href="#/companies/${job.company.id}">${esc(job.company.name)}</a>${job.location ? ' &middot; ' + esc(job.location) : ''}</div>
      <div class="tags"><span class="tag">${label(job.type)}</span><span class="tag">${label(job.workMode)}</span>${job.specialization ? `<span class="tag">${esc(job.specialization)}</span>` : ''}${job.closingDate ? `<span class="tag">Closes ${fmt(job.closingDate)}</span>` : ''}</div>
      ${job.salaryMin ? `<p><strong>Salary:</strong> ${esc(job.salaryMin)}${job.salaryMax ? ' - ' + esc(job.salaryMax) : '+'}</p>` : ''}
      <h3>Description</h3><p class="pre">${esc(job.description)}</p>
      ${job.requirements ? `<h3>Requirements</h3><p class="pre">${esc(job.requirements)}</p>` : ''}
      <h3>Skills</h3>${tags(job.skills.map((s) => s.skill.name)) || '<p class="muted">No specific skills listed.</p>'}
    </div></section>
    <aside class="card" style="height:max-content"><h3 style="margin-top:0">Apply</h3>${panel}</aside>
  </div></div></main>`);
});
submits.apply = async (d, form) => {
  const r = await post(`/candidate/jobs/${form.dataset.job}/apply`, { documentId: d.documentId ? Number(d.documentId) : null, coverNote: d.coverNote });
  toast(`Application sent. Your skill match is ${r.match.score}%`);
  refresh();
};

route('/companies/:id', async ({ id }) => {
  const { company, jobs } = await api('/public/companies/' + id);
  return pageWrap(`<main class="dash"><div class="container"><div class="card">
    <div class="row">${company.logoUrl ? `<img class="logo" src="${esc(logoSrc(company.logoUrl))}" alt="">` : ''}<div><h1 style="margin:0">${esc(company.name)}</h1><p class="muted" style="margin:4px 0">${esc(company.location || '')} ${company.website ? `&middot; <a href="${esc(company.website)}" rel="noopener noreferrer" target="_blank">${esc(company.website)}</a>` : ''}</p></div></div>
    <p class="pre">${esc(company.description || '')}</p></div>
    <h2 style="margin-top:28px">Open jobs</h2><div class="jobs">${jobs.length ? jobs.map((j) => jobCard({ ...j, company })).join('') : empty('No open jobs right now.')}</div></div></main>`);
});

// ---------- Employers ----------
route('/employers', async () => {
  const d = await api('/public/employers');
  const u = getUser();
  const trialBtn = (t) => !t.open ? '<span class="pill">Registrations closed</span>'
    : u?.role === 'COMPANY' ? btn('Start free trial', 'startTrial', { id: t.id }, 'btn-primary')
    : `<a class="btn btn-primary" href="#/register">Register your company</a>`;
  return pageWrap(`<main class="dash"><div class="container"><div class="dash-head"><div><h1>For employers</h1><p class="muted">Post jobs, manage applicants and hire faster. Prices below are demo values; no real payments are taken.</p></div></div>
  ${d.trials.map((t) => `<div class="card band"><div><h3 style="margin:0">${esc(t.title)}</h3><p class="muted" style="margin:4px 0 0">${t.days} days of the ${esc(t.planName)} package.</p></div><div>${trialBtn(t)}</div></div>`).join('')}
  <div class="cards">${d.plans.length ? d.plans.map((p) => `<div class="card"><h3>${esc(p.name)}</h3><div class="price">${money(p.priceCents)}<small>/month</small></div><p class="muted">${esc(p.description || '')}</p>
    <ul class="ticks"><li>${p.liveJobs} live jobs</li><li>${p.seats} team seats</li><li>${p.cvUnlocks} CV unlocks</li></ul>
    ${u?.role === 'COMPANY' ? `<a class="btn btn-outline" href="#/company/plan">View in my account</a>` : `<a class="btn btn-outline" href="#/register">Get started</a>`}</div>`).join('') : empty('Packages will be listed here soon.')}</div>
  ${d.featured.length ? `<h2 style="margin-top:34px">Featured employers</h2><div class="row wrap">${d.featured.map((c) => `<a class="card feat" href="#/companies/${c.id}">${c.logoUrl ? `<img class="logo" src="${esc(logoSrc(c.logoUrl))}" alt="">` : ''}<strong>${esc(c.name)}</strong></a>`).join('')}</div>` : ''}
  </div></main>`);
});
actions.startTrial = async (el) => { await post('/company/plan/trial', { offerId: Number(el.dataset.id) }); toast('Trial started'); location.hash = '#/company/plan'; refresh(); };

// ---------- Public assessments & status ----------
route('/assessments', async () => {
  const { assessments } = await api('/public/assessments');
  const u = getUser();
  return pageWrap(`<main class="dash"><div class="container"><div class="dash-head"><div><h1>Assessments</h1><p class="muted">Skill tests that employers use to evaluate candidates.</p></div></div>
  ${!u ? `<div class="card band"><span>Sign in to take assessments.</span><a class="btn btn-primary" href="#/login?next=${encodeURIComponent('/candidate/assessments')}">Log in</a></div>` : ''}
  <div class="cards">${assessments.length ? assessments.map((a) => `<div class="card"><h3>${esc(a.title)}</h3><p class="muted">${esc(a.description || '')}</p>${tags([`${a.durationMin} min`, `${a.attempts} attempt(s)`, a.specialization].filter(Boolean))}${u?.role === 'CANDIDATE' ? '<a class="btn btn-outline" href="#/candidate/assessments">Open</a>' : ''}</div>`).join('') : empty('No assessments are published yet.')}</div></div></main>`);
});

route('/status', async () => {
  let d;
  try { const r = await fetch(API + '/status'); d = await r.json(); } catch { d = { api: 'unreachable', database: 'unknown' }; }
  const ok = (v) => (v === 'ok' ? pill('OK', 'st-HIRED') : pill(String(v).toUpperCase(), 'st-REJECTED'));
  return pageWrap(`<main class="dash"><div class="container"><div class="card" style="max-width:480px;margin:30px auto"><h1 style="margin-top:0">System status</h1><p>API ${ok(d.api)}</p><p>Database ${ok(d.database)}</p></div></div></main>`);
});

// ---------- Sign in / register ----------
const authPage = (inner) => `<div class="auth-wrap"><div class="auth">${brandHtml()}${inner}</div></div>`;

// Password visibility is local to the public login and registration forms.
const publicPasswordToggle = () => `<button class="btn btn-outline" type="button" data-act="publicTogglePassword" aria-pressed="false">Show password</button>`;
actions.publicTogglePassword = (el) => {
  const input = el.closest('form')?.querySelector('input[name="password"]');
  if (!input) return;
  const show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  el.textContent = show ? 'Hide password' : 'Show password';
  el.setAttribute('aria-pressed', String(show));
};

route('/login', async (p, q) => {
  if (getUser() && getToken()) { location.hash = '#' + (q.next === PUBLIC_CV_PATH ? publicCvDestination(getUser()) : homeFor(getUser())); return ''; }
  return authPage(`<h1>Welcome back</h1><p class="muted">Sign in to your MERIT account.</p>
  <form class="form" data-submit="login" data-next="${esc(q.next || '')}">${field('Email', 'email', { type: 'email', required: true })}${field('Password', 'password', { type: 'password', required: true })}
  ${publicPasswordToggle()}
  <button class="btn btn-primary" type="submit">Log in</button></form>
  <p class="muted">New here? <a href="${q.next === PUBLIC_CV_PATH ? publicCvAuthLink('register') : '#/register'}">Create an account</a></p>`);
});
submits.login = async (d, form) => {
  const { token, user } = await post('/auth/login', { email: d.email, password: d.password });
  setSession(token, user);
  const next = form.dataset.next;
  location.hash = '#' + (next === PUBLIC_CV_PATH ? publicCvDestination(user) : next && next.startsWith('/') ? next : homeFor(user));
};

route('/register', async (p, q) => {
  const next = q.next === PUBLIC_CV_PATH ? PUBLIC_CV_PATH : '';
  if (getUser() && getToken()) { location.hash = '#' + (next ? publicCvDestination(getUser()) : homeFor(getUser())); return ''; }
  return authPage(`<h1>Create your account</h1><p class="muted">Join as a candidate or register your company.</p>
  <form class="form" data-submit="register" data-next="${esc(next)}">
    ${field('I am a', 'role', { options: [['CANDIDATE', 'Candidate looking for a job'], ['COMPANY', 'Company hiring talent']], attrs: 'data-toggle-company' })}
    ${field('Your name', 'name', { required: true })}
    <div id="companyField" class="hidden">${field('Company name', 'companyName')}</div>
    ${field('Email', 'email', { type: 'email', required: true })}
    ${field('Password', 'password', { type: 'password', required: true, hint: 'At least 8 characters' })}
  ${publicPasswordToggle()}
    <button class="btn btn-primary" type="submit">Create account</button></form>
  <p class="muted">Already registered? <a href="${next ? publicCvAuthLink('login') : '#/login'}">Log in</a></p>`);
});
document.addEventListener('change', (e) => {
  if (e.target.matches('[data-toggle-company]')) $('#companyField')?.classList.toggle('hidden', e.target.value !== 'COMPANY');
});
submits.register = async (d, form) => {
  const { token, user } = await post('/auth/register', d);
  setSession(token, user);
  location.hash = '#' + (form?.dataset?.next === PUBLIC_CV_PATH ? publicCvDestination(user) : homeFor(user));
  router();
};

route('/accept/:token', async ({ token }) => {
  const { invitation } = await api('/auth/invitations/' + token);
  const u = getUser();
  let body;
  if (u?.role === 'COMPANY' && !u.company) body = `<form class="form" data-submit="acceptInvite" data-token="${esc(token)}"><button class="btn btn-primary" type="submit">Join ${esc(invitation.company)}</button></form>`;
  else if (u) body = '<p class="alert">You are signed in with an account that cannot join this team. Log out and use the invited email address.</p>';
  else body = `<form class="form" data-submit="registerInvite" data-token="${esc(token)}" data-email="${esc(invitation.email)}">
      ${field('Your name', 'name', { required: true })}
      ${field('Email', 'email', { type: 'email', value: invitation.email, attrs: 'readonly' })}
      ${field('Choose a password', 'password', { type: 'password', required: true, hint: 'At least 8 characters' })}
      <button class="btn btn-primary" type="submit">Create account and join</button></form>
      <p class="muted">Already have an account? <a href="#/login?next=${encodeURIComponent('/accept/' + token)}">Log in</a></p>`;
  return authPage(`<h1>Team invitation</h1><p class="muted">You were invited to join <strong>${esc(invitation.company)}</strong> as <strong>${esc(invitation.role)}</strong>.</p>${body}`);
});
submits.acceptInvite = async (d, form) => { await post(`/auth/invitations/${form.dataset.token}/accept`); await refreshUser(); toast('You joined the team'); location.hash = '#/company'; };
submits.registerInvite = async (d, form) => {
  const { token, user } = await post('/auth/register', { name: d.name, email: form.dataset.email, password: d.password, role: 'COMPANY', inviteToken: form.dataset.token });
  setSession(token, user); location.hash = '#/company'; router();
};

// ---------- Notifications (all roles) ----------
route('/notifications', async () => {
  const { notifications, unread } = await api('/notifications');
  const u = getUser();
  return pageWrap(`<main class="dash"><div class="container"><div class="dash-head"><div><h1>Notifications</h1><p class="muted">${unread} unread</p></div>${btn('Mark all as read', 'readAll')}</div>
  ${notifications.length ? `<div class="jobs">${notifications.map((n) => `<div class="job ${n.read ? '' : 'unread'}"><div class="job-top"><div><strong>${esc(n.title)}</strong>${n.body ? `<p class="muted" style="margin:4px 0">${esc(n.body)}</p>` : ''}<small class="muted">${fmtT(n.createdAt)}</small></div><div class="row">${n.link ? btn('Open', 'openNotice', { id: n.id, link: n.link }) : ''}${n.read ? '' : btn('Mark read', 'readOne', { id: n.id })}</div></div></div>`).join('')}</div>` : empty('You have no notifications yet.')}
  </div></main>`);
});
actions.readAll = async () => { await post('/notifications/read-all'); refresh(); };
actions.readOne = async (el) => { await post(`/notifications/${el.dataset.id}/read`); refresh(); };
actions.openNotice = async (el) => { await post(`/notifications/${el.dataset.id}/read`); location.hash = '#' + el.dataset.link; };

