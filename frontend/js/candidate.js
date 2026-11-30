/* Candidate area */
const CAND = [['dash', 'Dashboard', '/candidate'], ['profile', 'My profile', '/candidate/profile'], ['docs', 'CVs & documents', '/candidate/documents'],
  ['saved', 'Saved jobs', '/candidate/saved'], ['apps', 'My applications', '/candidate/applications'], ['asm', 'Assessments', '/candidate/assessments'], ['notes', 'Notifications', '/notifications']];
const R_CAND = ['CANDIDATE'];

route('/candidate', async () => {
  const d = await api('/candidate/dashboard');
  const u = getUser();
  return dashLayout(`Hello, ${esc(u.name)}`, CAND, 'dash', `
  <div class="grid-4">${stat('Profile complete', d.completeness + '%')}${stat('Applications', d.applications)}${stat('Saved jobs', d.saved)}${stat('Unread notifications', d.unread)}</div>
  ${d.completeness < 100 ? `<div class="card" style="margin-top:18px"><strong>Complete your profile</strong><div class="bar"><span style="width:${d.completeness}%"></span></div><p class="muted">A complete profile with a CV gets better matches. <a href="#/candidate/profile">Edit profile</a></p></div>` : ''}
  <div class="card" style="margin-top:18px"><h3 style="margin-top:0">Applications by status</h3>${Object.keys(d.byStage).length ? Object.entries(d.byStage).map(([k, v]) => `${stagePill(k)} <strong>${v}</strong> &nbsp;`).join('') : '<span class="muted">No applications yet. <a href="#/jobs">Find a job</a></span>'}</div>
  <div class="card" style="margin-top:18px"><h3 style="margin-top:0">Upcoming interviews</h3>${d.interviews.length ? table(['Job', 'When', 'Mode', ''], d.interviews.map((i) => [esc(i.job), fmtT(i.scheduledAt), label(i.mode), `<a href="#/candidate/application/${i.applicationId}">Details</a>`])) : '<span class="muted">None scheduled.</span>'}</div>`);
}, R_CAND);

// ---------- Profile ----------
const sectionList = (items, render, kind) => items.length ? `<div class="list">${items.map((x) => `<div class="list-item"><div>${render(x)}</div>${btn('Delete', 'delItem', { kind, id: x.id }, 'btn-danger')}</div>`).join('')}</div>` : '<p class="muted">Nothing added yet.</p>';
const yrs = (a, b) => (a || b ? `${a || ''} - ${b || 'Present'}` : '');

route('/candidate/profile', async () => {
  const [{ profile: p, name, email }, tax, ai] = await Promise.all([api('/candidate/profile'), api('/public/taxonomies'), api('/ai/status')]);
  const aiOn = ai.enabled.includes('candidate.summary');
  return dashLayout('My profile', CAND, 'profile', `
  <div class="card"><div class="row between"><h3 style="margin:0">Basic information</h3><span class="pill">Profile ${p.completeness}% complete</span></div>
  <form class="form" data-submit="saveProfile"><div class="profile-grid">
    ${field('Full name', 'name', { value: name, required: true })}${field('Email', 'email', { value: email, attrs: 'readonly' })}
    ${field('Headline', 'headline', { value: p.headline })}${field('Phone', 'phone', { value: p.phone })}
    ${field('Location', 'location', { value: p.location })}
    ${field('Specialization', 'specialization', { options: [['', 'Select...'], ...tax.specializations.map((s) => [s, s])], value: p.specialization })}</div>
    ${field('Summary', 'bio', { type: 'textarea', value: p.bio, rows: 5 })}
    <div class="row"><button class="btn btn-primary" type="submit">Save</button>${aiOn ? btn('Suggest a summary (AI)', 'aiSummary') : ''}</div></form></div>

  <div class="card" style="margin-top:18px"><h3 style="margin-top:0">Skills</h3>
  <form class="form" data-submit="saveSkills"><datalist id="skillList">${tax.skills.map((s) => `<option value="${esc(s)}">`).join('')}</datalist>
    ${field('Skills (comma separated, up to 100)', 'skills', { value: p.skills.map((s) => s.skill.name).join(', '), attrs: 'list="skillList"', hint: 'Start typing to see suggestions, for example: ' + esc(tax.skills.slice(0, 3).join(', ')) })}
    ${tags(p.skills.map((s) => s.skill.name))}<button class="btn btn-primary" type="submit">Save skills</button></form></div>

  <div class="card" style="margin-top:18px"><h3 style="margin-top:0">Experience</h3>
  ${sectionList(p.experiences, (e) => `<strong>${esc(e.title)}</strong> at ${esc(e.company)} <span class="muted">${yrs(e.startYear, e.endYear)}</span><br><span class="muted">${esc(e.description || '')}</span>`, 'experiences')}
  <form class="form" data-submit="addItem" data-kind="experiences"><div class="profile-grid">${field('Job title', 'title', { required: true })}${field('Company', 'company', { required: true })}${field('Start year', 'startYear', { type: 'number' })}${field('End year (empty = present)', 'endYear', { type: 'number' })}</div>${field('Description', 'description', { type: 'textarea', rows: 2 })}<button class="btn btn-outline" type="submit">Add experience</button></form></div>

  <div class="card" style="margin-top:18px"><h3 style="margin-top:0">Education</h3>
  ${sectionList(p.educations, (e) => `<strong>${esc(e.degree)}</strong>${e.field ? ', ' + esc(e.field) : ''} - ${esc(e.institution)} <span class="muted">${yrs(e.startYear, e.endYear)}</span>`, 'educations')}
  <form class="form" data-submit="addItem" data-kind="educations"><div class="profile-grid">${field('Degree', 'degree', { required: true })}${field('Institution', 'institution', { required: true })}${field('Field of study', 'field')}<span></span>${field('Start year', 'startYear', { type: 'number' })}${field('End year', 'endYear', { type: 'number' })}</div><button class="btn btn-outline" type="submit">Add education</button></form></div>

  <div class="card" style="margin-top:18px"><h3 style="margin-top:0">Certifications</h3>
  ${sectionList(p.certifications, (c) => `<strong>${esc(c.name)}</strong>${c.issuer ? ', ' + esc(c.issuer) : ''} <span class="muted">${c.year || ''}</span>`, 'certifications')}
  <form class="form" data-submit="addItem" data-kind="certifications"><div class="profile-grid">${field('Name', 'name', { required: true })}${field('Issuer', 'issuer')}${field('Year', 'year', { type: 'number' })}</div><button class="btn btn-outline" type="submit">Add certification</button></form></div>

  <div class="card" style="margin-top:18px"><h3 style="margin-top:0">Privacy</h3>
  <p class="muted">These choices only matter once the platform switches on talent search. Companies never see your name or contact details unless you allow CV unlock.</p>
  <form class="form" data-submit="savePrivacy">${field('Let verified companies find me in talent search (searchable)', 'searchable', { type: 'checkbox', value: p.searchable })}
  ${field('Allow companies to unlock my full profile and CV', 'allowCvUnlock', { type: 'checkbox', value: p.allowCvUnlock })}<button class="btn btn-primary" type="submit">Save privacy</button></form></div>`);
}, R_CAND);

submits.saveProfile = async (d) => {
  await put('/candidate/profile', { name: d.name, headline: d.headline, phone: d.phone, location: d.location, bio: d.bio, specialization: d.specialization });
  await refreshUser(); toast('Profile saved'); refresh();
};
submits.saveSkills = async (d) => { await put('/candidate/skills', { skills: csv(d.skills) }); toast('Skills saved'); refresh(); };
submits.savePrivacy = async (d) => { await put('/candidate/privacy', { searchable: d.searchable, allowCvUnlock: d.allowCvUnlock }); toast('Privacy choices saved'); refresh(); };
submits.addItem = async (d, form) => {
  const s = Number(d.startYear), e = Number(d.endYear);
  if (s && e && e < s) throw new Error('End year cannot be before the start year');
  await post('/candidate/' + form.dataset.kind, d); toast('Saved'); refresh(); };
actions.delItem = async (el) => { if (!confirm('Delete this entry?')) return; await del(`/candidate/${el.dataset.kind}/${el.dataset.id}`); refresh(); };
actions.aiSummary = async () => {
  const p = (await api('/candidate/profile')).profile;
  const r = await post('/ai/run', { task: 'candidate.summary', input: { headline: p.headline || '', skills: p.skills.map((s) => s.skill.name) } });
  const ta = $('textarea[name=bio]'); if (ta) ta.value = r.text;
  toast(r.label);
};

// ---------- Documents ----------
route('/candidate/documents', async () => {
  const { documents, max } = await api('/candidate/documents');
  return dashLayout('CVs & documents', CAND, 'docs', `
  <div class="card"><p class="muted">Upload up to ${max} files (PDF, DOC, DOCX, max 5 MB each). Virus scanning is not available yet, so only upload files you trust.</p>
  <form class="form" data-submit="upload"><div class="field"><label>Choose a file</label><input type="file" name="file" accept=".pdf,.doc,.docx" required></div><button class="btn btn-primary" type="submit">Upload (${documents.length}/${max})</button></form></div>
  <div class="card" style="margin-top:18px"><h3 style="margin-top:0">CV builder</h3><p class="muted">Create a clean CV from your profile and save it to your documents.</p>${btn('Build my CV', 'buildCv', {}, 'btn-primary')}</div>
  <h3 style="margin-top:24px">My documents</h3>
  ${table(['Name', 'Size', 'Added', ''], documents.map((d) => [esc(d.name), (d.size / 1024).toFixed(0) + ' KB', fmt(d.createdAt), `<div class="row">${btn('Download', 'dlDoc', { id: d.id, name: d.name })}${btn('Delete', 'delDoc', { id: d.id }, 'btn-danger')}</div>`]), 'No documents uploaded yet.')}`);
}, R_CAND);
submits.upload = async (d, form) => {
  const file = form.elements.file.files[0];
  if (!file) throw new Error('Choose a file first');
  const fd = new FormData(); fd.append('file', file);
  await api('/candidate/documents', { method: 'POST', form: fd });
  toast('Uploaded'); refresh();
};
actions.buildCv = async () => { await post('/candidate/cv/build'); toast('CV created'); refresh(); };
actions.dlDoc = async (el) => downloadDoc(el.dataset.id, el.dataset.name);
actions.delDoc = async (el) => { if (!confirm('Delete this document?')) return; await del('/candidate/documents/' + el.dataset.id); refresh(); };

// ---------- Saved & applications ----------
route('/candidate/saved', async () => {
  const { jobs } = await api('/candidate/saved');
  return dashLayout('Saved jobs', CAND, 'saved', jobs.length ? `<div class="jobs">${jobs.map((j) => jobCard(j, jobs.map((x) => x.id))).join('')}</div>` : empty('You have not saved any jobs.', '<a class="btn btn-primary" href="#/jobs">Find jobs</a>'));
}, R_CAND);

route('/candidate/applications', async () => {
  const { applications } = await api('/candidate/applications');
  return dashLayout('My applications', CAND, 'apps', table(['Job', 'Company', 'Applied', 'Match', 'Status', ''],
    applications.map((a) => [`<a href="#/job/${a.job.id}">${esc(a.job.title)}</a>`, esc(a.job.company.name), fmt(a.appliedAt), a.aiAnalysis ? a.aiAnalysis.score + '%' : '', stagePill(a.stage), `<a href="#/candidate/application/${a.id}">Open</a>`]), 'You have not applied to any jobs yet.'));
}, R_CAND);

route('/candidate/application/:id', async ({ id }) => {
  const { application: a } = await api('/candidate/applications/' + id);
  const active = !['WITHDRAWN', 'REJECTED', 'HIRED'].includes(a.stage);
  return dashLayout(esc(a.job.title), CAND, 'apps', `
  <div class="card"><div class="row between"><div><div class="company">${esc(a.job.company.name)}${a.job.location ? ' &middot; ' + esc(a.job.location) : ''}</div><p class="muted">Applied ${fmt(a.appliedAt)}${a.document ? ' with ' + esc(a.document.name) : ''}</p></div><div>${stagePill(a.stage)}</div></div>
  ${active ? btn('Withdraw application', 'withdraw', { id: a.id }, 'btn-danger') : ''}</div>
  ${a.aiAnalysis ? `<div class="card" style="margin-top:18px"><h3 style="margin-top:0">Skill match: ${a.aiAnalysis.score}%</h3><p class="muted">${esc(a.aiAnalysis.explanation)}</p><p><strong>Matching:</strong></p>${tags(a.aiAnalysis.matchingSkills)}<p><strong>Missing:</strong></p>${tags(a.aiAnalysis.missingSkills)}</div>` : ''}
  <div class="card" style="margin-top:18px"><h3 style="margin-top:0">Interviews</h3>${a.interviews.length ? table(['When', 'Mode', 'Link / place', 'Status'], a.interviews.map((i) => [fmtT(i.scheduledAt), label(i.mode), esc(i.link || ''), statePill(i.status)])) : '<span class="muted">No interviews scheduled.</span>'}</div>
  ${a.assignments.length ? `<div class="card" style="margin-top:18px"><h3 style="margin-top:0">Assessments</h3>${table(['Assessment', 'Duration', 'Result'], a.assignments.map((s) => [esc(s.assessment.title), s.assessment.durationMin + ' min', s.attempts.length ? s.attempts.map((t) => t.score != null ? t.score + '%' : label(t.status)).join(', ') : `<a href="#/candidate/assessments">Take it</a>`]))}</div>` : ''}
  <div class="card" style="margin-top:18px"><h3 style="margin-top:0">History</h3><div class="timeline">${a.events.map((e) => `<div><strong>${STAGE_LABEL[e.stage]}</strong> <span class="muted">${fmtT(e.createdAt)}</span></div>`).join('')}</div></div>`);
}, R_CAND);
actions.withdraw = async (el) => { if (!confirm('Withdraw this application?')) return; await post(`/candidate/applications/${el.dataset.id}/withdraw`); toast('Application withdrawn'); refresh(); };

// ---------- Assessments ----------
route('/candidate/assessments', async () => {
  const { assessments } = await api('/candidate/assessments');
  return dashLayout('Assessments', CAND, 'asm', assessments.length ? `<div class="cards">${assessments.map((a) => {
    const left = a.attempts - a.used;
    return `<div class="card"><h3 style="margin-top:0">${esc(a.title)}</h3><p class="muted">${esc(a.description || '')}</p>${tags([`${a.durationMin} min`, `Pass mark ${a.passMark}%`, a.assigned ? 'Assigned to you' : null].filter(Boolean))}
      <p class="muted">Attempts used: ${a.used}/${a.attempts}${a.best != null ? ` &middot; Best score: ${a.best}%` : ''}</p>
      ${a.inProgress ? btn('Resume', 'startAsm', { id: a.id }, 'btn-primary') : left > 0 ? btn(a.used ? 'Retake' : 'Start', 'startAsm', { id: a.id }, 'btn-primary') : '<span class="pill">No attempts left</span>'}</div>`;
  }).join('')}</div>` : empty('No assessments are available for you right now.'));
}, R_CAND);
actions.startAsm = async (el) => {
  if (!confirm('The timer starts as soon as you begin. Continue?')) return;
  const r = await post(`/candidate/assessments/${el.dataset.id}/start`);
  location.hash = '#/candidate/attempt/' + r.attempt.id;
};

// Full-screen focus view with timer and autosave
route('/candidate/attempt/:id', async ({ id }) => {
  const d = await api('/candidate/attempts/' + id);
  if (d.result) {
    return `<div class="focus"><div class="card center"><h1>${esc(d.assessment.title)}</h1><div class="score big">${d.result.score}%</div>
      <p>${d.result.passed ? 'You passed.' : 'You did not reach the pass mark.'} ${d.result.status === 'EXPIRED' ? '<br><span class="muted">Time ran out and your saved answers were submitted automatically.</span>' : ''}</p>
      <a class="btn btn-primary" href="#/candidate/assessments">Back to assessments</a></div></div>`;
  }
  const end = new Date(d.attempt.endsAt).getTime();
  window.__attempt = { id, answers: { ...d.attempt.answers }, end, saveTimer: null };
  clearInterval(window.__timer);
  window.__timer = setInterval(async () => {
    const left = Math.max(0, Math.round((end - Date.now()) / 1000));
    const t = $('#timer'); if (t) t.textContent = `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`;
    if (left <= 0) { clearInterval(window.__timer); try { await post(`/candidate/attempts/${id}/submit`); } catch { /* ignore */ } router(); }
  }, 1000);
  return `<div class="focus"><div class="focus-bar"><strong>${esc(d.assessment.title)}</strong><span class="timer" id="timer">--:--</span></div>
  <form class="focus-body" data-submit="submitAttempt" data-id="${id}">
    ${d.questions.map((q, i) => `<div class="card q"><p><strong>${i + 1}. ${esc(q.text)}</strong></p>${q.options.map((o, k) => `<label class="opt"><input type="radio" name="q${q.id}" value="${k}" data-q="${q.id}" ${d.attempt.answers[q.id] === k ? 'checked' : ''}> ${esc(o)}</label>`).join('')}</div>`).join('')}
    <div class="row between"><small class="muted" id="saved">Answers are saved automatically.</small><button class="btn btn-primary" type="submit">Submit answers</button></div></form></div>`;
}, R_CAND);
document.addEventListener('change', (e) => {
  const r = e.target.closest('input[data-q]'); const at = window.__attempt;
  if (!r || !at) return;
  at.answers[r.dataset.q] = Number(r.value);
  clearTimeout(at.saveTimer);
  at.saveTimer = setTimeout(async () => {
    try { await put(`/candidate/attempts/${at.id}/answers`, { answers: at.answers }); const s = $('#saved'); if (s) s.textContent = 'Saved ' + new Date().toLocaleTimeString(); }
    catch (err) { toast(err.message, 'error'); }
  }, 400);
});
submits.submitAttempt = async (d, form) => {
  if (!confirm('Submit your answers now?')) return;
  const at = window.__attempt;
  await put(`/candidate/attempts/${form.dataset.id}/answers`, { answers: at?.answers || {} });
  await post(`/candidate/attempts/${form.dataset.id}/submit`);
  router();
};

// Stop the assessment timer when the user navigates away from the attempt page
window.addEventListener('hashchange', () => {
  if (!location.hash.startsWith('#/candidate/attempt/')) clearInterval(window.__timer);
});
