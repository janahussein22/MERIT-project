/* Admin area */
const R_ADM = ['ADMIN'];
const ADM = [['dash', 'Dashboard', '/admin'], ['companies', 'Companies', '/admin/companies'], ['review', 'Job review', '/admin/jobs?status=PENDING_REVIEW'], ['jobs', 'All jobs', '/admin/jobs'],
  ['people', 'People', '/admin/people'], ['plans', 'Plans & pricing', '/admin/plans'], ['roles', 'Roles', '/admin/roles'], ['tax', 'Taxonomies', '/admin/taxonomies'],
  ['asm', 'Assessments', '/admin/assessments'], ['subs', 'Subscriptions', '/admin/subscriptions'], ['trials', 'Trials', '/admin/trials'], ['addons', 'Add-ons', '/admin/addons'],
  ['notif', 'Notifications', '/admin/notifications'], ['ai', 'AI', '/admin/ai'], ['settings', 'Settings', '/admin/settings'], ['integ', 'Integrations', '/admin/integrations'],
  ['store', 'Store integration', '/admin/store'], ['audit', 'Audit log', '/admin/audit']];
const AL = (title, active, body, act = '') => dashLayout(title, ADM, active, body, act);
const toggles = {};

document.addEventListener('change', async (e) => {
  const t = e.target.closest('[data-tg]');
  if (!t || !toggles[t.dataset.tg]) return;
  try { await toggles[t.dataset.tg](t); } catch (err) { toast(err.message, 'error'); refresh(); }
});

const qstr = (q) => {
  const s = new URLSearchParams(Object.entries(q).filter(([, v]) => v)).toString();
  return s ? '?' + s : '';
};

route('/admin', async () => {
  const { stats: s } = await api('/admin/dashboard');
  return AL('Admin dashboard', 'dash', `<div class="grid-4">${stat('People', s.people)}${stat('Candidates', s.candidates)}${stat('Companies', s.companies)}${stat('Applications', s.applications)}${stat('Live jobs', s.liveJobs)}${stat('All jobs', s.jobs)}${stat('Interviews', s.interviews)}</div>
  <div class="card" style="margin-top:18px"><h3 style="margin-top:0">Needs your attention</h3><p><a href="#/admin/companies?status=PENDING">${s.pendingCompanies} companies waiting for verification</a></p><p><a href="#/admin/jobs?status=PENDING_REVIEW">${s.pendingJobs} jobs waiting for review</a></p></div>`);
}, R_ADM);

// ---------- Companies ----------
route('/admin/companies', async (p, q) => {
  const { companies } = await api('/admin/companies' + qstr(q));
  return AL('Companies', 'companies', `<form class="toolbar" data-submit="admFilter" data-to="/admin/companies"><input name="q" placeholder="Search name" value="${esc(q.q || '')}"><select name="status"><option value="">All statuses</option>${['PENDING', 'VERIFIED', 'REJECTED', 'REVOKED'].map((s) => `<option ${q.status === s ? 'selected' : ''} value="${s}">${label(s)}</option>`).join('')}</select><button class="btn btn-primary" type="submit">Filter</button></form>
  ${table(['Company', 'Verification', 'Jobs', 'Members', 'Package', ''], companies.map((c) => [`<strong>${esc(c.name)}</strong>${c.featured ? ' ' + pill('Featured') : ''}`, statePill(c.verification), c._count.jobs, c._count.members, c.subscription?.plan ? esc(c.subscription.plan.name) + (c.subscription.isTrial ? ' (trial)' : '') : '-', `<a href="#/admin/company/${c.id}">Open</a>`]), 'No companies found.')}`);
}, R_ADM);

submits.admFilter = async (d, form) => {
  location.hash = '#' + form.dataset.to + qstr(d);
};

route('/admin/company/:id', async ({ id }) => {
  const { company: c } = await api('/admin/companies/' + id);
  const act = (a, text, cls) => btn(text, 'companyDecision', { id: c.id, action: a }, cls);

  return AL(esc(c.name), 'companies', `<div class="card"><p>Verification: ${statePill(c.verification)} ${c.verificationNote ? `<span class="muted">${esc(c.verificationNote)}</span>` : ''}</p>
  <p>${esc(c.location || '')} ${c.website ? '&middot; ' + esc(c.website) : ''}</p><p class="pre">${esc(c.description || '')}</p>
  <div class="row wrap">${['PENDING', 'REJECTED'].includes(c.verification) ? act('approve', 'Approve', 'btn-primary') : ''}${['PENDING'].includes(c.verification) ? act('reject', 'Reject', 'btn-danger') : ''}${c.verification === 'VERIFIED' ? act('revoke', 'Revoke verification', 'btn-danger') : ''}${c.verification === 'REVOKED' ? act('restore', 'Restore', 'btn-primary') : ''}
  ${btn(c.featured ? 'Remove featured logo' : 'Feature logo', 'feature', { id: c.id, on: c.featured ? 0 : 1 })}</div></div>
  <h3 style="margin-top:24px">Members</h3>${table(['Name', 'Email', 'Role'], c.members.map((m) => [esc(m.user.name), esc(m.user.email), m.isOwner ? 'Owner' : esc(m.role.name)]))}
  <h3 style="margin-top:24px">Jobs</h3>${table(['Title', 'Status'], c.jobs.map((j) => [esc(j.title), statePill(j.status)]), 'No jobs.')}`, '<a class="btn btn-outline" href="#/admin/companies">Back</a>');
}, R_ADM);

actions.companyDecision = async (el) => {
  const a = el.dataset.action;
  const note = ['reject', 'revoke'].includes(a) ? prompt('Reason / note for the company (optional):') : '';
  if (note === null) return;
  if (!confirm(`${label(a)} this company?`)) return;
  await post(`/admin/companies/${el.dataset.id}/${a}`, { note: note || undefined });
  toast('Done');
  refresh();
};

actions.feature = async (el) => {
  await post(`/admin/companies/${el.dataset.id}/featured`, { featured: el.dataset.on === '1' });
  refresh();
};

// ---------- Jobs ----------
route('/admin/jobs', async (p, q) => {
  const { jobs } = await api('/admin/jobs' + qstr(q));
  const review = q.status === 'PENDING_REVIEW';

  return AL(review ? 'Job review' : 'All jobs', review ? 'review' : 'jobs', `<p class="muted">${review ? 'Approve or reject jobs submitted by companies.' : 'Read-only platform view. Admins cannot see applicants or notes.'}</p>
  <form class="toolbar" data-submit="admFilter" data-to="/admin/jobs"><input name="q" placeholder="Search title" value="${esc(q.q || '')}"><select name="status"><option value="">All statuses</option>${['DRAFT', 'PENDING_REVIEW', 'PUBLISHED', 'REJECTED', 'CLOSED'].map((s) => `<option ${q.status === s ? 'selected' : ''} value="${s}">${label(s)}</option>`).join('')}</select><button class="btn btn-primary" type="submit">Filter</button></form>
  ${table(['Job', 'Company', 'Status', 'Applicants', ''], jobs.map((j) => [`<strong>${esc(j.title)}</strong>`, `<a href="#/admin/company/${j.company.id}">${esc(j.company.name)}</a> ${statePill(j.company.verification)}`, statePill(j.status), j.applicantCount,
    `<div class="row wrap">${btn('View', 'viewJob', { id: j.id })}${j.status === 'PENDING_REVIEW' ? btn('Approve', 'jobApprove', { id: j.id }, 'btn-primary') + btn('Reject', 'jobReject', { id: j.id }, 'btn-danger') : ''}</div>`]), 'No jobs found.')}`);
}, R_ADM);

actions.viewJob = async (el) => {
  const { job: j } = await api('/admin/jobs/' + el.dataset.id);
  openModal(j.title, `<p>${esc(j.company.name)} ${statePill(j.status)}</p><p class="pre">${esc(j.description)}</p>${j.requirements ? `<p class="pre">${esc(j.requirements)}</p>` : ''}${tags(j.skills.map((s) => s.skill.name))}${j.rejectionReason ? `<p class="muted">Rejection reason: ${esc(j.rejectionReason)}</p>` : ''}`);
};

actions.jobApprove = async (el) => {
  await post(`/admin/jobs/${el.dataset.id}/approve`);
  toast('Job approved');
  refresh();
};

actions.jobReject = async (el) => {
  const reason = prompt('Reason for rejection (the company will see this):');
  if (!reason) return;
  await post(`/admin/jobs/${el.dataset.id}/reject`, { reason });
  toast('Job rejected');
  refresh();
};

// ---------- People ----------
route('/admin/people', async (p, q) => {
  const { people } = await api('/admin/people' + qstr(q));

  // NEW: filter people by status
  const filteredPeople = q.status
    ? people.filter((u) => u.status === q.status)
    : people;

  const me = getUser();

  return AL('People', 'people', `<p class="muted">Passwords are never visible. Admins cannot read candidate CVs.</p>

  <form class="toolbar" data-submit="admFilter" data-to="/admin/people">
    <input name="q" placeholder="Search name or email" value="${esc(q.q || '')}">

    <select name="role">
      <option value="">All roles</option>
      ${['CANDIDATE', 'COMPANY', 'ADMIN'].map((s) => `<option ${q.role === s ? 'selected' : ''} value="${s}">${label(s)}</option>`).join('')}
    </select>

    <!-- NEW: Status filter -->
    <select name="status">
      <option value="">All statuses</option>
      ${['ACTIVE', 'SUSPENDED', 'BLOCKED'].map((s) => `<option ${q.status === s ? 'selected' : ''} value="${s}">${label(s)}</option>`).join('')}
    </select>

    <button class="btn btn-primary" type="submit">Filter</button>
  </form>

  ${table(['Name', 'Email', 'Role', 'Company', 'Status', ''], filteredPeople.map((u) => {
    const self = u.id === me.id;
    const b = [];

    if (!self) {
      if (u.status === 'ACTIVE' && u.role !== 'ADMIN') {
        b.push(
          btn('Suspend', 'person', { id: u.id, a: 'suspend' }),
          btn('Block', 'person', { id: u.id, a: 'block' }, 'btn-danger')
        );
      }

      if (u.status === 'SUSPENDED') {
        b.push(btn('Reinstate', 'person', { id: u.id, a: 'reinstate' }, 'btn-primary'));
      }

      if (u.status === 'BLOCKED') {
        b.push(btn('Unblock', 'person', { id: u.id, a: 'unblock' }, 'btn-primary'));
      }

      if (u.role === 'ADMIN') {
        b.push(btn('Remove admin', 'person', { id: u.id, a: 'remove-admin' }, 'btn-danger'));
      } else if (u.role === 'CANDIDATE' && u.status === 'ACTIVE') {
        b.push(btn('Make admin', 'person', { id: u.id, a: 'grant-admin' }));
      }
    }

    return [
      esc(u.name),
      esc(u.email),
      label(u.role),
      u.membership ? esc(u.membership.company.name) + (u.membership.isOwner ? ' (owner)' : '') : '',
      statePill(u.status),
      `<div class="row wrap">${b.join('')}</div>`
    ];
  }), 'No people found.')}`);
}, R_ADM);

actions.person = async (el) => {
  if (!confirm(`${label(el.dataset.a.replace('-', ' '))}?`)) return;
  await post(`/admin/people/${el.dataset.id}/${el.dataset.a}`);
  toast('Done');
  refresh();
};

// ---------- Plans ----------
const planForm = (p = {}) => `<form class="form" data-submit="savePlan" data-id="${p.id || ''}">${field('Name', 'name', { value: p.name, required: true })}${field('Description', 'description', { type: 'textarea', value: p.description, rows: 2 })}
  <div class="profile-grid">${field('Price (cents per month)', 'priceCents', { type: 'number', value: p.priceCents ?? 0, required: true })}${field('Live jobs', 'liveJobs', { type: 'number', value: p.liveJobs ?? 1, required: true })}${field('Team seats', 'seats', { type: 'number', value: p.seats ?? 1, required: true })}${field('CV unlocks', 'cvUnlocks', { type: 'number', value: p.cvUnlocks ?? 0, required: true })}</div><button class="btn btn-primary" type="submit">Save plan</button></form>`;

route('/admin/plans', async () => {
  const { plans } = await api('/admin/plans');
  window.__plans = Object.fromEntries(plans.map((p) => [p.id, p]));

  return AL('Plans & pricing', 'plans', `<p class="muted">Plans are data. Changing the limits of a live plan raises its version number; other plans are not affected.</p>${table(['Plan', 'Price', 'Live jobs', 'Seats', 'CV unlocks', 'Version', 'Status', 'In use', ''], plans.map((p) => [`<strong>${esc(p.name)}</strong>`, money(p.priceCents), p.liveJobs, p.seats, p.cvUnlocks, 'v' + p.version, statePill(p.status), p._count.subscriptions,
    `<div class="row wrap">${btn('Edit', 'editPlan', { id: p.id })}${p.status !== 'ACTIVE' ? btn('Activate', 'planAct', { id: p.id, a: 'activate' }, 'btn-primary') : ''}${p.status === 'ACTIVE' ? btn('Retire', 'planAct', { id: p.id, a: 'retire' }, 'btn-danger') : ''}</div>`]), 'No plans yet.')}`,
  btn('New plan', 'newPlan', {}, 'btn-primary'));
}, R_ADM);

actions.newPlan = () => openModal('New plan', planForm());
actions.editPlan = (el) => openModal('Edit plan', planForm(window.__plans[el.dataset.id]));

submits.savePlan = async (d, form) => {
  const body = {
    ...d,
    priceCents: Number(d.priceCents),
    liveJobs: Number(d.liveJobs),
    seats: Number(d.seats),
    cvUnlocks: Number(d.cvUnlocks)
  };

  if (form.dataset.id) {
    await put('/admin/plans/' + form.dataset.id, body);
  } else {
    await post('/admin/plans', body);
  }

  toast('Plan saved');
  closeModal();
  refresh();
};

actions.planAct = async (el) => {
  await post(`/admin/plans/${el.dataset.id}/${el.dataset.a}`);
  refresh();
};

// ---------- Roles ----------
route('/admin/roles', async () => {
  const { roles, all } = await api('/admin/roles');
  window.__roles = Object.fromEntries(roles.map((r) => [r.id, r]));
  window.__perms = all;

  return AL('Company roles', 'roles', `<p class="muted">Roles control what company team members can do. The system Owner role has every permission and cannot be weakened.</p>
  ${table(['Role', 'Description', 'Permissions', 'Members', ''], roles.map((r) => [`<strong>${esc(r.name)}</strong> ${r.isSystem ? pill('System') : ''}`, esc(r.description || ''), r.isSystem ? 'All permissions' : tags(r.permissions.map((p) => all[p])), r.members,
    r.isSystem ? '' : `<div class="row">${btn('Edit', 'editRole', { id: r.id })}${btn('Delete', 'delRole', { id: r.id }, 'btn-danger')}</div>`]))}`, btn('New role', 'newRole', {}, 'btn-primary'));
}, R_ADM);

const roleForm = (r = { permissions: [] }) => `<form class="form" data-submit="saveRole" data-id="${r.id || ''}">${field('Role name', 'name', { value: r.name, required: true })}${field('Description', 'description', { value: r.description })}
  <div class="field"><label>Permissions</label>${Object.entries(window.__perms).map(([k, v]) => `<label class="check"><input type="checkbox" name="perm:${k}" ${r.permissions.includes(k) ? 'checked' : ''}> ${esc(v)}</label>`).join('')}</div><button class="btn btn-primary" type="submit">Save role</button></form>`;

actions.newRole = () => openModal('New role', roleForm());
actions.editRole = (el) => openModal('Edit role', roleForm(window.__roles[el.dataset.id]));

submits.saveRole = async (d, form) => {
  const body = {
    name: d.name,
    description: d.description,
    permissions: Object.keys(d)
      .filter((k) => k.startsWith('perm:') && d[k])
      .map((k) => k.slice(5))
  };

  if (form.dataset.id) {
    await put('/admin/roles/' + form.dataset.id, body);
  } else {
    await post('/admin/roles', body);
  }

  toast('Role saved');
  closeModal();
  refresh();
};

actions.delRole = async (el) => {
  if (!confirm('Delete this role?')) return;
  await del('/admin/roles/' + el.dataset.id);
  refresh();
};

// ---------- Taxonomies ----------
route('/admin/taxonomies', async (p, q) => {
  const kind = q.kind === 'specializations' ? 'specializations' : 'skills';
  const { terms } = await api('/admin/taxonomies/' + kind);

  return AL('Taxonomies', 'tax', `<div class="row" style="margin-bottom:14px"><a class="btn ${kind === 'skills' ? 'btn-primary' : 'btn-outline'}" href="#/admin/taxonomies?kind=skills">Skills</a><a class="btn ${kind === 'specializations' ? 'btn-primary' : 'btn-outline'}" href="#/admin/taxonomies?kind=specializations">Specializations</a></div>
  <form class="toolbar" data-submit="addTerm" data-kind="${kind}"><input name="name" placeholder="New term" required><button class="btn btn-primary" type="submit">Add</button></form>
  ${table(['Term', 'Active', ''], terms.map((t) => [esc(t.name), `<input type="checkbox" data-tg="termActive" data-kind="${kind}" data-id="${t.id}" ${t.active ? 'checked' : ''}>`, btn('Rename', 'renameTerm', { kind, id: t.id, name: t.name })]), 'No terms yet.')}`);
}, R_ADM);

submits.addTerm = async (d, form) => {
  await post('/admin/taxonomies/' + form.dataset.kind, { name: d.name });
  toast('Term added');
  refresh();
};

toggles.termActive = async (t) => {
  await put(`/admin/taxonomies/${t.dataset.kind}/${t.dataset.id}`, { active: t.checked });
  toast(t.checked ? 'Activated' : 'Deactivated');
};

actions.renameTerm = async (el) => {
  const name = prompt('New name:', el.dataset.name);
  if (!name) return;
  await put(`/admin/taxonomies/${el.dataset.kind}/${el.dataset.id}`, { name });
  refresh();
};

// ---------- Assessments ----------
route('/admin/assessments', async () => {
  const { assessments } = await api('/admin/assessments');

  return AL('Assessment bank', 'asm', table(['Title', 'Version', 'Status', 'Questions', 'Duration', 'Attempts taken', ''], assessments.map((a) => [`<strong>${esc(a.title)}</strong>`, 'v' + a.version, statePill(a.status), a._count.questions, a.durationMin + ' min', a._count.attemptList, `<a href="#/admin/assessment/${a.id}">Open</a>`]), 'No assessments yet.'), btn('New assessment', 'newAsm', {}, 'btn-primary'));
}, R_ADM);

const asmForm = (a = {}) => `<form class="form" data-submit="saveAsm" data-id="${a.id || ''}">${field('Title', 'title', { value: a.title, required: true })}${field('Description', 'description', { type: 'textarea', value: a.description, rows: 2 })}${field('Specialization (optional)', 'specialization', { value: a.specialization })}
  <div class="profile-grid">${field('Duration (minutes)', 'durationMin', { type: 'number', value: a.durationMin ?? 15, required: true })}${field('Attempts allowed', 'attempts', { type: 'number', value: a.attempts ?? 1, required: true })}${field('Pass mark (%)', 'passMark', { type: 'number', value: a.passMark ?? 50, required: true })}</div><button class="btn btn-primary" type="submit">Save</button></form>`;

actions.newAsm = () => openModal('New assessment', asmForm());

submits.saveAsm = async (d, form) => {
  const body = {
    title: d.title,
    description: d.description,
    specialization: d.specialization,
    durationMin: Number(d.durationMin),
    attempts: Number(d.attempts),
    passMark: Number(d.passMark)
  };

  if (form.dataset.id) {
    await put('/admin/assessments/' + form.dataset.id, body);
    toast('Saved');
    closeModal();
    refresh();
  } else {
    const r = await post('/admin/assessments', body);
    closeModal();
    location.hash = '#/admin/assessment/' + r.assessment.id;
  }
};

route('/admin/assessment/:id', async ({ id }) => {
  const { assessment: a } = await api('/admin/assessments/' + id);
  window.__asm = a;
  const draft = a.status === 'DRAFT';

  return AL(`${esc(a.title)} (v${a.version})`, 'asm', `<div class="card"><p>${statePill(a.status)} ${tags([`${a.durationMin} min`, `${a.attempts} attempt(s)`, `Pass ${a.passMark}%`, a.specialization].filter(Boolean))}</p><p class="muted">${esc(a.description || '')}</p>
  <div class="row wrap">${draft ? btn('Edit details', 'editAsm', {}) + btn('Publish this version', 'pubAsm', { id: a.id }, 'btn-primary') : `<span class="muted">Published versions are immutable.</span>${btn('Create new version', 'newVer', { id: a.id }, 'btn-primary')}`}${a.status !== 'ARCHIVED' ? btn('Archive', 'archAsm', { id: a.id }, 'btn-danger') : ''}</div></div>
  <h3 style="margin-top:24px">Questions</h3>${a.questions.length ? a.questions.map((q, i) => `<div class="card" style="margin-bottom:10px"><div class="row between"><strong>${i + 1}. ${esc(q.text)}</strong>${draft ? btn('Delete', 'delQ', { id: a.id, q: q.id }, 'btn-danger') : ''}</div><ol type="A">${q.options.map((o, k) => `<li ${k === q.correctIndex ? 'class="correct"' : ''}>${esc(o)}${k === q.correctIndex ? ' (correct)' : ''}</li>`).join('')}</ol></div>`).join('') : empty('No questions yet.')}
  ${draft ? `<div class="card"><h3 style="margin-top:0">Add a question</h3><form class="form" data-submit="addQ" data-id="${a.id}">${field('Question', 'text', { type: 'textarea', rows: 2, required: true })}${field('Options (one per line, 2 to 6)', 'options', { type: 'textarea', rows: 4, required: true })}<div class="profile-grid">${field('Correct option number (1 = first)', 'correct', { type: 'number', value: 1 })}${field('Points', 'points', { type: 'number', value: 1 })}</div><button class="btn btn-outline" type="submit">Add question</button></form></div>` : ''}`, '<a class="btn btn-outline" href="#/admin/assessments">Back</a>');
}, R_ADM);

actions.editAsm = () => openModal('Edit assessment', asmForm(window.__asm));

submits.addQ = async (d, form) => {
  await post(`/admin/assessments/${form.dataset.id}/questions`, {
    text: d.text,
    options: d.options.split('\n').map((x) => x.trim()).filter(Boolean),
    correctIndex: Number(d.correct) - 1,
    points: Number(d.points) || 1
  });
  toast('Question added');
  refresh();
};

actions.delQ = async (el) => {
  await del(`/admin/assessments/${el.dataset.id}/questions/${el.dataset.q}`);
  refresh();
};

actions.pubAsm = async (el) => {
  if (!confirm('Publish this version? It cannot be edited afterwards, and any older version is archived.')) return;
  await post(`/admin/assessments/${el.dataset.id}/publish`);
  toast('Published');
  refresh();
};

actions.newVer = async (el) => {
  const r = await post(`/admin/assessments/${el.dataset.id}/new-version`);
  location.hash = '#/admin/assessment/' + r.assessment.id;
};

actions.archAsm = async (el) => {
  if (!confirm('Archive this assessment? Candidates will no longer see it.')) return;
  await post(`/admin/assessments/${el.dataset.id}/archive`);
  refresh();
};

// ---------- Subscriptions, refunds, trials, add-ons ----------
route('/admin/subscriptions', async () => {
  const d = await api('/admin/subscriptions');

  return AL('Subscriptions & invoices', 'subs', `<p class="muted">All amounts are test data.</p><h3>Refund requests</h3>${table(['Company', 'Invoice', 'Reason', 'Status', ''], d.refunds.map((r) => [esc(r.invoice.company.name), esc(r.invoice.description), esc(r.reason), statePill(r.status), r.status === 'PENDING' ? `<div class="row">${btn('Approve', 'refundDecide', { id: r.id, a: 'approve' }, 'btn-primary')}${btn('Reject', 'refundDecide', { id: r.id, a: 'reject' }, 'btn-danger')}</div>` : '']), 'No refund requests.')}
  <h3 style="margin-top:24px">Subscriptions</h3>${table(['Company', 'Plan', 'Status', 'Ends', 'Add-on credits'], d.subscriptions.map((s) => [esc(s.company.name), s.plan ? esc(s.plan.name) + (s.isTrial ? ' (trial)' : '') : '-', statePill(s.status), s.endsAt ? fmt(s.endsAt) : '-', s.addonCredits]), 'None.')}
  <h3 style="margin-top:24px">Invoices</h3>${table(['#', 'Company', 'Description', 'Amount', 'Date', 'Status'], d.invoices.map((i) => [i.id, esc(i.company.name), esc(i.description), money(i.amountCents), fmt(i.createdAt), statePill(i.status)]), 'None.')}`);
}, R_ADM);

actions.refundDecide = async (el) => {
  if (!confirm(`${label(el.dataset.a)} this refund?`)) return;
  await post(`/admin/refunds/${el.dataset.id}/${el.dataset.a}`);
  refresh();
};

route('/admin/trials', async () => {
  const d = await api('/admin/trials');

  return AL('Trials', 'trials', `<h3 style="margin-top:0">Public trial offers</h3><p class="muted">"Visible" shows the offer on the Employers page. "Registrations open" lets companies start it. Hiding an offer never ends a trial that is already running.</p>
  ${table(['Offer', 'Plan', 'Days', 'Visible', 'Registrations open'], d.offers.map((o) => [esc(o.title), esc(o.plan.name), o.days, `<input type="checkbox" data-tg="offer" data-f="visible" data-id="${o.id}" ${o.visible ? 'checked' : ''}>`, `<input type="checkbox" data-tg="offer" data-f="registrationsOpen" data-id="${o.id}" ${o.registrationsOpen ? 'checked' : ''}>`]), 'No offers yet.')}
  <div class="card" style="margin-top:14px"><h3 style="margin-top:0">New public offer</h3><form class="form" data-submit="newOffer"><div class="profile-grid">${field('Title', 'title', { required: true })}${field('Plan', 'planId', { options: d.plans.map((p) => [p.id, p.name]) })}${field('Days', 'days', { type: 'number', value: 14 })}</div><button class="btn btn-primary" type="submit">Create offer</button></form></div>
  <div class="card" style="margin-top:18px"><h3 style="margin-top:0">Private trial grant</h3><p class="muted">Give one company a trial. Needs "admin grants" to be on in Settings.</p><form class="form" data-submit="grantTrial"><div class="profile-grid">${field('Company', 'companyId', { options: d.companies.map((c) => [c.id, c.name]) })}${field('Plan', 'planId', { options: d.plans.map((p) => [p.id, p.name]) })}${field('Days', 'days', { type: 'number', value: 14 })}</div><button class="btn btn-primary" type="submit">Grant trial</button></form></div>
  <h3 style="margin-top:24px">Running trials</h3>${table(['Company', 'Plan', 'Ends', ''], d.running.map((s) => [esc(s.company.name), esc(s.plan?.name || ''), fmt(s.endsAt), btn('End trial', 'endTrial', { id: s.companyId }, 'btn-danger')]), 'No trials are running.')}`);
}, R_ADM);

toggles.offer = async (t) => {
  await put('/admin/trials/offers/' + t.dataset.id, { [t.dataset.f]: t.checked });
  toast('Saved');
};

submits.newOffer = async (d) => {
  await post('/admin/trials/offers', {
    title: d.title,
    planId: Number(d.planId),
    days: Number(d.days)
  });
  toast('Offer created');
  refresh();
};

submits.grantTrial = async (d) => {
  await post('/admin/trials/grant', {
    companyId: Number(d.companyId),
    planId: Number(d.planId),
    days: Number(d.days)
  });
  toast('Trial granted');
  refresh();
};

actions.endTrial = async (el) => {
  if (!confirm('End this trial now? The company returns to free limits.')) return;
  await post(`/admin/trials/${el.dataset.id}/end`);
  refresh();
};

route('/admin/addons', async () => {
  const { addons } = await api('/admin/addons');

  return AL('Add-ons', 'addons', `${table(['Name', 'Kind', 'Credits', 'Price', ''], addons.map((a) => [esc(a.name), label(a.kind), a.kind === 'CREDITS' ? a.credits : '-', money(a.priceCents), btn('Delete', 'delAddon', { id: a.id }, 'btn-danger')]), 'No add-ons yet.')}
  <div class="card" style="margin-top:18px"><h3 style="margin-top:0">New add-on</h3><p class="muted">Credit add-ons never expire. Package credits expire when the package ends.</p><form class="form" data-submit="newAddon"><div class="profile-grid">${field('Name', 'name', { required: true })}${field('Kind', 'kind', { options: [['CREDITS', 'Credits'], ['FEATURE', 'Timed feature']] })}${field('Credits (for credit add-ons)', 'credits', { type: 'number', value: 10 })}${field('Price (cents)', 'priceCents', { type: 'number', value: 1900 })}</div><button class="btn btn-primary" type="submit">Create add-on</button></form></div>`);
}, R_ADM);

submits.newAddon = async (d) => {
  await post('/admin/addons', {
    name: d.name,
    kind: d.kind,
    credits: Number(d.credits),
    priceCents: Number(d.priceCents)
  });
  toast('Add-on created');
  refresh();
};

actions.delAddon = async (el) => {
  if (!confirm('Delete this add-on?')) return;
  await del('/admin/addons/' + el.dataset.id);
  refresh();
};

// ---------- Notifications, AI, settings, integrations, store, audit ----------
route('/admin/notifications', async () => {
  const { rules, emails } = await api('/admin/notifications');
  window.__emails = Object.fromEntries(emails.map((e) => [e.id, e]));

  return AL('Notifications', 'notif', `<h3 style="margin-top:0">Rules</h3>${table(['Event', 'In-app', 'Email'], rules.map((r) => [esc(r.label), `<input type="checkbox" data-tg="rule" data-e="${esc(r.event)}" data-f="inApp" ${r.inApp ? 'checked' : ''}>`, `<input type="checkbox" data-tg="rule" data-e="${esc(r.event)}" data-f="email" ${r.email ? 'checked' : ''}>`]))}
  <h3 style="margin-top:24px">Captured emails</h3><p class="muted">No SMTP server is connected. Emails that would be sent are stored here so you can test.</p>${table(['To', 'Subject', 'Date', ''], emails.map((e) => [esc(e.toEmail), esc(e.subject), fmtT(e.createdAt), btn('Read', 'readEmail', { id: e.id })]), 'No emails captured yet.')}`);
}, R_ADM);

toggles.rule = async (t) => {
  const row = [...document.querySelectorAll(`[data-tg=rule][data-e="${t.dataset.e}"]`)];
  const body = {};
  row.forEach((x) => { body[x.dataset.f] = x.checked; });
  await put('/admin/notifications/rules/' + encodeURIComponent(t.dataset.e), body);
  toast('Rule saved');
};

actions.readEmail = (el) => {
  const e = window.__emails[el.dataset.id];
  openModal(e.subject, `<p class="muted">To: ${esc(e.toEmail)}</p><p class="pre">${esc(e.body)}</p>`);
};

route('/admin/ai', async () => {
  const d = await api('/admin/ai');

  return AL('AI assistance', 'ai', `<p class="muted">Local mock provider only: output is placeholder text. Every task is off until you switch it on.</p>
  ${table(['Task', 'Enabled', 'Requests this month'], d.tasks.map((t) => [esc(t.label), `<input type="checkbox" data-tg="aiTask" data-k="${esc(t.key)}" ${t.enabled ? 'checked' : ''}>`, d.byTask[t.key] || 0]))}
  <div class="card" style="margin-top:18px"><h3 style="margin-top:0">Monthly budget</h3><p>Used <strong>${d.used}</strong> of <strong>${d.budget}</strong> requests this month.</p><form class="form" data-submit="aiBudget"><div class="row">${field('Budget (requests per month)', 'budget', { type: 'number', value: d.budget })}<button class="btn btn-primary" type="submit">Save</button></div></form></div>
  <h3 style="margin-top:24px">Recent usage</h3>${table(['Task', 'User id', 'When'], d.recent.map((u) => [esc(u.task), u.userId, fmtT(u.createdAt)]), 'No AI requests yet.')}`);
}, R_ADM);

toggles.aiTask = async (t) => {
  await put('/admin/ai/tasks/' + encodeURIComponent(t.dataset.k), { enabled: t.checked });
  toast(t.checked ? 'Task switched on' : 'Task switched off');
};

submits.aiBudget = async (d) => {
  await put('/admin/ai/budget', { budget: Number(d.budget) });
  toast('Budget saved');
  refresh();
};

route('/admin/settings', async () => {
  const { settings: s, help } = await api('/admin/settings');
  const bools = ['talentSearch', 'cvUnlock', 'jobReview', 'trials', 'adminGrants', 'autoCloseJobs'];
  const nums = ['freeLiveJobs', 'freeSeats', 'interviewReminderHours'];
  const names = {
    talentSearch: 'Talent search',
    cvUnlock: 'CV unlock',
    jobReview: 'Job review',
    trials: 'Company trials',
    adminGrants: 'Admin trial grants',
    autoCloseJobs: 'Auto-hide jobs after closing date',
    freeLiveJobs: 'Live jobs without a package',
    freeSeats: 'Seats without a package',
    interviewReminderHours: 'Interview reminder (hours before)'
  };

  return AL('Settings', 'settings', `<form class="form card" data-submit="saveSettings">
  ${bools.map((k) => field(`<strong>${names[k]}</strong>`, k, { type: 'checkbox', value: s[k], hint: esc(help[k]) })).join('')}
  <div class="profile-grid">${nums.map((k) => field(names[k], k, { type: 'number', value: s[k], hint: esc(help[k]) })).join('')}</div>
  <button class="btn btn-primary" type="submit">Save settings</button></form>`);
}, R_ADM);

submits.saveSettings = async (d) => {
  const body = {};
  for (const [k, v] of Object.entries(d)) {
    body[k] = typeof v === 'boolean' ? v : Number(v);
  }
  await put('/admin/settings', body);
  toast('Settings saved and recorded in the audit log');
};

route('/admin/integrations', async () => {
  const { adapters } = await api('/admin/integrations');

  return AL('Integrations', 'integ', table(['Adapter', 'Mode', 'State', 'Notes'], adapters.map((a) => [`<strong>${esc(a.name)}</strong>`, pill(a.mode, a.mode === 'live' ? 'st-HIRED' : ''), statePill(a.state), esc(a.note || '')])) + '<p class="muted">Adapters marked "local" are development stand-ins. Nothing is connected to a live store.</p>');
}, R_ADM);

route('/admin/store', async () => {
  const s = await api('/admin/store');

  return AL('Store integration', 'store', `<div class="card"><p>State: <strong>${esc(s.state)}</strong>. Secret: ${s.hasSecret ? 'saved (never shown again)' : 'not set'}.</p>
  <form class="form" data-submit="saveStore">${field('Store address', 'url', { value: s.url, placeholder: 'https://staging.example.com', hint: 'Only staging or local addresses are accepted outside production. The live store is refused.' })}${field('Secret', 'secret', { type: 'password', hint: 'Leave empty to keep the current secret.' })}<div class="row"><button class="btn btn-primary" type="submit">Save</button>${btn('Test connection', 'testStore')}</div></form></div>`);
}, R_ADM);

submits.saveStore = async (d) => {
  await put('/admin/store', { url: d.url, secret: d.secret || undefined });
  toast('Saved');
  refresh();
};

actions.testStore = async () => {
  const r = await post('/admin/store/test');
  toast(r.message, r.ok ? 'ok' : 'error');
};

route('/admin/audit', async (p, q) => {
  const { logs } = await api('/admin/audit' + qstr(q));

  return AL('Audit log', 'audit', `<form class="toolbar" data-submit="admFilter" data-to="/admin/audit"><input name="action" placeholder="Action (e.g. company)" value="${esc(q.action || '')}"><input type="date" name="from" value="${esc(q.from || '')}"><input type="date" name="to" value="${esc(q.to || '')}"><button class="btn btn-primary" type="submit">Filter</button></form>
  ${table(['When', 'Who', 'Action', 'Details'], logs.map((l) => [fmtT(l.createdAt), esc(l.actorName || 'system'), `<code>${esc(l.action)}</code>`, esc(l.detail || '')]), 'No audit entries match.')}`);
}, R_ADM);