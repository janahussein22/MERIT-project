/* Company (employer) area */
const R_COMP = ['COMPANY'];
const COMP = () => [
  ['dash', 'Dashboard', '/company'], ['jobs', 'My jobs', '/company/jobs'],
  ['apps', 'Applicants', '/company/applications', can('applications.view')],
  ['review', 'Application pipeline', '/company/pipeline', can('applications.view')],
  ['ints', 'Interviews', '/company/interviews', can('applications.view') || can('interviews.manage')],
  ['asm', 'Assessments', '/company/assessments', can('assessments.manage') || can('applications.view')],
  ['talent', 'Talent search', '/company/talent', can('talent.view')],
  ['analytics', 'Analytics', '/company/analytics', can('analytics.view')],
  ['team', 'Team', '/company/team', can('team.manage')],
  ['learn', 'Learning', '/company/learning', can('learning.manage')],
  ['plan', 'Plan & credits', '/company/plan'], ['profile', 'Profile & settings', '/company/profile'], ['notes', 'Notifications', '/notifications']
];
const CL = (title, active, body, act = '') => dashLayout(title, COMP(), active, body, act);
const companyJobStatuses = ['DRAFT', 'PENDING_REVIEW', 'PUBLISHED', 'REJECTED', 'CLOSED'];
const companyStages = Object.keys(STAGE_LABEL);
const companyQuery = (q) => new URLSearchParams(Object.entries(q).filter(([, v]) => v !== '' && v != null)).toString();
const companyURL = (path, q = {}) => path + (companyQuery(q) ? '?' + companyQuery(q) : '');
const companyFilter = (path, q) => { const next = '#' + companyURL(path, q); if (location.hash === next) refresh(); else location.hash = next; };
const companySelect = (name, options, selected, title) => `<select name="${name}" aria-label="${esc(title)}">${options.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(selected ?? '') ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
const companyLink = (name, path, cls = 'btn-outline') => `<a class="btn ${cls}" href="#${esc(path)}">${esc(name)}</a>`;
const companyPct = (n, total) => total ? Math.round(n / total * 100) : 0;
const verifyBanner = () => {
  const v = getUser()?.company?.verification;
  if (!v || v === 'VERIFIED') return '';
  const msg = { PENDING: 'Your company is waiting for verification by an administrator. You can prepare drafts, but jobs cannot be published yet.', REJECTED: 'Your company verification was rejected. Update your profile or contact the administrator.', REVOKED: 'Your company verification was revoked. Your jobs are hidden until it is restored.' }[v];
  return `<div class="alert warn">${esc(msg)}</div>`;
};

// ---------- Dashboard & profile ----------
route('/company', async () => {
  await refreshUser();
  const d = await api('/company/dashboard');
  const jobs = d.jobs || {}, total = Object.values(jobs).reduce((a, b) => a + b, 0);
  return CL(esc(getUser().company?.name || 'Company') + ' dashboard', 'dash', `${verifyBanner()}
  <div class="grid-4">${stat('Total jobs', total)}${stat('Published jobs', jobs.PUBLISHED || 0)}${d.applicants != null ? stat('Total applicants', d.applicants) + stat('Awaiting review', d.newApplicants) : stat('Live job quota', d.plan.liveJobs) + stat('Team seats', d.plan.seats)}</div>
  <div class="card" style="margin-top:18px"><h3 style="margin-top:0">Quick actions</h3><div class="row wrap">${can('jobs.manage') ? companyLink('Create job', '/company/job/new', 'btn-primary') : ''}${companyLink('My jobs', '/company/jobs')}${can('applications.view') ? companyLink('Review new applicants', '/company/applications?stage=APPLIED') + companyLink('Application pipeline', '/company/pipeline') : ''}${can('interviews.manage') || can('applications.view') ? companyLink('Interviews', '/company/interviews?period=upcoming') : ''}${can('analytics.view') ? companyLink('Analytics', '/company/analytics') : ''}</div></div>
  <div class="card" style="margin-top:18px"><h3 style="margin-top:0">Job status overview</h3>${companyJobStatuses.map((k) => `<div class="bar-row"><span>${statePill(k)}</span><div class="bar"><span style="width:${companyPct(jobs[k] || 0, total)}%"></span></div><a href="#/company/jobs?status=${k}"><strong>${jobs[k] || 0}</strong></a></div>`).join('')}</div>
  ${d.byStage ? `<div class="card" style="margin-top:18px"><h3 style="margin-top:0">Recruitment overview</h3>${companyStages.map((k) => `<div class="bar-row"><span>${stagePill(k)}</span><div class="bar"><span style="width:${companyPct(d.byStage[k] || 0, d.applicants)}%"></span></div><a href="#/company/applications?stage=${k}"><strong>${d.byStage[k] || 0}</strong></a></div>`).join('')}</div>` : ''}
  ${d.recentApplicants ? `<div class="card" style="margin-top:18px"><div class="row between"><h3 style="margin:0">Recent applicants</h3>${companyLink('View all', '/company/applications')}</div>${table(['Candidate', 'Job', 'Applied', 'Stage', ''], d.recentApplicants.map((a) => [esc(a.name), esc(a.job), fmt(a.appliedAt), stagePill(a.stage), `<a href="#/company/application/${a.id}">Open</a>`]), 'No applicants yet.')}</div>` : ''}
  ${d.interviews ? `<div class="card" style="margin-top:18px"><div class="row between"><h3 style="margin:0">Upcoming interviews</h3>${companyLink('View schedule', '/company/interviews?period=upcoming')}</div>${table(['Candidate', 'Job', 'When', 'Mode', ''], d.interviews.map((i) => [esc(i.candidate), esc(i.job), fmtT(i.scheduledAt), label(i.mode), `<a href="#/company/application/${i.applicationId}">Open</a>`]), 'None scheduled.')}</div>` : ''}
  <div class="card" style="margin-top:18px"><h3 style="margin-top:0">Current package</h3><p>${esc(d.plan.name)}${d.plan.isTrial ? ' ' + pill('Trial') : ''}${d.plan.endsAt ? ` <span class="muted">until ${fmt(d.plan.endsAt)}</span>` : ''}</p><p class="muted">Live jobs: ${esc(d.plan.liveJobs)} · Seats: ${esc(d.plan.seats)}</p>${companyLink('Plan & credits', '/company/plan')}</div>`);
}, R_COMP);

route('/company/profile', async () => {
  await refreshUser();
  const { company: c, member } = await api('/company/profile');
  const edit = can('company.manage');
  const fields = [c.name, c.description, c.website, c.location, c.logoUrl];
  const completion = companyPct(fields.filter((x) => String(x || '').trim()).length, fields.length);
  return CL('Company profile & settings', 'profile', `${verifyBanner()}
  <div class="grid-4">${stat('Profile completeness', completion + '%')}${stat('Verification', label(c.verification))}${stat('Your role', member.role)}${stat('Billing access', member.billingAccess ? 'Yes' : 'No')}</div>
  <div class="card" style="margin:18px 0"><h3 style="margin-top:0">Profile checklist</h3><div class="row wrap">${['Name', 'Description', 'Website', 'Location', 'Logo'].map((x, i) => pill(x + ': ' + (String(fields[i] || '').trim() ? 'Complete' : 'Missing'))).join('')}</div><p class="muted">Completeness is a guide only; verification is controlled by the administrator.</p>${c.verification === 'VERIFIED' ? companyLink('View public company profile', '/companies/' + c.id) : ''}</div>
  <div class="card"><div class="row between"><div class="row">${c.logoUrl ? `<img class="logo" src="${esc(logoSrc(c.logoUrl))}" alt="">` : ''}<div><strong>${esc(c.name)}</strong><div class="muted">Verification: ${statePill(c.verification)}</div>${c.verificationNote ? `<small class="muted">${esc(c.verificationNote)}</small>` : ''}</div></div></div>
  ${edit ? `<form class="form" data-submit="saveCompany">${field('Company name', 'name', { value: c.name, required: true })}${field('Description', 'description', { type: 'textarea', value: c.description, rows: 5 })}
    <div class="profile-grid">${field('Website', 'website', { value: c.website, placeholder: 'https://example.com' })}${field('Location', 'location', { value: c.location })}</div><button class="btn btn-primary" type="submit">Save profile</button></form>
    <form class="form" data-submit="uploadLogo"><div class="field"><label>Logo (PNG, JPG or WEBP, max 1 MB)</label><input type="file" name="file" accept=".png,.jpg,.jpeg,.webp"></div><button class="btn btn-outline" type="submit">Upload logo</button></form>`
    : `<p>${esc(c.description || '')}</p><p>${esc(c.website || '')} · ${esc(c.location || '')}</p><p class="muted">Your role cannot edit the company profile.</p>`}</div>
    <div class="card" style="margin-top:18px"><h3 style="margin-top:0">Workspace settings</h3><div class="row wrap">${can('team.manage') ? companyLink('Team & access', '/company/team') : ''}${companyLink('Plan & billing', '/company/plan')}${companyLink('Notifications', '/notifications')}</div><p class="muted">Permissions: ${esc(member.permissions.map((x) => x.replaceAll('.', ' · ')).join(', '))}</p></div>`);
}, R_COMP);
submits.saveCompany = async (d) => { await put('/company/profile', d); await refreshUser(); toast('Company profile saved'); refresh(); };
submits.uploadLogo = async (d, form) => {
  const file = form.elements.file.files[0]; if (!file) throw new Error('Choose an image first');
  const fd = new FormData(); fd.append('file', file);
  await api('/company/logo', { method: 'POST', form: fd }); toast('Logo updated'); refresh();
};

// ---------- Jobs ----------
// Closing-soon helpers: warn the company about published jobs that close within 7 days.
const daysLeft = (j, now = Date.now()) => {
  if (!j.closingDate) return null;
  const closing = new Date(j.closingDate);
  if (!Number.isFinite(closing.getTime())) return null;
  // Display calendar days in UTC, consistent with the closing date field.
  return Math.round((Date.parse(closing.toISOString().slice(0, 10)) - Date.parse(new Date(now).toISOString().slice(0, 10))) / 86400000);
};
const isClosingSoon = (j, now = Date.now()) => {
  const end = j.closingDate ? new Date(j.closingDate).getTime() : NaN;
  return j.status === 'PUBLISHED' && end >= now && end <= now + 7 * 86400000;
};
const closingBadge = (j) => {
  const now = Date.now();
  return isClosingSoon(j, now) ? ' ' + pill(daysLeft(j, now) === 0 ? 'Closes today' : `Closes in ${daysLeft(j, now)} day(s)`, 'st-OFFER') : '';
};
const closingWarning = (jobs) => { const n = jobs.filter(isClosingSoon).length; return n ? `<div class="alert warn">${n} published job(s) will close within 7 days.</div>` : ''; };
route('/company/jobs', async (p, q) => {
  await refreshUser();
  const { jobs } = await api(companyURL('/company/jobs', { q: q.q, status: q.status, type: q.type, workMode: q.workMode, deadline: q.deadline, sort: q.sort }));
  const mng = can('jobs.manage');
  return CL('My jobs', 'jobs', `${verifyBanner()}${closingWarning(jobs)}
  <form class="toolbar" data-submit="companyJobFilters"><input type="search" name="q" value="${esc(q.q)}" placeholder="Search title, location, specialization" aria-label="Search jobs">${companySelect('status', [['', 'All statuses'], ...companyJobStatuses.map((s) => [s, label(s)])], q.status, 'Job status')}
    ${companySelect('type', [['', 'All job types'], ...['FULL_TIME', 'PART_TIME', 'INTERNSHIP', 'CONTRACT'].map((s) => [s, label(s)])], q.type, 'Job type')}
    ${companySelect('workMode', [['', 'All work modes'], ...['ONSITE', 'REMOTE', 'HYBRID'].map((s) => [s, label(s)])], q.workMode, 'Work mode')}
    ${companySelect('deadline', [['', 'All deadlines'], ['soon', 'Closing in 7 days (published)'], ['past', 'Past deadline'], ['none', 'No deadline']], q.deadline, 'Deadline')}
    ${companySelect('sort', [['newest', 'Newest first'], ['oldest', 'Oldest first'], ['applicants', 'Most applicants'], ['deadline', 'Nearest deadline']], q.sort || 'newest', 'Sort jobs')}
    <button class="btn btn-primary" type="submit">Filter</button>${companyLink('Reset', '/company/jobs')}</form>
  <p class="muted">${jobs.length} job(s) found</p>${table(['Title', 'Status', 'Applicants', 'Closing (UTC)', 'Actions'], jobs.map((j) => [
    `<a href="#/company/job/${j.id}"><strong>${esc(j.title)}</strong></a><br><small class="muted">${esc(j.location || 'Location not set')} · ${esc(label(j.type))} · ${esc(label(j.workMode))}</small>${j.status === 'REJECTED' && j.rejectionReason ? `<br><small class="muted">Rejected: ${esc(j.rejectionReason)}</small>` : ''}`,
    statePill(j.status), j._count.applications, (j.closingDate ? toDateInput(j.closingDate) : '-') + closingBadge(j),
    `<div class="row wrap">${companyLink(mng ? 'Edit' : 'View', '/company/job/' + j.id)}
      ${mng && ['DRAFT', 'REJECTED', 'CLOSED'].includes(j.status) ? btn(j.status === 'CLOSED' ? 'Reopen' : 'Publish', 'pubJob', { id: j.id }, 'btn-primary') : ''}
      ${mng && ['PUBLISHED', 'PENDING_REVIEW'].includes(j.status) ? btn('Close', 'closeJob', { id: j.id }) : ''}
      ${mng ? btn('Duplicate', 'companyDuplicateJob', { id: j.id }) : ''}
      ${can('applications.view') ? companyLink('Pipeline', '/company/pipeline/' + j.id) : ''}
      ${mng && j.status === 'DRAFT' && !j._count.applications ? btn('Delete', 'delJob', { id: j.id }, 'btn-danger') : ''}</div>`]), 'No matching jobs.')}`,
  mng ? companyLink('New job', '/company/job/new', 'btn-primary') : '');
}, R_COMP);
submits.companyJobFilters = (d) => companyFilter('/company/jobs', d);
actions.companyDuplicateJob = async (el) => { if (!confirm('Create a new draft from this job? Applications and approval will not be copied.')) return; const { job } = await post(`/company/jobs/${el.dataset.id}/duplicate`); toast('Draft copied'); location.hash = '#/company/job/' + job.id; };

actions.goto = (el) => { location.hash = '#' + el.dataset.to; };
actions.pubJob = async (el) => { const r = await post(`/company/jobs/${el.dataset.id}/publish`); toast(r.message); refresh(); };
actions.closeJob = async (el) => { if (!confirm('Close this job? It will leave the public list.')) return; await post(`/company/jobs/${el.dataset.id}/close`); refresh(); };
actions.delJob = async (el) => { if (!confirm('Delete this draft?')) return; await del('/company/jobs/' + el.dataset.id); refresh(); };

async function jobForm(job) {
  const [tax, ai] = await Promise.all([api('/public/taxonomies'), api('/ai/status').catch(() => ({ enabled: [] }))]);
  const j = job || {};
  const editable = can('jobs.manage');
  return `${verifyBanner()}<div class="card"><form class="form" data-submit="saveJob" data-id="${j.id || ''}"><fieldset ${editable ? '' : 'disabled'} style="border:0;padding:0;margin:0;min-width:0">
    ${field('Job title', 'title', { value: j.title, required: true })}
    ${field('Description', 'description', { type: 'textarea', value: j.description, rows: 7, required: true })}
    ${field('Requirements', 'requirements', { type: 'textarea', value: j.requirements, rows: 4 })}
    <div class="profile-grid">
      ${field('Specialization', 'specialization', { options: [['', 'Select...'], ...tax.specializations.map((s) => [s, s])], value: j.specialization })}
      ${field('Location', 'location', { value: j.location })}
      ${field('Type', 'type', { options: ['FULL_TIME', 'PART_TIME', 'INTERNSHIP', 'CONTRACT'].map((s) => [s, label(s)]), value: j.type || 'FULL_TIME' })}
      ${field('Work mode', 'workMode', { options: ['ONSITE', 'REMOTE', 'HYBRID'].map((s) => [s, label(s)]), value: j.workMode || 'ONSITE' })}
      ${field('Minimum salary', 'salaryMin', { type: 'number', value: j.salaryMin ?? '', attrs: 'min="0" step="1"' })}${field('Maximum salary', 'salaryMax', { type: 'number', value: j.salaryMax ?? '', attrs: 'min="0" step="1"' })}
      ${field('Closing date (optional, end of day UTC)', 'closingDate', { type: 'date', value: toDateInput(j.closingDate) })}
    </div>
    <datalist id="skillList">${tax.skills.map((s) => `<option value="${esc(s)}">`).join('')}</datalist>
    ${field('Required skills (comma separated)', 'skills', { value: (j.skills || []).map((s) => s.skill.name).join(', '), attrs: 'list="skillList"' })}
    </fieldset><div class="row wrap">${editable ? `<button class="btn btn-primary" type="submit">${job ? 'Save changes' : 'Save as draft'}</button>${ai.enabled.includes('company.job_description') ? btn('Draft description (AI)', 'aiJob') : ''}` : '<span class="muted">Read-only access</span>'}${companyLink('Back', '/company/jobs')}</div>
  </form></div>`;
}
route('/company/job/new', async () => { if (!can('jobs.manage')) return CL('New job', 'jobs', empty('Your role cannot create jobs.')); return CL('New job', 'jobs', await jobForm(null)); }, R_COMP);
route('/company/job/:id', async ({ id }) => {
  const { job } = await api('/company/jobs/' + id);
  return CL(esc(job.title), 'jobs', `<p>${statePill(job.status)} ${job.rejectionReason ? `<span class="muted">Reason: ${esc(job.rejectionReason)}</span>` : ''}</p>` + await jobForm(job));
}, R_COMP);
submits.saveJob = async (d, form) => {
  if (d.salaryMin !== '' && d.salaryMax !== '' && Number(d.salaryMax) < Number(d.salaryMin)) throw new Error('Maximum salary cannot be below minimum salary');
  const body = { ...d, skills: csv(d.skills) };
  const id = form.dataset.id;
  if (id) await put('/company/jobs/' + id, body); else await post('/company/jobs', body);
  toast('Job saved'); location.hash = '#/company/jobs';
};
actions.aiJob = async () => {
  const title = $('input[name=title]')?.value;
  const r = await post('/ai/run', { task: 'company.job_description', input: { title } });
  $('textarea[name=description]').value = r.text; toast(r.label);
};

// ---------- Applicants ----------
route('/company/applications', async (p, q) => {
  const qs = companyQuery({ jobId: q.jobId, stage: q.stage, q: q.q, minMatch: q.minMatch, sort: q.sort });
  const [{ applications }, { jobs }] = await Promise.all([api('/company/applications' + (qs ? '?' + qs : '')), api('/company/jobs')]);
  const canCmp = can('applications.manage');
  return CL('Applicants', 'apps', `
  <form class="toolbar" data-submit="appFilters"><input name="q" type="search" aria-label="Search applicants" placeholder="Candidate or job" value="${esc(q.q)}">
    <select name="jobId"><option value="">All jobs</option>${jobs.map((j) => `<option value="${j.id}" ${q.jobId == j.id ? 'selected' : ''}>${esc(j.title)}</option>`).join('')}</select>
    <select name="stage"><option value="">All stages</option>${Object.entries(STAGE_LABEL).map(([k, v]) => `<option value="${k}" ${q.stage === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
    <input type="number" name="minMatch" min="0" max="100" step="1" aria-label="Minimum skill match" placeholder="Min. match %" value="${esc(q.minMatch)}">${companySelect('sort', [['newest', 'Newest first'], ['oldest', 'Oldest first'], ['match', 'Highest skill match']], q.sort || 'newest', 'Sort applicants')}
    <button class="btn btn-primary" type="submit">Filter</button>${companyLink('Reset', '/company/applications')}${canCmp ? btn('Compare selected', 'compareSel') : ''}</form><p class="muted">${applications.length} applicant(s) found. Skill match is a guide, not an automatic hiring decision.</p>
  ${table([canCmp ? '' : null, 'Candidate', 'Job', 'Applied', 'Match', 'Stage', ''].filter((h) => h !== null), applications.map((a) => [
    ...(canCmp ? [`<input type="checkbox" class="cmp" value="${a.id}">`] : []), esc(a.candidate.name), esc(a.job.title), fmt(a.appliedAt), a.aiAnalysis ? a.aiAnalysis.score + '%' : '', stagePill(a.stage), `<a href="#/company/application/${a.id}">Open</a>`]), 'No applicants match.')}`);
}, R_COMP);
submits.appFilters = (d) => companyFilter('/company/applications', d);
actions.compareSel = () => {
  const ids = [...document.querySelectorAll('.cmp:checked')].map((c) => c.value);
  if (ids.length < 2 || ids.length > 4) throw new Error('Select between two and four applicants');
  location.hash = '#/company/compare?ids=' + ids.slice(0, 4).join(',');
};
route('/company/compare', async (p, q) => {
  const { applicants } = await api('/company/applications/compare?ids=' + encodeURIComponent(q.ids || ''));
  const row = (name, fn) => `<tr><th>${name}</th>${applicants.map((a) => `<td>${fn(a)}</td>`).join('')}</tr>`;
  return CL('Compare applicants', 'apps', `<div class="table-wrap"><table class="table"><thead><tr><th></th>${applicants.map((a) => `<th><a href="#/company/application/${a.id}">${esc(a.name)}</a></th>`).join('')}</tr></thead><tbody>
    ${row('Job', (a) => esc(a.job))}${row('Stage', (a) => stagePill(a.stage))}${row('Skill match', (a) => (a.match != null ? a.match + '%' : '-'))}${row('Headline', (a) => esc(a.headline || '-'))}${row('Location', (a) => esc(a.location || '-'))}
    ${row('Skills', (a) => tags(a.skills))}${row('Missing skills', (a) => tags(a.missing))}${row('Experience entries', (a) => a.experiences)}${row('Education entries', (a) => a.educations)}</tbody></table></div><p><a href="#/company/applications">Back to applicants</a></p>`);
}, R_COMP);

route('/company/application/:id', async ({ id }) => {
  const [{ application: a }, bank] = await Promise.all([api('/company/applications/' + id), can('assessments.manage') ? api('/company/assessments') : { assessments: [] }]);
  const cp = a.candidate.candidate || {};
  window.__ivs = Object.fromEntries(a.interviews.map((i) => [i.id, i]));
  const mng = can('applications.manage'), ivm = can('interviews.manage');
  const closed = ['WITHDRAWN', 'REJECTED'].includes(a.stage);
  return CL(esc(a.candidate.name), 'apps', `
  <div class="card"><div class="row between"><div><div class="muted">Applied for <strong>${esc(a.job.title)}</strong> on ${fmt(a.appliedAt)}</div><div>${esc(a.candidate.email)}${cp.phone ? ' &middot; ' + esc(cp.phone) : ''}${cp.location ? ' &middot; ' + esc(cp.location) : ''}</div></div>${stagePill(a.stage)}</div>
    ${cp.headline ? `<p><strong>${esc(cp.headline)}</strong></p>` : ''}${cp.bio ? `<p class="pre">${esc(cp.bio)}</p>` : ''}
    ${a.document ? `<p>${btn('Download CV: ' + a.document.name, 'dlDoc', { id: a.document.id, name: a.document.name })}</p>` : '<p class="muted">No CV was attached.</p>'}
    ${a.coverNote ? `<p><strong>Cover note</strong></p><p class="pre">${esc(a.coverNote)}</p>` : ''}</div>
  ${a.aiAnalysis ? `<div class="card" style="margin-top:18px"><h3 style="margin-top:0">Skill match: ${a.aiAnalysis.score}%</h3><p class="muted">${esc(a.aiAnalysis.explanation)}</p>${tags(a.aiAnalysis.matchingSkills)}<p><strong>Missing</strong></p>${tags(a.aiAnalysis.missingSkills)}</div>` : ''}
  <div class="card" style="margin-top:18px"><h3 style="margin-top:0">Profile</h3><p><strong>Skills</strong></p>${tags((cp.skills || []).map((s) => s.skill.name)) || '<span class="muted">None</span>'}
    <p><strong>Experience</strong></p>${(cp.experiences || []).map((e) => `<div>${esc(e.title)} at ${esc(e.company)} <span class="muted">${yrs(e.startYear, e.endYear)}</span></div>`).join('') || '<span class="muted">None</span>'}
    <p><strong>Education</strong></p>${(cp.educations || []).map((e) => `<div>${esc(e.degree)}, ${esc(e.institution)} <span class="muted">${yrs(e.startYear, e.endYear)}</span></div>`).join('') || '<span class="muted">None</span>'}
    <p><strong>Certifications</strong></p>${(cp.certifications || []).map((c) => `<div>${esc(c.name)} ${c.year || ''}</div>`).join('') || '<span class="muted">None</span>'}</div>
  ${mng && a.stage !== 'WITHDRAWN' ? `<div class="card" style="margin-top:18px"><h3 style="margin-top:0">Move through the pipeline</h3><form class="form" data-submit="setStage" data-id="${a.id}"><div class="profile-grid">
    ${field('New stage', 'stage', { options: ['SHORTLISTED', 'INTERVIEW', 'OFFER', 'HIRED', 'REJECTED'].filter((s) => s !== a.stage).map((s) => [s, STAGE_LABEL[s]]) })}${field('Note (optional)', 'note')}</div><button class="btn btn-primary" type="submit">Update stage</button></form></div>` : ''}
  <div class="card" style="margin-top:18px"><div class="row between"><h3 style="margin:0">Interviews</h3>${ivm && !closed ? btn('Schedule interview', 'newInterview', { id: a.id }, 'btn-primary') : ''}</div>
    ${a.interviews.length ? table(['When', 'Mode', 'Link / place', 'Status', ''], a.interviews.map((i) => [fmtT(i.scheduledAt), label(i.mode), esc(i.link || ''), statePill(i.status) + (i.reportFinal ? ' ' + pill('Report final') : ''),
      `<div class="row wrap">${ivm && i.status === 'SCHEDULED' ? btn('Reschedule', 'editInterview', { id: i.id }) + btn('Cancel', 'cancelInterview', { id: i.id }, 'btn-danger') : ''}${ivm && i.status !== 'CANCELLED' ? btn(i.reportFinal ? 'View report' : 'Report', 'reportInterview', { id: i.id }) : ''}</div>`])) : '<p class="muted">No interviews yet.</p>'}</div>
  <div class="card" style="margin-top:18px"><h3 style="margin-top:0">Assessments</h3>
    ${a.assignments.length ? table(['Assessment', 'Assigned', 'Result'], a.assignments.map((s) => [esc(s.assessment.title), fmt(s.createdAt), s.attempts.length ? s.attempts.map((t) => (t.score != null ? `${t.score}% ${t.score >= s.assessment.passMark ? '(passed)' : '(below pass mark)'}` : label(t.status))).join(', ') : 'Not started'])) : '<p class="muted">None assigned.</p>'}
    ${can('assessments.manage') && !closed ? `<form class="form" data-submit="assignAsm" data-id="${a.id}"><div class="row">${field('Assign an assessment', 'assessmentId', { options: bank.assessments.map((b) => [b.id, `${b.title} (${b.durationMin} min)`]) })}<button class="btn btn-outline" type="submit">Assign</button></div></form>` : ''}</div>
  <div class="card" style="margin-top:18px"><h3 style="margin-top:0">Private notes</h3><p class="muted">Only your company sees these notes. The candidate never does.</p>
    ${mng ? `<form class="form" data-submit="addNote" data-id="${a.id}">${field('Add a note', 'text', { type: 'textarea', rows: 3, required: true })}<button class="btn btn-outline" type="submit">Save note</button></form>` : ''}
    ${a.notes.map((n) => `<div class="note"><p class="pre">${esc(n.text)}</p><small class="muted">${esc(n.authorName)} &middot; ${fmtT(n.createdAt)}</small></div>`).join('')}</div>
  <div class="card" style="margin-top:18px"><h3 style="margin-top:0">History</h3><div class="timeline">${a.events.map((e) => `<div><strong>${STAGE_LABEL[e.stage]}</strong> <span class="muted">${fmtT(e.createdAt)}${e.note ? ' - ' + esc(e.note) : ''}</span></div>`).join('')}</div></div>`);
}, R_COMP);
submits.setStage = async (d, form) => {
  if (d.stage === 'REJECTED' && !confirm('Reject this applicant? The candidate will be notified.')) return;
  await put(`/company/applications/${form.dataset.id}/stage`, d); toast('Stage updated'); refresh();
};
submits.addNote = async (d, form) => { await post(`/company/applications/${form.dataset.id}/notes`, d); toast('Note saved'); refresh(); };
submits.assignAsm = async (d, form) => { await post(`/company/applications/${form.dataset.id}/assessments`, { assessmentId: Number(d.assessmentId) }); toast('Assessment assigned'); refresh(); };

const ivFields = (i = {}) => `${field('Date and time', 'scheduledAt', { type: 'datetime-local', value: toLocalInput(i.scheduledAt), required: true })}
  ${field('Mode', 'mode', { options: ['ONLINE', 'ONSITE', 'PHONE'].map((s) => [s, label(s)]), value: i.mode || 'ONLINE' })}${field('Meeting link or address', 'link', { value: i.link })}`;
actions.newInterview = (el) => openModal('Schedule interview', `<form class="form" data-submit="saveInterview" data-app="${el.dataset.id}">${ivFields()}<button class="btn btn-primary" type="submit">Schedule</button></form>`);
actions.editInterview = (el) => openModal('Reschedule interview', `<form class="form" data-submit="saveInterview" data-iv="${el.dataset.id}">${ivFields(window.__ivs[el.dataset.id])}<button class="btn btn-primary" type="submit">Save</button></form>`);
submits.saveInterview = async (d, form) => {
  if (!d.scheduledAt || !(new Date(d.scheduledAt) > new Date())) throw new Error('Choose a future date and time');
  const body = { scheduledAt: new Date(d.scheduledAt).toISOString(), mode: d.mode, link: d.link };
  if (form.dataset.iv) await put('/company/interviews/' + form.dataset.iv, body); else await post(`/company/applications/${form.dataset.app}/interviews`, body);
  toast('Interview saved'); closeModal(); refresh();
};
actions.cancelInterview = async (el) => { if (!confirm('Cancel this interview? The candidate will be notified.')) return; await post(`/company/interviews/${el.dataset.id}/cancel`); refresh(); };
actions.reportInterview = (el) => {
  const i = window.__ivs[el.dataset.id];
  openModal('Interview report', i.reportFinal ? `<p class="muted">This report is final and read-only.</p><p class="pre">${esc(i.report)}</p>`
    : `<form class="form" data-submit="saveReport" data-id="${i.id}">${field('Report', 'report', { type: 'textarea', rows: 8, value: i.report, required: true })}${field('Finalise this report (it becomes read-only)', 'finalize', { type: 'checkbox' })}<button class="btn btn-primary" type="submit">Save report</button></form>`);
};
submits.saveReport = async (d, form) => {
  if (d.finalize && !confirm('Finalise this report? It cannot be edited afterwards.')) return;
  await put(`/company/interviews/${form.dataset.id}/report`, { report: d.report, finalize: d.finalize }); toast('Report saved'); closeModal(); refresh();
};

// ---------- Pipeline (per job) ----------
route('/company/pipeline', async () => {
  const [{ jobs }, { applications }] = await Promise.all([api('/company/jobs'), api('/company/applications')]);
  return CL('Application pipeline', 'review', `<div class="grid-4">${stat('Applicants', applications.length)}${stat('Awaiting review', applications.filter((a) => a.stage === 'APPLIED').length)}${stat('Interview stage', applications.filter((a) => a.stage === 'INTERVIEW').length)}${stat('Hired', applications.filter((a) => a.stage === 'HIRED').length)}</div><p class="muted">Choose a job to manage its recruitment stages.</p>${table(['Job', 'Status', 'Applicants', 'Awaiting review', ''], jobs.map((j) => [esc(j.title), statePill(j.status), j._count.applications, applications.filter((a) => a.job.id === j.id && a.stage === 'APPLIED').length, companyLink('Open pipeline', '/company/pipeline/' + j.id)]), 'No jobs yet.')}`);
}, R_COMP);
route('/company/pipeline/:jobId', async ({ jobId }, q) => {
  const [{ job }, { applications }] = await Promise.all([api('/company/jobs/' + jobId), api(companyURL('/company/applications', { jobId, q: q.q }))]);
  const cols = ['APPLIED', 'SHORTLISTED', 'INTERVIEW', 'OFFER', 'HIRED', 'REJECTED'];
  const mng = can('applications.manage');
  const wd = applications.filter((a) => a.stage === 'WITHDRAWN');
  return CL(`Pipeline: ${esc(job.title)}`, 'review', `<form class="toolbar" data-submit="companyPipelineFilter" data-job="${job.id}"><input type="search" name="q" aria-label="Search pipeline" placeholder="Search candidate" value="${esc(q.q)}"><button type="submit" class="btn btn-primary">Search</button>${companyLink('Reset', '/company/pipeline/' + job.id)}</form><p class="muted">${applications.length} applicant(s) shown · Scroll horizontally to see all six stages. ${mng ? 'Use Move to... to update a stage.' : 'Read-only access.'}</p><div class="board">${cols.map((c) => {
    const list = applications.filter((a) => a.stage === c);
    return `<div class="col"><div class="col-head">${STAGE_LABEL[c]} <span class="pill">${list.length}</span></div>${list.map((a) => `<div class="kcard"><a href="#/company/application/${a.id}"><strong>${esc(a.candidate.name)}</strong></a><div class="muted">${a.aiAnalysis ? 'Match ' + a.aiAnalysis.score + '%' : 'Match unavailable'} · ${fmt(a.appliedAt)}</div>
      ${mng ? `<select aria-label="Move ${esc(a.candidate.name)}" data-move="${a.id}"><option value="">Move to...</option>${cols.filter((x) => x !== c && x !== 'APPLIED').map((x) => `<option value="${x}">${STAGE_LABEL[x]}</option>`).join('')}</select>` : ''}</div>`).join('') || '<div class="muted small">Empty</div>'}</div>`;
  }).join('')}</div>${wd.length ? `<p class="muted">Withdrawn by the candidate: ${wd.map((a) => esc(a.candidate.name)).join(', ')}</p>` : ''}`, companyLink('All pipelines', '/company/pipeline') + companyLink('Back to jobs', '/company/jobs'));
}, R_COMP);
submits.companyPipelineFilter = (d, form) => companyFilter('/company/pipeline/' + form.dataset.job, d);

document.addEventListener('change', async (e) => {
  const sel = e.target.closest('select[data-move]');
  if (!sel || !sel.value) return;
  try {
    if (sel.value === 'REJECTED' && !confirm('Reject this applicant?')) { sel.value = ''; return; }
    await put(`/company/applications/${sel.dataset.move}/stage`, { stage: sel.value }); toast('Moved'); refresh();
  } catch (err) { toast(err.message, 'error'); sel.value = ''; }
});

// ---------- Interviews & assessments (read) ----------
route('/company/interviews', async (p, q) => {
  const period = q.period || 'upcoming';
  const { interviews } = await api(companyURL('/company/interviews', { period, status: q.status, mode: q.mode }));
  window.__ivs = Object.fromEntries(interviews.map((i) => [i.id, i]));
  const ivm = can('interviews.manage');
  return CL('Interviews', 'ints', `<form class="toolbar" data-submit="companyInterviewFilters">${companySelect('period', [['upcoming', 'Upcoming'], ['past', 'Past'], ['all', 'All dates']], period, 'Date range')}${companySelect('status', [['', 'All applicable statuses'], ...['SCHEDULED', 'COMPLETED', 'CANCELLED'].map((s) => [s, label(s)])], q.status, 'Status')}${companySelect('mode', [['', 'All modes'], ...['ONLINE', 'ONSITE', 'PHONE'].map((s) => [s, label(s)])], q.mode, 'Mode')}<button class="btn btn-primary" type="submit">Filter</button>${companyLink('Reset', '/company/interviews')}</form>
  <p class="muted">${interviews.length} interview(s) shown (up to 200). Times are displayed in your local time zone.</p>${table(['Candidate', 'Job', 'When', 'Mode / place', 'Status', 'Actions'], interviews.map((i) => [esc(i.candidate), esc(i.job), fmtT(i.scheduledAt), `${esc(label(i.mode))}${i.link ? '<br>' + esc(i.link) : ''}`, statePill(i.status), `<div class="row wrap">${can('applications.view') ? companyLink('Applicant', '/company/application/' + i.applicationId) : ''}${ivm && i.status === 'SCHEDULED' ? btn('Reschedule', 'editInterview', { id: i.id }) + btn('Cancel', 'cancelInterview', { id: i.id }, 'btn-danger') : ''}${ivm && i.status !== 'CANCELLED' ? btn(i.reportFinal ? 'View report' : 'Report', 'reportInterview', { id: i.id }) : ''}</div>`]), 'No interviews match.')}`, ivm && can('applications.view') ? companyLink('Choose applicant to schedule', '/company/applications', 'btn-primary') : '');
}, R_COMP);
submits.companyInterviewFilters = (d) => companyFilter('/company/interviews', d);

route('/company/assessments', async () => {
  const { assessments } = await api('/company/assessments');
  return CL('Assessments', 'asm', `<p class="muted">Assessments are created by the platform administrator. Assign one to an applicant from the applicant page.</p>${assessments.length ? `<div class="cards">${assessments.map((a) => `<div class="card"><h3 style="margin-top:0">${esc(a.title)}</h3><p class="muted">${esc(a.description || '')}</p>${tags([`${a.durationMin} min`, `${a.attempts} attempt(s)`, `Pass ${a.passMark}%`, a.specialization].filter(Boolean))}</div>`).join('')}</div>` : empty('No assessments are published yet.')}`);
}, R_COMP);

// ---------- Talent search ----------
route('/company/talent', async (p, q) => {
  const qs = new URLSearchParams(Object.entries(q).filter(([, v]) => v)).toString();
  const d = await api('/company/talent' + (qs ? '?' + qs : ''));
  if (!d.enabled) return CL('Talent search', 'talent', `<div class="card"><h3 style="margin-top:0">Not switched on</h3><p class="muted">${esc(d.message)}</p></div>`);
  return CL('Talent search', 'talent', `<form class="toolbar" data-submit="talentSearch"><input name="q" placeholder="Search skill or keyword" value="${esc(q.q || '')}"><button class="btn btn-primary" type="submit">Search</button></form>
  <p class="muted">Candidates who chose to be searchable. Full details need a CV unlock${d.cvUnlockEnabled ? ` (credits left: ${d.credits})` : ' (CV unlock is not switched on yet)'}.</p>
  ${d.candidates.length ? `<div class="jobs">${d.candidates.map((c) => `<div class="job"><div class="job-top"><div><h3>${c.unlocked ? esc(c.name) : 'Candidate #' + c.id}</h3><div class="company">${esc(c.headline || '')}${c.location ? ' &middot; ' + esc(c.location) : ''}</div></div>
    <div>${c.unlocked ? `${esc(c.email)}<br>${esc(c.phone || '')}` : c.canUnlock && d.cvUnlockEnabled ? btn('Unlock CV', 'unlock', { id: c.id }, 'btn-primary') : '<span class="muted">Details hidden</span>'}</div></div>
    ${tags(c.skills)}${c.unlocked ? c.documents.map((x) => btn('Download ' + x.name, 'dlDoc', { id: x.id, name: x.name })).join(' ') : ''}</div>`).join('')}</div>` : empty('No searchable candidates match.')}`);
}, R_COMP);
submits.talentSearch = async (d) => { location.hash = '#/company/talent' + (d.q ? '?q=' + encodeURIComponent(d.q) : ''); };
actions.unlock = async (el) => { if (!confirm('Unlock this candidate? This uses one CV unlock credit.')) return; await post(`/company/talent/${el.dataset.id}/unlock`); toast('Unlocked'); refresh(); };

// ---------- Analytics ----------
// Visual analytics: native Canvas and CSS; no chart library or CDN dependency.
const recruitmentSeries = [
  { key: 'applications', label: 'Applications received', color: '#2563eb' },
  { key: 'interviews', label: 'Interviews created', color: '#0f766e' }
];
const stageChartColors = ['#2563eb', '#0f766e', '#7c3aed', '#bb6908', '#287a40', '#b42318', '#64748b'];
const chartRange = (row) => row.start === row.end ? row.start : row.start + ' – ' + row.end;
const chartScale = (trend) => Math.max(1, ...trend.flatMap(row => recruitmentSeries.map(s => row[s.key] || 0)));
const recruitmentLegend = () => '<div class="row wrap" style="gap:16px;margin:10px 0">' + recruitmentSeries.map(s =>
  `<span><span aria-hidden="true" style="display:inline-block;width:12px;height:12px;border-radius:3px;background:${s.color};margin-right:6px"></span>${esc(s.label)}</span>`).join('') + '</div>';

function recruitmentLineChart(trend) {
  // Render at a fixed high resolution before the router inserts the responsive image.
  const canvas = document.createElement('canvas');
  canvas.width = 960; canvas.height = 370;
  const ctx = canvas.getContext('2d');
  if (!ctx) return recruitmentBarChart(trend);
  const styles = getComputedStyle(document.documentElement);
  const muted = styles.getPropertyValue('--muted').trim() || '#5b6780';
  const grid = styles.getPropertyValue('--line').trim() || '#e3e8f1';
  const left = 64, right = 935, top = 24, bottom = 302;
  const step = Math.max(1, Math.ceil(chartScale(trend) / 4));
  const max = step * 4;
  const x = i => trend.length === 1 ? (left + right) / 2 : left + i * (right - left) / (trend.length - 1);
  const y = value => bottom - value * (bottom - top) / max;
  ctx.font = '15px Inter, Arial, sans-serif';
  ctx.lineWidth = 1; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  for (let i = 0; i <= 4; i++) {
    const value = i * step, py = y(value);
    ctx.strokeStyle = grid; ctx.beginPath(); ctx.moveTo(left, py); ctx.lineTo(right, py); ctx.stroke();
    ctx.fillStyle = muted; ctx.fillText(String(value), left - 10, py);
  }
  ctx.textBaseline = 'top'; ctx.textAlign = 'center';
  const every = Math.max(1, Math.ceil(trend.length / 6));
  trend.forEach((row, i) => {
    const last = trend.length - 1;
    if (i === 0 || i === last || (i % every === 0 && last - i >= every)) {
      ctx.fillStyle = muted; ctx.fillText(row.start.slice(5), x(i), bottom + 13);
    }
  });
  ctx.fillStyle = muted; ctx.fillText('Period start (UTC)', (left + right) / 2, bottom + 39);
  for (const series of recruitmentSeries) {
    ctx.strokeStyle = series.color; ctx.fillStyle = series.color; ctx.lineWidth = 3;
    ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.beginPath();
    trend.forEach((row, i) => { if (i === 0) ctx.moveTo(x(i), y(row[series.key])); else ctx.lineTo(x(i), y(row[series.key])); });
    ctx.stroke();
    trend.forEach((row, i) => { ctx.beginPath(); ctx.arc(x(i), y(row[series.key]), 4, 0, 2 * Math.PI); ctx.fill(); });
  }
  return `<img src="${canvas.toDataURL('image/png')}" alt="Line chart of applications received and interviews created over the selected UTC period. Exact values are in chart data below." style="display:block;width:100%;height:auto;max-width:960px;margin:0 auto">`;
}

function recruitmentBarChart(trend) {
  const max = chartScale(trend);
  return `<div style="overflow-x:auto"><div role="img" aria-label="Grouped column chart of applications received and interviews created; exact values follow" style="display:grid;grid-template-columns:repeat(${trend.length},minmax(44px,1fr));gap:6px;min-width:${Math.max(420, trend.length * 48)}px;padding:12px 0 4px">
    ${trend.map(row => `<div style="min-width:0;text-align:center"><div style="height:200px;display:flex;align-items:flex-end;justify-content:center;gap:4px;border-bottom:1px solid var(--line)">${recruitmentSeries.map(s => `<div title="${esc(chartRange(row) + ' · ' + s.label + ': ' + row[s.key])}" style="width:36%;max-width:26px;height:${(row[s.key] / max) * 100}%;background:${s.color};border-radius:4px 4px 0 0"></div>`).join('')}</div><small class="muted" title="${esc(chartRange(row))}">${esc(row.start.slice(5))}</small></div>`).join('')}
  </div></div>`;
}

function recruitmentStageChart(byStage) {
  const stages = companyStages.map((key, i) => ({ key, count: byStage[key] || 0, color: stageChartColors[i % stageChartColors.length] }));
  const total = stages.reduce((n, s) => n + s.count, 0);
  let start = 0;
  const stops = stages.filter(s => s.count > 0).map(s => {
    const end = start + s.count / total * 100;
    const segment = `${s.color} ${start}% ${Math.min(100, end)}%`;
    start = end;
    return segment;
  });
  const background = total ? 'conic-gradient(' + stops.join(', ') + ')' : 'var(--line, #e3e8f1)';
  return `<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:24px">
    <div role="img" aria-label="${esc(total + ' total applications distributed by current stage')}" style="width:210px;height:210px;flex:0 0 210px;border-radius:50%;background:${background};display:grid;place-items:center">
      <div style="width:140px;height:140px;background:var(--white,#fff);border-radius:50%;display:flex;flex-direction:column;align-items:center;justify-content:center"><strong style="font-size:30px">${total}</strong><span class="muted">Applications</span></div>
    </div>
    <div style="flex:1;min-width:230px">${stages.map(s => `<div class="row between" style="gap:8px;margin:7px 0"><span><span aria-hidden="true" style="display:inline-block;width:12px;height:12px;border-radius:3px;background:${s.color};margin-right:7px"></span>${esc(STAGE_LABEL[s.key] || label(s.key))}</span><strong>${s.count} (${companyPct(s.count, total)}%)</strong></div>`).join('')}</div>
  </div>`;
}

function recruitmentActivity(d, chart) {
  const trend = d.trend || [];
  if (!trend.length) return '<p class="muted">Trend data unavailable. Restart the updated backend and apply the date range again.</p>';
  return `${recruitmentLegend()}<p class="muted">Each point represents up to ${d.bucketDays} UTC day(s).</p>${chart === 'bars' ? recruitmentBarChart(trend) : recruitmentLineChart(trend)}
    <details style="margin-top:12px"><summary>View chart data</summary>${table(['From (UTC)', 'To (UTC)', 'Applications', 'Interviews created'], trend.map(row => [esc(row.start), esc(row.end), row.applications, row.interviews]), 'No activity.')}</details>`;
}

route('/company/analytics', async (p, q) => {
  const d = await api(companyURL('/company/analytics', { from: q.from, to: q.to }));
  const max = Math.max(1, ...d.perJob.map((j) => j.count));
  const hired = d.byStage.HIRED || 0;
  const chart = q.chart === 'bars' ? 'bars' : 'line';
  window.__companyAnalytics = d;
  return CL('Company analytics', 'analytics', `<form class="toolbar" data-submit="period"><label class="muted">From (UTC)</label><input type="date" name="from" value="${toDateInput(d.from)}" required><label class="muted">To (UTC)</label><input type="date" name="to" value="${toDateInput(d.to)}" required>${companySelect('chart', [['line', 'Line chart'], ['bars', 'Grouped column chart']], chart, 'Activity chart type')}<button class="btn btn-primary" type="submit">Apply</button>${companyLink('Last 30 days', '/company/analytics')}</form>
  <div class="grid-4">${stat('Applications', d.applications)}${stat('Interviews created', d.interviews)}${stat('Average skill match', d.averageMatch != null ? d.averageMatch + '%' : 'N/A')}${stat('Currently hired', hired)}</div>
  <div class="card" style="margin-top:18px"><h3 style="margin-top:0">Hiring conversion</h3><p><strong>${d.applications ? companyPct(hired, d.applications) + '%' : 'N/A'}</strong> of applications received in the selected period are currently hired.</p><p class="muted">Stages reflect current application status, not historical transitions. Interviews count records created during the period independently. Average match excludes missing scores.</p></div>
  <div class="card" style="margin-top:18px"><h3 style="margin-top:0">Recruitment activity</h3>${recruitmentActivity(d, chart)}</div>
  <div class="card" style="margin-top:18px"><h3 style="margin-top:0">Applications by current stage</h3>${recruitmentStageChart(d.byStage)}</div>
  <div class="card" style="margin-top:18px"><h3 style="margin-top:0">Applications per job</h3>${d.perJob.length ? d.perJob.map((j) => `<div class="bar-row"><span>${esc(j.title)}</span><div class="bar"><span style="width:${(j.count / max) * 100}%"></span></div><strong>${j.count}</strong></div>`).join('') : '<p class="muted">No applications in this period.</p>'}</div>`, btn('Export CSV', 'companyExportAnalytics'));
}, R_COMP);
submits.period = (d) => { if (!d.from || !d.to || d.from > d.to) throw new Error('Choose a valid period'); companyFilter('/company/analytics', d); };
// Export aggregate analytics only, no candidate names or contact information. Protect spreadsheet cells from formula injection.
const companyCSVCell = (value) => { let v = String(value ?? ''); if (/^[\s]*[=+\-@]|^[\t\r\n]/.test(v)) v = "'" + v; return '"' + v.replaceAll('"', '""') + '"'; };
actions.companyExportAnalytics = () => {
  const d = window.__companyAnalytics;
  if (!d) throw new Error('Open analytics first');
  const rows = [['Category', 'Metric', 'Value'], ['Period UTC', 'From', toDateInput(d.from)], ['Period UTC', 'To', toDateInput(d.to)], ['Summary', 'Applications', d.applications], ['Summary', 'Interviews created', d.interviews], ['Summary', 'Average skill match (%)', d.averageMatch ?? 'N/A'], ['Summary', 'Currently hired (%)', d.applications ? companyPct(d.byStage.HIRED || 0, d.applications) : 'N/A'], ...companyStages.map((s) => ['Stage', s, d.byStage[s] || 0]), ...d.perJob.map((j) => ['Job', j.title, j.count]), ...(d.trend || []).flatMap(row => [['Activity applications', chartRange(row), row.applications], ['Activity interviews created', chartRange(row), row.interviews]])];
  const blob = new Blob(['\uFEFF' + rows.map((r) => r.map(companyCSVCell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = `merit-company-analytics-${toDateInput(d.from)}-${toDateInput(d.to)}.csv`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000); toast('Analytics exported');
};

// ---------- Team ----------
route('/company/team', async () => {
  const t = await api('/company/team');
  return CL('Team', 'team', `<p class="muted">Seats used: <strong>${t.seats.used}/${t.seats.limit}</strong> (members plus pending invitations)</p>
  ${table(['Name', 'Email', 'Role', 'Billing access', ''], t.members.map((m) => [esc(m.name), esc(m.email), m.isOwner ? pill('Owner') : `<select data-role="${m.id}">${t.roles.map((r) => `<option value="${r.id}" ${r.id === m.roleId ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}</select>`,
    m.isOwner ? 'Yes' : t.isOwner ? btn(m.billingAccess ? 'Revoke' : 'Grant', 'billing', { id: m.id, on: m.billingAccess ? 0 : 1 }) : (m.billingAccess ? 'Yes' : 'No'), m.isOwner ? '' : btn('Remove', 'rmMember', { id: m.id }, 'btn-danger')]))}
  <div class="card" style="margin-top:18px"><h3 style="margin-top:0">Invite a team member</h3><form class="form" data-submit="invite"><div class="profile-grid">${field('Email', 'email', { type: 'email', required: true })}${field('Role', 'roleId', { options: t.roles.map((r) => [r.id, r.name]) })}</div><button class="btn btn-primary" type="submit">Send invitation</button></form></div>
  <h3 style="margin-top:24px">Pending invitations</h3>${table(['Email', 'Role', 'Expires', ''], t.invitations.map((i) => [esc(i.email), esc(i.role), fmt(i.expiresAt), `<div class="row">${btn('Copy link', 'copyLink', { link: i.link })}${btn('Revoke', 'revoke', { id: i.id }, 'btn-danger')}</div>`]), 'No pending invitations.')}`);
}, R_COMP);
submits.invite = async (d) => { const r = await post('/company/invitations', { email: d.email, roleId: Number(d.roleId) }); toast('Invitation created. The email is captured for testing.'); openModal('Invitation link', `<p>Send this link to ${esc(r.invitation.email)}:</p><input class="copybox" value="${esc(r.invitation.link)}" readonly onclick="this.select()"><p class="muted">The same link is in the captured email (Admin &gt; Notifications).</p>`); refresh(); };
actions.copyLink = async (el) => { try { await navigator.clipboard.writeText(el.dataset.link); toast('Link copied'); } catch { openModal('Invitation link', `<input class="copybox" value="${esc(el.dataset.link)}" readonly onclick="this.select()">`); } };
actions.revoke = async (el) => { await del('/company/invitations/' + el.dataset.id); refresh(); };
actions.rmMember = async (el) => { if (!confirm('Remove this member from the company?')) return; await del('/company/members/' + el.dataset.id); refresh(); };
actions.billing = async (el) => { await put('/company/members/' + el.dataset.id, { billingAccess: el.dataset.on === '1' }); toast('Billing access updated'); refresh(); };
document.addEventListener('change', async (e) => {
  const sel = e.target.closest('select[data-role]');
  if (!sel) return;
  try { await put('/company/members/' + sel.dataset.role, { roleId: Number(sel.value) }); toast('Role updated'); } catch (err) { toast(err.message, 'error'); refresh(); }
});

// ---------- Plan, credits, invoices ----------
const usageBar = (name, u) => `<div class="bar-row"><span>${name}</span><div class="bar ${u.used >= u.limit && u.limit ? 'full' : ''}"><span style="width:${u.limit ? Math.min(100, (u.used / u.limit) * 100) : 0}%"></span></div><strong>${u.used}/${u.limit}</strong></div>`;
route('/company/plan', async () => {
  const d = await api('/company/plan');
  let invoices = null;
  if (d.canPurchase) { try { invoices = (await api('/company/invoices')).invoices; } catch { invoices = []; } }
  const c = d.current;
  return CL('Plan & credits', 'plan', `<div class="card"><div class="row between"><h3 style="margin:0">${c.name ? esc(c.name) : 'No package'} ${c.isTrial ? pill('Trial') : ''}</h3>${c.endsAt ? `<span class="muted">until ${fmt(c.endsAt)}</span>` : ''}</div>
    ${usageBar('Live jobs', c.liveJobs)}${usageBar('Team seats', c.seats)}${usageBar('CV unlocks (package)', c.cvUnlocks)}<p class="muted">Add-on credits (never expire): <strong>${c.addonCredits}</strong></p>
    ${!d.canPurchase ? '<p class="alert warn">You do not have billing access. Contact your billing administrator to buy or change a plan.</p>' : ''}</div>
  ${d.trials.length ? d.trials.map((t) => `<div class="card band" style="margin-top:18px"><div><h3 style="margin:0">${esc(t.title)}</h3><p class="muted" style="margin:4px 0 0">${t.days} days of ${esc(t.planName)}. One trial per company.</p></div>${d.canPurchase ? btn('Start trial', 'startTrial', { id: t.id }, 'btn-primary') : ''}</div>`).join('') : ''}
  <h3 style="margin-top:24px">Packages</h3><div class="cards">${d.plans.map((p) => `<div class="card"><h3 style="margin-top:0">${esc(p.name)}</h3><div class="price">${money(p.priceCents)}<small>/month</small></div><ul class="ticks"><li>${p.liveJobs} live jobs</li><li>${p.seats} seats</li><li>${p.cvUnlocks} CV unlocks</li></ul>${d.canPurchase ? btn(c.name === p.name && !c.isTrial ? 'Renew (test payment)' : 'Choose (test payment)', 'buyPlan', { id: p.id }, 'btn-primary') : ''}</div>`).join('') || empty('No packages are available.')}</div>
  ${d.addons.length ? `<h3 style="margin-top:24px">Add-ons</h3><div class="cards">${d.addons.map((a) => `<div class="card"><h3 style="margin-top:0">${esc(a.name)}</h3><div class="price">${money(a.priceCents)}</div>${d.canPurchase ? btn('Buy (test payment)', 'buyAddon', { id: a.id }) : ''}</div>`).join('')}</div>` : ''}
  ${invoices ? `<h3 style="margin-top:24px">Invoices</h3>${table(['#', 'Description', 'Amount', 'Date', 'Status', ''], invoices.map((i) => [i.id, esc(i.description), money(i.amountCents), fmt(i.createdAt), statePill(i.status) + (i.refund ? ' ' + pill('Refund ' + i.refund.status.toLowerCase()) : ''), !i.refund && i.status === 'PAID' ? btn('Request refund', 'refund', { id: i.id }) : '']), 'No invoices yet.')}<p class="muted">All payments are test data. No real money is charged.</p>` : ''}`);
}, R_COMP);
actions.buyPlan = async (el) => { if (!confirm('Choose this package? This is a test payment.')) return; await post('/company/plan/purchase', { planId: Number(el.dataset.id) }); toast('Package activated'); refresh(); };
actions.buyAddon = async (el) => { await post('/company/plan/addon', { addonId: Number(el.dataset.id) }); toast('Add-on purchased'); refresh(); };
actions.refund = (el) => openModal('Request a refund', `<form class="form" data-submit="refund" data-id="${el.dataset.id}">${field('Reason', 'reason', { type: 'textarea', rows: 4, required: true })}<button class="btn btn-primary" type="submit">Send request</button></form>`);
submits.refund = async (d, form) => { await post(`/company/invoices/${form.dataset.id}/refund`, d); toast('Refund requested'); closeModal(); refresh(); };

// ---------- Learning ----------
route('/company/learning', async () => {
  const d = await api('/company/learning');
  return CL('Team learning', 'learn', `<p class="muted">Local test adapter: progress is simulated, not tracked on a real course platform.</p>
  <div class="card"><form class="form" data-submit="assignCourse"><div class="profile-grid">${field('Team member', 'memberId', { options: d.members.map((m) => [m.id, m.name]) })}${field('Course', 'course', { options: d.courses })}</div><button class="btn btn-primary" type="submit">Assign course</button></form></div>
  <h3 style="margin-top:24px">Assignments</h3>${table(['Member', 'Course', 'Progress', ''], d.assignments.map((a) => [esc(a.memberName), esc(a.course), `<div class="bar"><span style="width:${a.progress}%"></span></div> ${a.progress}%`, a.progress < 100 ? btn('Simulate progress', 'advance', { id: a.id }) : pill('Completed', 'st-HIRED')]), 'No courses assigned.')}`);
}, R_COMP);
submits.assignCourse = async (d) => { await post('/company/learning', { memberId: Number(d.memberId), course: d.course }); toast('Course assigned'); refresh(); };
actions.advance = async (el) => { await post(`/company/learning/${el.dataset.id}/advance`); refresh(); };
