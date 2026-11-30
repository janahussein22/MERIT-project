/* Company (employer) area */
const R_COMP = ['COMPANY'];
const COMP = () => [
  ['dash', 'Dashboard', '/company'], ['jobs', 'Jobs', '/company/jobs'],
  ['apps', 'Applicants', '/company/applications', can('applications.view')],
  ['ints', 'Interviews', '/company/interviews', can('applications.view') || can('interviews.manage')],
  ['asm', 'Assessments', '/company/assessments', can('assessments.manage') || can('applications.view')],
  ['talent', 'Talent search', '/company/talent', can('talent.view')],
  ['analytics', 'Analytics', '/company/analytics', can('analytics.view')],
  ['team', 'Team', '/company/team', can('team.manage')],
  ['learn', 'Learning', '/company/learning', can('learning.manage')],
  ['plan', 'Plan & credits', '/company/plan'], ['profile', 'Company profile', '/company/profile'], ['notes', 'Notifications', '/notifications']
];
const CL = (title, active, body, act = '') => dashLayout(title, COMP(), active, body, act);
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
  return CL(esc(getUser().company?.name || 'Company'), 'dash', `${verifyBanner()}
  <div class="grid-4">${stat('Live jobs', d.plan.liveJobs)}${stat('Team seats', d.plan.seats)}${d.applicants != null ? stat('Applicants', d.applicants) + stat('New (not reviewed)', d.newApplicants) : ''}</div>
  <div class="card" style="margin-top:18px"><h3 style="margin-top:0">Package</h3><p>${esc(d.plan.name)}${d.plan.isTrial ? ' ' + pill('Trial') : ''}${d.plan.endsAt ? ` <span class="muted">until ${fmt(d.plan.endsAt)}</span>` : ''}</p><a href="#/company/plan">Plan & credits</a></div>
  <div class="card" style="margin-top:18px"><h3 style="margin-top:0">Jobs by status</h3>${Object.keys(d.jobs).length ? Object.entries(d.jobs).map(([k, v]) => `${statePill(k)} <strong>${v}</strong> &nbsp;`).join('') : '<span class="muted">No jobs yet. <a href="#/company/job/new">Create your first job</a></span>'}</div>
  ${d.interviews ? `<div class="card" style="margin-top:18px"><h3 style="margin-top:0">Upcoming interviews</h3>${d.interviews.length ? table(['Candidate', 'Job', 'When', 'Mode', ''], d.interviews.map((i) => [esc(i.candidate), esc(i.job), fmtT(i.scheduledAt), label(i.mode), `<a href="#/company/application/${i.applicationId}">Open</a>`])) : '<span class="muted">None scheduled.</span>'}</div>` : ''}`);
}, R_COMP);

route('/company/profile', async () => {
  const { company: c } = await api('/company/profile');
  const edit = can('company.manage');
  return CL('Company profile', 'profile', `${verifyBanner()}
  <div class="card"><div class="row between"><div class="row">${c.logoUrl ? `<img class="logo" src="${esc(logoSrc(c.logoUrl))}" alt="">` : ''}<div><strong>${esc(c.name)}</strong><div class="muted">Verification: ${statePill(c.verification)}</div>${c.verificationNote ? `<small class="muted">${esc(c.verificationNote)}</small>` : ''}</div></div></div>
  ${edit ? `<form class="form" data-submit="saveCompany">${field('Company name', 'name', { value: c.name, required: true })}${field('Description', 'description', { type: 'textarea', value: c.description, rows: 5 })}
    <div class="profile-grid">${field('Website', 'website', { value: c.website, placeholder: 'https://example.com' })}${field('Location', 'location', { value: c.location })}</div><button class="btn btn-primary" type="submit">Save</button></form>
    <form class="form" data-submit="uploadLogo"><div class="field"><label>Logo (PNG, JPG or WEBP, max 1 MB)</label><input type="file" name="file" accept=".png,.jpg,.jpeg,.webp"></div><button class="btn btn-outline" type="submit">Upload logo</button></form>`
    : `<p>${esc(c.description || '')}</p><p class="muted">Your role cannot edit the company profile.</p>`}</div>`);
}, R_COMP);
submits.saveCompany = async (d) => { await put('/company/profile', d); await refreshUser(); toast('Company profile saved'); refresh(); };
submits.uploadLogo = async (d, form) => {
  const file = form.elements.file.files[0]; if (!file) throw new Error('Choose an image first');
  const fd = new FormData(); fd.append('file', file);
  await api('/company/logo', { method: 'POST', form: fd }); toast('Logo updated'); refresh();
};

// ---------- Jobs ----------
// Closing-soon helpers: warn the company about published jobs that close within 7 days.
const daysLeft = (j) => (j.closingDate ? Math.ceil((new Date(j.closingDate) - Date.now()) / 86400000) : null);
const isClosingSoon = (j) => j.status === 'PUBLISHED' && daysLeft(j) !== null && daysLeft(j) >= 0 && daysLeft(j) <= 7;
const closingBadge = (j) => (isClosingSoon(j) ? ' ' + pill(daysLeft(j) === 0 ? 'Closes today' : `Closes in ${daysLeft(j)} day(s)`, 'st-OFFER') : '');
const closingWarning = (jobs) => { const n = jobs.filter(isClosingSoon).length; return n ? `<div class="alert warn">${n} published job(s) will close within 7 days.</div>` : ''; };
route('/company/jobs', async () => {
  await refreshUser();
  const { jobs } = await api('/company/jobs');
  const mng = can('jobs.manage');
  return CL('Jobs', 'jobs', `${verifyBanner()}${closingWarning(jobs)}${table(['Title', 'Status', 'Applicants', 'Closing', ''], jobs.map((j) => [
    `<a href="#/company/job/${j.id}"><strong>${esc(j.title)}</strong></a>${j.status === 'REJECTED' && j.rejectionReason ? `<br><small class="muted">Rejected: ${esc(j.rejectionReason)}</small>` : ''}`,
    statePill(j.status), j._count.applications, (j.closingDate ? fmt(j.closingDate) : '-') + closingBadge(j),
    `<div class="row wrap">${mng ? btn('Edit', 'goto', { to: '/company/job/' + j.id }) : ''}
      ${mng && ['DRAFT', 'REJECTED', 'CLOSED'].includes(j.status) ? btn(j.status === 'CLOSED' ? 'Reopen' : 'Publish', 'pubJob', { id: j.id }, 'btn-primary') : ''}
      ${mng && ['PUBLISHED', 'PENDING_REVIEW'].includes(j.status) ? btn('Close', 'closeJob', { id: j.id }) : ''}
      ${can('applications.view') ? btn('Pipeline', 'goto', { to: '/company/pipeline/' + j.id }) : ''}
      ${mng && j.status === 'DRAFT' && !j._count.applications ? btn('Delete', 'delJob', { id: j.id }, 'btn-danger') : ''}</div>`]), 'No jobs yet.')}`,
  mng ? '<a class="btn btn-primary" href="#/company/job/new">New job</a>' : '');
}, R_COMP);
actions.goto = (el) => { location.hash = '#' + el.dataset.to; };
actions.pubJob = async (el) => { const r = await post(`/company/jobs/${el.dataset.id}/publish`); toast(r.message); refresh(); };
actions.closeJob = async (el) => { if (!confirm('Close this job? It will leave the public list.')) return; await post(`/company/jobs/${el.dataset.id}/close`); refresh(); };
actions.delJob = async (el) => { if (!confirm('Delete this draft?')) return; await del('/company/jobs/' + el.dataset.id); refresh(); };

async function jobForm(job) {
  const [tax, ai] = await Promise.all([api('/public/taxonomies'), api('/ai/status')]);
  const j = job || {};
  return `${verifyBanner()}<div class="card"><form class="form" data-submit="saveJob" data-id="${j.id || ''}">
    ${field('Job title', 'title', { value: j.title, required: true })}
    ${field('Description', 'description', { type: 'textarea', value: j.description, rows: 7, required: true })}
    ${field('Requirements', 'requirements', { type: 'textarea', value: j.requirements, rows: 4 })}
    <div class="profile-grid">
      ${field('Specialization', 'specialization', { options: [['', 'Select...'], ...tax.specializations.map((s) => [s, s])], value: j.specialization })}
      ${field('Location', 'location', { value: j.location })}
      ${field('Type', 'type', { options: ['FULL_TIME', 'PART_TIME', 'INTERNSHIP', 'CONTRACT'].map((s) => [s, label(s)]), value: j.type || 'FULL_TIME' })}
      ${field('Work mode', 'workMode', { options: ['ONSITE', 'REMOTE', 'HYBRID'].map((s) => [s, label(s)]), value: j.workMode || 'ONSITE' })}
      ${field('Minimum salary', 'salaryMin', { type: 'number', value: j.salaryMin ?? '' })}${field('Maximum salary', 'salaryMax', { type: 'number', value: j.salaryMax ?? '' })}
      ${field('Closing date (optional)', 'closingDate', { type: 'date', value: toDateInput(j.closingDate) })}
    </div>
    <datalist id="skillList">${tax.skills.map((s) => `<option value="${esc(s)}">`).join('')}</datalist>
    ${field('Required skills (comma separated)', 'skills', { value: (j.skills || []).map((s) => s.skill.name).join(', '), attrs: 'list="skillList"' })}
    <div class="row"><button class="btn btn-primary" type="submit">Save as draft</button>${ai.enabled.includes('company.job_description') ? btn('Draft description (AI)', 'aiJob') : ''}<a class="btn btn-outline" href="#/company/jobs">Back</a></div>
  </form></div>`;
}
route('/company/job/new', async () => CL('New job', 'jobs', await jobForm(null)), R_COMP);
route('/company/job/:id', async ({ id }) => {
  const { job } = await api('/company/jobs/' + id);
  return CL(esc(job.title), 'jobs', `<p>${statePill(job.status)} ${job.rejectionReason ? `<span class="muted">Reason: ${esc(job.rejectionReason)}</span>` : ''}</p>` + await jobForm(job));
}, R_COMP);
submits.saveJob = async (d, form) => {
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
  const qs = new URLSearchParams(Object.entries(q).filter(([, v]) => v)).toString();
  const [{ applications }, { jobs }] = await Promise.all([api('/company/applications' + (qs ? '?' + qs : '')), api('/company/jobs')]);
  const canCmp = can('applications.manage');
  return CL('Applicants', 'apps', `
  <form class="toolbar" data-submit="appFilters">
    <select name="jobId"><option value="">All jobs</option>${jobs.map((j) => `<option value="${j.id}" ${q.jobId == j.id ? 'selected' : ''}>${esc(j.title)}</option>`).join('')}</select>
    <select name="stage"><option value="">All stages</option>${Object.entries(STAGE_LABEL).map(([k, v]) => `<option value="${k}" ${q.stage === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
    <button class="btn btn-primary" type="submit">Filter</button>${canCmp ? btn('Compare selected', 'compareSel') : ''}</form>
  ${table([canCmp ? '' : null, 'Candidate', 'Job', 'Applied', 'Match', 'Stage', ''].filter((h) => h !== null), applications.map((a) => [
    ...(canCmp ? [`<input type="checkbox" class="cmp" value="${a.id}">`] : []), esc(a.candidate.name), esc(a.job.title), fmt(a.appliedAt), a.aiAnalysis ? a.aiAnalysis.score + '%' : '', stagePill(a.stage), `<a href="#/company/application/${a.id}">Open</a>`]), 'No applicants match.')}`);
}, R_COMP);
submits.appFilters = async (d) => { const qs = new URLSearchParams(Object.entries(d).filter(([, v]) => v)).toString(); location.hash = '#/company/applications' + (qs ? '?' + qs : ''); };
actions.compareSel = () => {
  const ids = [...document.querySelectorAll('.cmp:checked')].map((c) => c.value);
  if (ids.length < 2) throw new Error('Select at least two applicants (up to 4)');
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
  const body = { scheduledAt: d.scheduledAt ? new Date(d.scheduledAt).toISOString() : '', mode: d.mode, link: d.link };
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
route('/company/pipeline/:jobId', async ({ jobId }) => {
  const [{ job }, { applications }] = await Promise.all([api('/company/jobs/' + jobId), api('/company/applications?jobId=' + jobId)]);
  const cols = ['APPLIED', 'SHORTLISTED', 'INTERVIEW', 'OFFER', 'HIRED', 'REJECTED'];
  const mng = can('applications.manage');
  const wd = applications.filter((a) => a.stage === 'WITHDRAWN');
  return CL(`Pipeline: ${esc(job.title)}`, 'jobs', `<div class="board">${cols.map((c) => {
    const list = applications.filter((a) => a.stage === c);
    return `<div class="col"><div class="col-head">${STAGE_LABEL[c]} <span class="pill">${list.length}</span></div>${list.map((a) => `<div class="kcard"><a href="#/company/application/${a.id}"><strong>${esc(a.candidate.name)}</strong></a><div class="muted">${a.aiAnalysis ? 'Match ' + a.aiAnalysis.score + '%' : ''}</div>
      ${mng ? `<select data-move="${a.id}"><option value="">Move to...</option>${cols.filter((x) => x !== c && x !== 'APPLIED').map((x) => `<option value="${x}">${STAGE_LABEL[x]}</option>`).join('')}</select>` : ''}</div>`).join('') || '<div class="muted small">Empty</div>'}</div>`;
  }).join('')}</div>${wd.length ? `<p class="muted">Withdrawn by the candidate: ${wd.map((a) => esc(a.candidate.name)).join(', ')}</p>` : ''}`, '<a class="btn btn-outline" href="#/company/jobs">Back to jobs</a>');
}, R_COMP);
document.addEventListener('change', async (e) => {
  const sel = e.target.closest('select[data-move]');
  if (!sel || !sel.value) return;
  try {
    if (sel.value === 'REJECTED' && !confirm('Reject this applicant?')) { sel.value = ''; return; }
    await put(`/company/applications/${sel.dataset.move}/stage`, { stage: sel.value }); toast('Moved'); refresh();
  } catch (err) { toast(err.message, 'error'); sel.value = ''; }
});

// ---------- Interviews & assessments (read) ----------
route('/company/interviews', async () => {
  const { interviews } = await api('/company/interviews');
  return CL('Interviews', 'ints', table(['Candidate', 'Job', 'When', 'Mode', 'Status', ''], interviews.map((i) => [esc(i.candidate), esc(i.job), fmtT(i.scheduledAt), label(i.mode), statePill(i.status), `<a href="#/company/application/${i.applicationId}">Open</a>`]), 'No interviews yet.'));
}, R_COMP);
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
route('/company/analytics', async (p, q) => {
  const qs = new URLSearchParams(Object.entries(q).filter(([, v]) => v)).toString();
  const d = await api('/company/analytics' + (qs ? '?' + qs : ''));
  const max = Math.max(1, ...d.perJob.map((j) => j.count));
  return CL('Analytics', 'analytics', `<form class="toolbar" data-submit="period"><label class="muted">From</label><input type="date" name="from" value="${toDateInput(d.from)}"><label class="muted">To</label><input type="date" name="to" value="${toDateInput(d.to)}"><button class="btn btn-primary" type="submit">Apply</button></form>
  ${d.applications ? `<div class="grid-4">${stat('Applications', d.applications)}${stat('Interviews scheduled', d.interviews)}${stat('Average match', d.averageMatch != null ? d.averageMatch + '%' : '-')}${stat('Hired', d.byStage.HIRED || 0)}</div>
  <div class="card" style="margin-top:18px"><h3 style="margin-top:0">By stage</h3>${Object.entries(d.byStage).map(([k, v]) => `${stagePill(k)} <strong>${v}</strong> &nbsp;`).join('')}</div>
  <div class="card" style="margin-top:18px"><h3 style="margin-top:0">Applications per job</h3>${d.perJob.map((j) => `<div class="bar-row"><span>${esc(j.title)}</span><div class="bar"><span style="width:${(j.count / max) * 100}%"></span></div><strong>${j.count}</strong></div>`).join('')}</div>` : empty('No applications in this period.')}`);
}, R_COMP);
submits.period = async (d) => { location.hash = `#/company/analytics?from=${d.from}&to=${d.to}`; };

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