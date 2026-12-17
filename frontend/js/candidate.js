/* Candidate area */
const CAND = [['dash', 'Dashboard', '/candidate'], ['profile', 'My profile', '/candidate/profile'], ['docs', 'CVs & documents', '/candidate/documents'],
  ['jobs', 'Find jobs', '/jobs'], ['saved', 'Saved jobs', '/candidate/saved'], ['apps', 'My applications', '/candidate/applications'], ['asm', 'Assessments', '/candidate/assessments'], ['notes', 'Notifications', '/notifications']];
const R_CAND = ['CANDIDATE'];

route('/candidate', async () => {
  const d = await api('/candidate/dashboard');
  const u = getUser();
  return dashLayout(`Hello, ${esc(u.name)}`, CAND, 'dash', `
  <div class="row wrap" style="margin-bottom:18px"><a class="btn btn-primary" href="#/jobs">Find jobs</a><a class="btn btn-outline" href="#/candidate/profile">Edit profile</a><a class="btn btn-outline" href="#/candidate/documents">Manage CVs</a></div>
  <div class="grid-4">${stat('Profile complete', d.completeness + '%')}${stat('Applications', d.applications)}${stat('Saved jobs', d.saved)}${stat('Unread notifications', d.unread)}</div>
  ${d.completeness < 100 ? `<div class="card" style="margin-top:18px"><strong>Complete your profile</strong><div class="bar"><span style="width:${d.completeness}%"></span></div><p class="muted">Complete the remaining items to strengthen your profile.</p><div class="tags">${d.profileChecklist.map((x) => `<span class="tag">${x.done ? '✓' : '○'} ${esc(x.label)}</span>`).join('')}</div><a href="#/candidate/profile">Edit profile</a> · <a href="#/candidate/documents">Manage CVs</a></div>` : ''}
  <div class="card" style="margin-top:18px"><h3 style="margin-top:0">Applications by status</h3>${Object.keys(d.byStage).length ? Object.entries(d.byStage).map(([k, v]) => `${stagePill(k)} <strong>${v}</strong> &nbsp;`).join('') : '<span class="muted">No applications yet. <a href="#/jobs">Find a job</a></span>'}</div>
  <div class="card" style="margin-top:18px"><h3 style="margin-top:0">Upcoming interviews</h3>${d.interviews.length ? table(['Job', 'When', 'Mode', ''], d.interviews.map((i) => [esc(i.job), fmtT(i.scheduledAt), label(i.mode), `<a href="#/candidate/application/${i.applicationId}">Details</a>`])) : '<span class="muted">None scheduled.</span>'}</div>
  <div class="card" style="margin-top:18px"><div class="row between"><h3 style="margin:0">Recent application activity</h3><a href="#/candidate/applications">All applications</a></div>
  ${d.recent.length ? `<div class="list">${d.recent.map((e) => `<div class="list-item"><div><a href="#/candidate/application/${e.applicationId}"><strong>${esc(e.job)}</strong></a><div class="muted">${fmtT(e.createdAt)}</div></div>${stagePill(e.stage)}</div>`).join('')}</div>` : '<p class="muted">No recent application activity.</p>'}</div>
  <div class="card" style="margin-top:18px"><div class="row between"><h3 style="margin:0">Recommended jobs</h3><a href="#/jobs">Browse all jobs</a></div><p class="muted">Based on the skills in your profile, not a hiring decision.</p>
  ${d.recommended.length ? `<div class="list">${d.recommended.map((j) => `<div class="list-item"><div><strong>${esc(j.title)}</strong><div class="muted">${esc(j.company.name)} · ${label(j.workMode)}${j.location ? ' · ' + esc(j.location) : ''}</div><div class="bar-row"><span>${j.match}% skill match</span><div class="bar"><span style="width:${j.match}%"></span></div></div></div><a class="btn btn-outline" href="#/job/${j.id}">View job</a></div>`).join('')}</div>` : '<p class="muted">No matching open jobs yet. <a href="#/candidate/profile">Update your skills</a> or browse all jobs.</p>'}</div>`);
}, R_CAND);

// ---------- Profile ----------
const sectionList = (items, render, kind) => items.length ? `<div class="list">${items.map((x) => `<div class="list-item"><div>${render(x)}</div><div class="row wrap">${btn('Edit', 'candEditItem', { kind, id: x.id })}${btn('Delete', 'delItem', { kind, id: x.id }, 'btn-danger')}</div></div>`).join('')}</div>` : '<p class="muted">Nothing added yet.</p>';
const yrs = (a, b, present = false) => (a || b ? `${a || ''}${a && (b || present) ? ' – ' : ''}${b || (present && a ? 'Present' : '')}` : '');
const candYearAttrs = `min="1950" max="${new Date().getFullYear() + 6}" step="1"`;
const candItemForm = (kind, x = {}) => {
  const f = (label, name, opts = {}) => field(label, name, { value: x[name], ...opts });
  const year = (label, name) => f(label, name, { type: 'number', attrs: candYearAttrs });
  if (kind === 'experiences') return `<div class="profile-grid">${f('Job title', 'title', { required: true, attrs: 'maxlength="150"' })}${f('Company', 'company', { required: true, attrs: 'maxlength="150"' })}${year('Start year', 'startYear')}${year('End year (leave empty if current)', 'endYear')}</div>${field('I currently work here', 'current', { type: 'checkbox', value: Boolean(x.startYear && x.endYear == null) })}${f('Description', 'description', { type: 'textarea', rows: 3, attrs: 'maxlength="3000"' })}`;
  if (kind === 'educations') return `<div class="profile-grid">${f('Degree', 'degree', { required: true, attrs: 'maxlength="150"' })}${f('Institution', 'institution', { required: true, attrs: 'maxlength="150"' })}${f('Field of study', 'field', { attrs: 'maxlength="150"' })}<span></span>${year('Start year', 'startYear')}${year('End year', 'endYear')}</div>`;
  if (kind === 'certifications') return `<div class="profile-grid">${f('Name', 'name', { required: true, attrs: 'maxlength="150"' })}${f('Issuer', 'issuer', { attrs: 'maxlength="150"' })}${year('Year', 'year')}</div>`;
  throw new Error('Unknown profile section');
};
const candSkillChips = (skills) => skills.map((name) => `<span class="tag" style="display:inline-flex;align-items:center;gap:6px">${esc(name)} <button type="button" data-act="candRemoveSkill" data-name="${esc(name)}" aria-label="Remove ${esc(name)}" style="border:0;background:none;cursor:pointer;color:inherit;font-size:16px;padding:0 2px">×</button></span>`).join('');
const candReadSkills = (form) => [...form.querySelectorAll('[data-act="candRemoveSkill"]')].map((el) => el.dataset.name);
function candAddSkill(form) {
  const input = form.elements.skill;
  const names = candReadSkills(form);
  for (const name of csv(input.value)) {
    if (name.length > 60) throw new Error('Each skill must be 60 characters or less');
    if (!names.some((s) => s.toLowerCase() === name.toLowerCase())) names.push(name);
  }
  if (names.length > 100) throw new Error('You can add up to 100 skills');
  form.querySelector('[data-cand-skills]').innerHTML = candSkillChips(names);
  input.value = '';
}

route('/candidate/profile', async () => {
  const [{ profile: p, name, email }, tax, ai] = await Promise.all([api('/candidate/profile'), api('/public/taxonomies'), api('/ai/status')]);
  const aiOn = ai.enabled.includes('candidate.summary');
  return dashLayout('My profile', CAND, 'profile', `
  <div class="card"><div class="row between"><h3 style="margin:0">Basic information</h3><span class="pill">Profile ${p.completeness}% complete</span></div>
  <form class="form" data-submit="saveProfile"><div class="profile-grid">
    ${field('Full name', 'name', { value: name, required: true, attrs: 'minlength="2" maxlength="100"' })}${field('Email', 'email', { value: email, attrs: 'readonly' })}
    ${field('Headline', 'headline', { value: p.headline, attrs: 'maxlength="150"', placeholder: 'e.g. Junior Software Engineer' })}${field('Phone', 'phone', { value: p.phone, type: 'tel', attrs: 'maxlength="40"' })}
    ${field('Location', 'location', { value: p.location, attrs: 'maxlength="120"' })}
    ${field('Specialization', 'specialization', { options: [['', 'Select...'], ...tax.specializations.map((s) => [s, s])], value: p.specialization })}</div>
    ${field('Summary', 'bio', { type: 'textarea', value: p.bio, rows: 5, attrs: 'maxlength="4000"' })}
    <div class="row"><button class="btn btn-primary" type="submit">Save</button>${aiOn ? btn('Suggest a summary (AI)', 'aiSummary') : ''}</div></form></div>

  <div class="card" style="margin-top:18px"><h3 style="margin-top:0">Skills</h3>
  <form class="form" data-submit="saveSkills"><datalist id="skillList">${tax.skills.map((s) => `<option value="${esc(s)}">`).join('')}</datalist>
    <p class="muted">Add or remove individual skills, then save your changes. Up to 100 skills.</p>
    <div class="tags" data-cand-skills>${candSkillChips(p.skills.map((s) => s.skill.name))}</div>
    <div class="row wrap"><input name="skill" list="skillList" placeholder="e.g. Python, SQL" aria-label="Add skills" style="flex:1;min-width:140px"><button type="button" class="btn btn-outline" data-act="candAddSkill">Add skill</button></div>
    <button class="btn btn-primary" type="submit">Save skills</button></form></div>

  <div class="card" style="margin-top:18px"><h3 style="margin-top:0">Experience</h3>
  ${sectionList(p.experiences, (e) => `<strong>${esc(e.title)}</strong> at ${esc(e.company)} <span class="muted">${yrs(e.startYear, e.endYear, true)}</span><br><span class="muted">${esc(e.description || '')}</span>`, 'experiences')}
  <form class="form" data-submit="addItem" data-kind="experiences">${candItemForm('experiences')}<button class="btn btn-outline" type="submit">Add experience</button></form></div>

  <div class="card" style="margin-top:18px"><h3 style="margin-top:0">Education</h3>
  ${sectionList(p.educations, (e) => `<strong>${esc(e.degree)}</strong>${e.field ? ', ' + esc(e.field) : ''} - ${esc(e.institution)} <span class="muted">${yrs(e.startYear, e.endYear)}</span>`, 'educations')}
  <form class="form" data-submit="addItem" data-kind="educations">${candItemForm('educations')}<button class="btn btn-outline" type="submit">Add education</button></form></div>

  <div class="card" style="margin-top:18px"><h3 style="margin-top:0">Certifications</h3>
  ${sectionList(p.certifications, (c) => `<strong>${esc(c.name)}</strong>${c.issuer ? ', ' + esc(c.issuer) : ''} <span class="muted">${c.year || ''}</span>`, 'certifications')}
  <form class="form" data-submit="addItem" data-kind="certifications">${candItemForm('certifications')}<button class="btn btn-outline" type="submit">Add certification</button></form></div>

  <div class="card" style="margin-top:18px"><h3 style="margin-top:0">Privacy</h3>
  <p class="muted">These choices only matter once the platform switches on talent search. Companies never see your name or contact details unless you allow CV unlock.</p>
  <form class="form" data-submit="savePrivacy">${field('Let verified companies find me in talent search (searchable)', 'searchable', { type: 'checkbox', value: p.searchable })}
  ${field('Allow companies to unlock my full profile and CV', 'allowCvUnlock', { type: 'checkbox', value: p.allowCvUnlock })}<button class="btn btn-primary" type="submit">Save privacy</button></form></div>`);
}, R_CAND);

submits.saveProfile = async (d) => {
  await put('/candidate/profile', { name: d.name, headline: d.headline, phone: d.phone, location: d.location, bio: d.bio, specialization: d.specialization });
  await refreshUser(); toast('Profile saved'); refresh();
};
actions.candAddSkill = (el) => candAddSkill(el.closest('form'));
actions.candRemoveSkill = (el) => el.closest('.tag').remove();
submits.saveSkills = async (d, form) => { candAddSkill(form); await put('/candidate/skills', { skills: candReadSkills(form) }); toast('Skills saved'); refresh(); };
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || !e.target.matches('form[data-submit="saveSkills"] input[name="skill"]')) return;
  e.preventDefault();
  try { candAddSkill(e.target.closest('form')); } catch (err) { toast(err.message, 'error'); }
});
document.addEventListener('change', (e) => {
  if (!e.target.matches('form[data-kind="experiences"] input[name="current"]')) return;
  const end = e.target.form.elements.endYear;
  if (e.target.checked) end.value = '';
  end.disabled = e.target.checked;
});
submits.savePrivacy = async (d) => { await put('/candidate/privacy', { searchable: d.searchable, allowCvUnlock: d.allowCvUnlock }); toast('Privacy choices saved'); refresh(); };
const candItemPayload = (d, kind) => {
  const { current, ...data } = d;
  if (kind === 'experiences' && current) { if (!data.startYear) throw new Error('Enter a start year for your current job'); data.endYear = ''; }
  if (data.startYear && data.endYear && Number(data.endYear) < Number(data.startYear)) throw new Error('End year cannot be before the start year');
  return data;
};
submits.addItem = async (d, form) => { await post('/candidate/' + form.dataset.kind, candItemPayload(d, form.dataset.kind)); toast('Saved'); refresh(); };
actions.candEditItem = async (el) => {
  const { kind, id } = el.dataset;
  if (!['experiences', 'educations', 'certifications'].includes(kind)) throw new Error('Unknown profile section');
  const { profile } = await api('/candidate/profile');
  const x = profile[kind].find((item) => item.id === Number(id));
  if (!x) throw new Error('This entry no longer exists');
  openModal('Edit ' + ({ experiences: 'experience', educations: 'education', certifications: 'certification' }[kind]), `<form class="form" data-submit="candSaveItem" data-kind="${kind}" data-id="${x.id}">${candItemForm(kind, x)}<button type="submit" class="btn btn-primary">Save changes</button></form>`);
  const form = $('.modal form');
  if (kind === 'experiences' && form.elements.current.checked) form.elements.endYear.disabled = true;
};
submits.candSaveItem = async (d, form) => { const { kind, id } = form.dataset; await put(`/candidate/${kind}/${id}`, candItemPayload(d, kind)); closeModal(); toast('Entry updated'); refresh(); };
actions.delItem = async (el) => { if (!confirm('Delete this entry?')) return; await del(`/candidate/${el.dataset.kind}/${el.dataset.id}`); refresh(); };
actions.aiSummary = async () => {
  const p = (await api('/candidate/profile')).profile;
  const r = await post('/ai/run', { task: 'candidate.summary', input: { headline: p.headline || '', skills: p.skills.map((s) => s.skill.name) } });
  const ta = $('textarea[name=bio]'); if (ta) ta.value = r.text;
  toast(r.label);
};

// ---------- Documents ----------
const candDefaultKey = () => 'merit_candidate_preferred_cv_' + (getUser()?.id ?? getUser()?.email ?? 'unknown');
const candDefaultCv = () => { try { return Number(localStorage.getItem(candDefaultKey())) || null; } catch { return null; } };
function candSetDefaultCv(id) { if (id == null) localStorage.removeItem(candDefaultKey()); else localStorage.setItem(candDefaultKey(), String(id)); }
const candCanPreview = (d) => d.previewable ?? (/\.pdf$/i.test(d.name) || (d.mime === 'text/html' && /\.html$/i.test(d.name)));
let candPreviewUrl = null;
function candReleasePreview() { if (candPreviewUrl) URL.revokeObjectURL(candPreviewUrl); candPreviewUrl = null; }
// Clean up PDF object URLs when leaving the candidate page or closing a modal.
window.addEventListener('hashchange', candReleasePreview);
document.addEventListener('click', (e) => { if (e.target.closest('[data-act="closeModal"]')) candReleasePreview(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') candReleasePreview(); });
route('/candidate/documents', async () => {
  const { documents, max } = await api('/candidate/documents');
  const preferred = documents.some((d) => d.id === candDefaultCv()) ? candDefaultCv() : null;
  return dashLayout('CVs & documents', CAND, 'docs', `
  <div class="card"><p class="muted">Upload up to ${max} files (PDF, DOC, DOCX, max 5 MB each). Virus scanning is not available yet, so only upload files you trust.</p>
  <form class="form" data-submit="upload"><div class="field"><label>Choose a file</label><input type="file" name="file" accept=".pdf,.doc,.docx" required ${documents.length >= max ? 'disabled' : ''}></div><button class="btn btn-primary" type="submit" ${documents.length >= max ? 'disabled' : ''}>Upload (${documents.length}/${max})</button></form></div>
  <div class="card" style="margin-top:18px"><h3 style="margin-top:0">CV builder</h3><p class="muted">Create a clean CV from your profile and save it to your documents.</p>${documents.length < max ? btn('Build my CV', 'buildCv', {}, 'btn-primary') : '<p class="muted">Document limit reached. Delete an unused file first.</p>'}</div>
  <h3 style="margin-top:24px">My documents</h3><p class="muted">Set a preferred CV for quick applications from Saved jobs on this browser. PDF and generated CV previews are supported; Word documents can be downloaded.</p>
  ${table(['Name', 'Size', 'Added', ''], documents.map((d) => [`${esc(d.name)} ${d.id === preferred ? pill('Preferred CV', 'st-HIRED') : ''}`, (d.size / 1024).toFixed(0) + ' KB', fmt(d.createdAt), `<div class="row wrap">${candCanPreview(d) ? btn('Preview', 'candPreviewDoc', { id: d.id, name: d.name }) : ''}${btn('Download', 'dlDoc', { id: d.id, name: d.name })}${btn('Rename', 'candRenameDoc', { id: d.id, name: d.name })}${btn(d.id === preferred ? 'Clear preferred' : 'Set preferred', 'candPreferDoc', { id: d.id })}${btn('Delete', 'delDoc', { id: d.id }, 'btn-danger')}</div>`]), 'No documents uploaded yet.')}`);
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
actions.candRenameDoc = (el) => openModal('Rename document', `<form class="form" data-submit="candRenameDoc" data-id="${Number(el.dataset.id)}">${field('Document name', 'name', { value: el.dataset.name, required: true, attrs: 'maxlength="150"' })}<p class="muted">The original file extension is preserved.</p><button class="btn btn-primary" type="submit">Save name</button></form>`);
submits.candRenameDoc = async (d, form) => { await put('/candidate/documents/' + form.dataset.id, { name: d.name }); closeModal(); toast('Document renamed'); refresh(); };
actions.candPreferDoc = (el) => { const id = Number(el.dataset.id); candSetDefaultCv(candDefaultCv() === id ? null : id); toast('Preferred CV updated for this browser'); refresh(); };
actions.candPreviewDoc = async (el) => {
  const token = renderToken;
  const res = await fetch(`${API}/candidate/documents/${Number(el.dataset.id)}/preview`, { headers: { Authorization: 'Bearer ' + getToken() } });
  if (!res.ok) throw new Error('Preview unavailable. Try downloading the document instead.');
  const type = (res.headers.get('content-type') || '').split(';')[0];
  if (!['text/html', 'application/pdf'].includes(type)) throw new Error('Preview is not supported for this file');
  const content = type === 'text/html' ? await res.text() : await res.blob();
  if (token !== renderToken) return;
  candReleasePreview();
  if (type === 'text/html') {
    openModal(el.dataset.name, '<iframe title="Generated CV preview" sandbox="" style="width:100%;height:65vh;border:1px solid #ddd;background:white"></iframe>');
    $('.modal iframe').srcdoc = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">` + content;
  } else {
    candPreviewUrl = URL.createObjectURL(new Blob([content], { type: 'application/pdf' }));
    openModal(el.dataset.name, `<p class="muted">Open the PDF in your browser viewer.</p><a class="btn btn-primary" href="${esc(candPreviewUrl)}" target="_blank" rel="noopener noreferrer">Open PDF preview</a>`);
  }
};
actions.delDoc = async (el) => { if (!confirm('Delete this document? It may also be detached from existing applications.')) return; await del('/candidate/documents/' + el.dataset.id); if (candDefaultCv() === Number(el.dataset.id)) candSetDefaultCv(null); toast('Document deleted'); refresh(); };

// ---------- Saved & applications ----------
const candSavedCard = (j) => `<div class="job"><div class="job-top"><div><h3>${j.open ? `<a href="#/job/${j.id}">${esc(j.title)}</a>` : esc(j.title)}</h3><div class="company">${esc(j.company.name)}${j.location ? ' · ' + esc(j.location) : ''}</div></div>${j.open ? pill('Open', 'st-HIRED') : pill(j.expired ? 'Expired' : 'Unavailable', 'st-REJECTED')}</div>
  ${tags([label(j.type), label(j.workMode), j.specialization].filter(Boolean))}
  <div class="job-bottom"><span class="muted">${j.closingDate ? (j.expired ? 'Closing date passed: ' : 'Closes ') + fmt(j.closingDate) : 'No closing date listed'}</span><div class="row wrap">
  ${j.applicationId ? `<a class="btn btn-outline" href="#/candidate/application/${j.applicationId}">View application</a>` : j.open ? btn('Quick apply', 'candQuickApply', { id: j.id, title: j.title }, 'btn-primary') : ''}
  ${j.open ? `<a class="btn btn-outline" href="#/job/${j.id}">View job</a>` : ''}${btn('Remove', 'candRemoveSaved', { id: j.id }, 'btn-danger')}</div></div></div>`;
route('/candidate/saved', async (p, q) => {
  const { jobs } = await api('/candidate/saved');
  const filter = ['open', 'unavailable', 'applied'].includes(q.status) ? q.status : '';
  const search = (q.search || '').trim().toLowerCase();
  const visible = jobs.filter((j) => (!search || [j.title, j.company.name, j.location].some((v) => String(v || '').toLowerCase().includes(search))) && (!filter || (filter === 'open' ? j.open && !j.applicationId : filter === 'unavailable' ? !j.open : Boolean(j.applicationId))));
  return dashLayout('Saved jobs', CAND, 'saved', `<div class="card" style="margin-bottom:18px"><form class="toolbar" data-submit="candSavedFilters"><input name="search" aria-label="Search saved jobs" placeholder="Search saved jobs" value="${esc(q.search || '')}">${field('Status', 'status', { options: [['', 'All saved jobs'], ['open', 'Open to apply'], ['unavailable', 'Unavailable'], ['applied', 'Already applied']], value: filter })}<button class="btn btn-primary" type="submit">Filter</button><a href="#/candidate/saved">Reset</a></form><p class="muted">Showing ${visible.length} of ${jobs.length} saved jobs.</p></div>${visible.length ? `<div class="jobs">${visible.map(candSavedCard).join('')}</div>` : empty(jobs.length ? 'No saved jobs match your filters.' : 'You have not saved any jobs.', '<a class="btn btn-primary" href="#/jobs">Find jobs</a>')}`);
}, R_CAND);
function candFilterHash(path, d) { const qs = new URLSearchParams(Object.entries(d).filter(([, v]) => v)).toString(); const target = '#' + path + (qs ? '?' + qs : ''); if (location.hash === target) refresh(); else location.hash = target; }
submits.candSavedFilters = (d) => candFilterHash('/candidate/saved', d);
actions.candRemoveSaved = async (el) => { await del('/candidate/saved/' + el.dataset.id); toast('Removed from saved jobs'); refresh(); };
actions.candQuickApply = async (el) => {
  const { documents } = await api('/candidate/documents');
  const preferred = candDefaultCv();
  openModal('Apply for ' + el.dataset.title, `<form class="form" data-submit="candQuickApply" data-job="${Number(el.dataset.id)}">${field('CV', 'documentId', { options: [['', 'No CV attached'], ...documents.map((d) => [d.id, d.name])], value: documents.some((d) => d.id === preferred) ? preferred : '' })}${field('Cover note (optional)', 'coverNote', { type: 'textarea', rows: 4, attrs: 'maxlength="3000"' })}<p class="muted">Review your CV and note before submitting.</p><button class="btn btn-primary" type="submit">Submit application</button></form>`);
};
submits.candQuickApply = async (d, form) => { const r = await post(`/candidate/jobs/${form.dataset.job}/apply`, { documentId: d.documentId ? Number(d.documentId) : null, coverNote: d.coverNote }); closeModal(); toast(`Application sent. Skill match: ${r.match.score}%`); location.hash = '#/candidate/application/' + r.application.id; };

route('/candidate/applications', async (p, q) => {
  const { applications } = await api('/candidate/applications');
  const stage = Object.keys(STAGE_LABEL).includes(q.stage) ? q.stage : '';
  const sort = ['oldest', 'match'].includes(q.sort) ? q.sort : 'newest';
  const search = (q.search || '').trim().toLowerCase();
  const visible = applications.filter((a) => (!stage || a.stage === stage) && (!search || [a.job.title, a.job.company.name].some((v) => v.toLowerCase().includes(search))));
  visible.sort((a, b) => sort === 'match' ? (b.aiAnalysis?.score ?? -1) - (a.aiAnalysis?.score ?? -1) || new Date(b.appliedAt) - new Date(a.appliedAt) : sort === 'oldest' ? new Date(a.appliedAt) - new Date(b.appliedAt) : new Date(b.appliedAt) - new Date(a.appliedAt));
  return dashLayout('My applications', CAND, 'apps', `<div class="card" style="margin-bottom:18px"><form class="toolbar" data-submit="candAppFilters"><input name="search" aria-label="Search applications" placeholder="Job or company" value="${esc(q.search || '')}">${field('Status', 'stage', { options: [['', 'All statuses'], ...Object.entries(STAGE_LABEL)], value: stage })}${field('Sort', 'sort', { options: [['newest', 'Newest first'], ['oldest', 'Oldest first'], ['match', 'Highest match']], value: sort })}<button class="btn btn-primary" type="submit">Filter</button><a href="#/candidate/applications">Reset</a></form><p class="muted">Showing ${visible.length} of ${applications.length} applications.</p></div>${table(['Job', 'Company', 'Applied', 'Match', 'Status', ''],
    visible.map((a) => [esc(a.job.title), esc(a.job.company.name), fmt(a.appliedAt), a.aiAnalysis ? a.aiAnalysis.score + '%' : '—', stagePill(a.stage), `<a href="#/candidate/application/${a.id}">Open</a>`]), applications.length ? 'No applications match your filters.' : 'You have not applied to any jobs yet.')}`);
}, R_CAND);
submits.candAppFilters = (d) => candFilterHash('/candidate/applications', d);

route('/candidate/application/:id', async ({ id }) => {
  const { application: a } = await api('/candidate/applications/' + id);
  const active = !['WITHDRAWN', 'REJECTED', 'HIRED'].includes(a.stage);
  return dashLayout(esc(a.job.title), CAND, 'apps', `
  <div class="card"><div class="row between"><div><div class="company">${esc(a.job.company.name)}${a.job.location ? ' &middot; ' + esc(a.job.location) : ''}</div><p class="muted">Applied ${fmt(a.appliedAt)}${a.document ? ' with ' + esc(a.document.name) : ''}</p></div><div>${stagePill(a.stage)}</div></div>
  ${active ? btn('Withdraw application', 'withdraw', { id: a.id }, 'btn-danger') : ''}</div>
  <div class="card" style="margin-top:18px"><h3 style="margin-top:0">Cover note</h3>${a.coverNote ? `<p class="pre">${esc(a.coverNote)}</p>` : '<p class="muted">No cover note submitted.</p>'}</div>
  ${a.aiAnalysis ? `<div class="card" style="margin-top:18px"><h3 style="margin-top:0">Skill match: ${a.aiAnalysis.score}%</h3><p class="muted">${esc(a.aiAnalysis.explanation)}</p><p><strong>Matching:</strong></p>${tags(a.aiAnalysis.matchingSkills)}<p><strong>Missing:</strong></p>${tags(a.aiAnalysis.missingSkills)}</div>` : ''}
  <div class="card" style="margin-top:18px"><h3 style="margin-top:0">Interviews</h3>${a.interviews.length ? table(['When', 'Mode', 'Link / place', 'Status'], a.interviews.map((i) => [fmtT(i.scheduledAt), label(i.mode), esc(i.link || ''), statePill(i.status)])) : '<span class="muted">No interviews scheduled.</span>'}</div>
  ${a.assignments.length ? `<div class="card" style="margin-top:18px"><h3 style="margin-top:0">Assessments</h3>${table(['Assessment', 'Duration', 'Result'], a.assignments.map((s) => [esc(s.assessment.title), s.assessment.durationMin + ' min', s.attempts.length ? s.attempts.map((t) => t.score != null ? t.score + '%' : label(t.status)).join(', ') : `<a href="#/candidate/assessments">Take it</a>`]))}</div>` : ''}
  <div class="card" style="margin-top:18px"><h3 style="margin-top:0">Application timeline</h3>${a.events.length ? `<div class="timeline">${a.events.map((e, index) => `<div><div class="row wrap"><span class="tag">${index + 1}</span>${stagePill(e.stage)}${index === a.events.length - 1 ? '<strong>Latest update</strong>' : ''}</div><div class="muted" style="margin-top:6px">${fmtT(e.createdAt)}</div></div>`).join('')}</div>` : '<p class="muted">No status history yet.</p>'}</div>`);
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
