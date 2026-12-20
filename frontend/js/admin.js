
/* =========================================================
   ADMIN PANEL
   Main frontend routes, pages, actions and form handlers.
   ========================================================= */

/* Only users with the ADMIN role can access these routes. */
const R_ADM = ['ADMIN'];

/* Main Admin sidebar: only the required sections are displayed. */
const ADM = [
  ['dash', 'Dashboard', '/admin'],
  ['people', 'User Management', '/admin/people'],
  ['companies', 'Company Verification', '/admin/companies'],
  ['jobs', 'Job Management', '/admin/jobs'],
  ['roles', 'Roles & Permissions', '/admin/roles'],
  ['tax', 'Skills & Specializations', '/admin/taxonomies'],
  ['notif', 'Notifications', '/admin/notifications'],
  ['audit', 'Audit Log', '/admin/audit'],
  ['settings', 'Settings', '/admin/settings']
];
/* Creates the shared Admin page layout. */
const AL = (title, active, body, act = '') =>
  dashLayout(title, ADM, active, body, act);

/* Stores checkbox handlers used by Admin pages. */
const toggles = {};

/* Handles changes on all Admin toggle inputs. */
document.addEventListener('change', async (e) => {
  const toggle = e.target.closest('[data-tg]');

  if (!toggle || !toggles[toggle.dataset.tg]) return;

  try {
    await toggles[toggle.dataset.tg](toggle);
  } catch (err) {
    toast(err.message, 'error');
    refresh();
  }
});

/* Converts query parameters into a URL query string. */
const qstr = (query) => {
  const params = new URLSearchParams(
    Object.entries(query).filter(([, value]) => value)
  ).toString();

  return params ? `?${params}` : '';
};


/* =========================================================
   1. ADMIN DASHBOARD
   ========================================================= */

/* Displays platform statistics and pending items. */
route('/admin', async () => {
  const { stats: s } = await api('/admin/dashboard');

  return AL(
    'Admin Dashboard',
    'dash',
    `
      <div class="grid-4">
        ${stat('People', s.people)}
        ${stat('Candidates', s.candidates)}
        ${stat('Companies', s.companies)}
        ${stat('Applications', s.applications)}
        ${stat('Live Jobs', s.liveJobs)}
        ${stat('All Jobs', s.jobs)}
        ${stat('Interviews', s.interviews)}
      </div>

      <div class="card" style="margin-top:18px">
        <h3 style="margin-top:0">Needs Your Attention</h3>

        <p>
          <a href="#/admin/companies?status=PENDING">
            ${s.pendingCompanies} companies waiting for verification
          </a>
        </p>

        <p>
          <a href="#/admin/jobs?status=PENDING_REVIEW">
            ${s.pendingJobs} jobs waiting for review
          </a>
        </p>
      </div>
    `
  );
}, R_ADM);


/* =========================================================
   2. COMPANY VERIFICATION
   ========================================================= */

/* Displays companies and allows filtering by verification status. */
route('/admin/companies', async (p, q) => {
  const { companies } = await api('/admin/companies' + qstr(q));

  return AL(
    'Company Verification',
    'companies',
    `
      <form class="toolbar"
            data-submit="admFilter"
            data-to="/admin/companies">

        <input
          name="q"
          placeholder="Search company name"
          value="${esc(q.q || '')}"
        >

        <select name="status">
          <option value="">All statuses</option>

          ${['PENDING', 'VERIFIED', 'REJECTED', 'REVOKED']
            .map((s) => `
              <option
                ${q.status === s ? 'selected' : ''}
                value="${s}"
              >
                ${label(s)}
              </option>
            `).join('')}
        </select>

        <button class="btn btn-primary" type="submit">
          Filter
        </button>
      </form>

      ${table(
        ['Company', 'Verification', 'Jobs', 'Members', 'Package', ''],
        companies.map((c) => [
          `<strong>${esc(c.name)}</strong>${c.featured ? ' ' + pill('Featured') : ''}`,
          statePill(c.verification),
          c._count.jobs,
          c._count.members,
          c.subscription?.plan
            ? esc(c.subscription.plan.name) +
              (c.subscription.isTrial ? ' (trial)' : '')
            : '-',
          `<a href="#/admin/company/${c.id}">Open</a>`
        ]),
        'No companies found.'
      )}
    `
  );
}, R_ADM);


/* Handles filter form submissions and updates the page URL. */
submits.admFilter = async (data, form) => {
  location.hash = '#' + form.dataset.to + qstr(data);
};


/* Displays detailed information about one company. */
route('/admin/company/:id', async ({ id }) => {
  const { company: c } = await api('/admin/companies/' + id);

  /* Creates an action button for company verification decisions. */
  const companyAction = (action, text, cssClass) =>
    btn(text, 'companyDecision', {
      id: c.id,
      action
    }, cssClass);

  return AL(
    esc(c.name),
    'companies',
    `
      <div class="card">
        <p>
          Verification:
          ${statePill(c.verification)}
          ${c.verificationNote
            ? `<span class="muted">${esc(c.verificationNote)}</span>`
            : ''}
        </p>

        <p>
          ${esc(c.location || '')}
          ${c.website ? '&middot; ' + esc(c.website) : ''}
        </p>

        <p class="pre">${esc(c.description || '')}</p>

        <div class="row wrap">
          ${
            ['PENDING', 'REJECTED'].includes(c.verification)
              ? companyAction('approve', 'Approve', 'btn-primary')
              : ''
          }

          ${
            c.verification === 'PENDING'
              ? companyAction('reject', 'Reject', 'btn-danger')
              : ''
          }

          ${
            c.verification === 'VERIFIED'
              ? companyAction('revoke', 'Revoke Verification', 'btn-danger')
              : ''
          }

          ${
            c.verification === 'REVOKED'
              ? companyAction('restore', 'Restore', 'btn-primary')
              : ''
          }

          ${btn(
            c.featured ? 'Remove Featured Logo' : 'Feature Logo',
            'feature',
            { id: c.id, on: c.featured ? 0 : 1 }
          )}
        </div>
      </div>

      <h3 style="margin-top:24px">Members</h3>

      ${table(
        ['Name', 'Email', 'Role'],
        c.members.map((m) => [
          esc(m.user.name),
          esc(m.user.email),
          m.isOwner ? 'Owner' : esc(m.role.name)
        ])
      )}

      <h3 style="margin-top:24px">Jobs</h3>

      ${table(
        ['Title', 'Status'],
        c.jobs.map((j) => [
          esc(j.title),
          statePill(j.status)
        ]),
        'No jobs.'
      )}
    `,
    '<a class="btn btn-outline" href="#/admin/companies">Back</a>'
  );
}, R_ADM);


/* Approves, rejects, revokes or restores company verification. */
actions.companyDecision = async (el) => {
  const action = el.dataset.action;

  const note = ['reject', 'revoke'].includes(action)
    ? prompt('Reason / note for the company (optional):')
    : '';

  if (note === null) return;

  if (!confirm(`${label(action)} this company?`)) return;

  await post(
    `/admin/companies/${el.dataset.id}/${action}`,
    { note: note || undefined }
  );

  toast('Done');
  refresh();
};


/* Adds or removes a company's featured status. */
actions.feature = async (el) => {
  await post(
    `/admin/companies/${el.dataset.id}/featured`,
    { featured: el.dataset.on === '1' }
  );

  refresh();
};


/* =========================================================
   3. JOB MANAGEMENT
   ========================================================= */

/* Displays jobs and supports filtering and reviewing pending jobs. */
route('/admin/jobs', async (p, q) => {
  const { jobs } = await api('/admin/jobs' + qstr(q));

  const review = q.status === 'PENDING_REVIEW';

  return AL(
    'Job Management',
    'jobs',
    `
      <p class="muted">
        ${
          review
            ? 'Approve or reject jobs submitted by companies.'
            : 'Read-only platform view. Admins cannot see applicants or notes.'
        }
      </p>

      <form class="toolbar"
            data-submit="admFilter"
            data-to="/admin/jobs">

        <input
          name="q"
          placeholder="Search job title"
          value="${esc(q.q || '')}"
        >

        <select name="status">
          <option value="">All statuses</option>

          ${['DRAFT', 'PENDING_REVIEW', 'PUBLISHED', 'REJECTED', 'CLOSED']
            .map((s) => `
              <option
                ${q.status === s ? 'selected' : ''}
                value="${s}"
              >
                ${label(s)}
              </option>
            `).join('')}
        </select>

        <button class="btn btn-primary" type="submit">
          Filter
        </button>
      </form>

      ${table(
        ['Job', 'Company', 'Status', 'Applicants', ''],
        jobs.map((j) => [
          `<strong>${esc(j.title)}</strong>`,
          `<a href="#/admin/company/${j.company.id}">
            ${esc(j.company.name)}
          </a> ${statePill(j.company.verification)}`,
          statePill(j.status),
          j.applicantCount,
          `
            <div class="row wrap">
              ${btn('View', 'viewJob', { id: j.id })}

              ${
                j.status === 'PENDING_REVIEW'
                  ? btn('Approve', 'jobApprove', { id: j.id }, 'btn-primary') +
                    btn('Reject', 'jobReject', { id: j.id }, 'btn-danger')
                  : ''
              }
            </div>
          `
        ]),
        'No jobs found.'
      )}
    `
  );
}, R_ADM);


/* Opens a modal containing the selected job's details. */
actions.viewJob = async (el) => {
  const { job: j } = await api('/admin/jobs/' + el.dataset.id);

  openModal(
    j.title,
    `
      <p>
        ${esc(j.company.name)}
        ${statePill(j.status)}
      </p>

      <p class="pre">${esc(j.description)}</p>

      ${
        j.requirements
          ? `<p class="pre">${esc(j.requirements)}</p>`
          : ''
      }

      ${tags(j.skills.map((s) => s.skill.name))}

      ${
        j.rejectionReason
          ? `<p class="muted">
              Rejection reason: ${esc(j.rejectionReason)}
            </p>`
          : ''
      }
    `
  );
};


/* Approves a job waiting for Admin review. */
actions.jobApprove = async (el) => {
  await post(`/admin/jobs/${el.dataset.id}/approve`);

  toast('Job approved');
  refresh();
};


/* Rejects a job after collecting a reason. */
actions.jobReject = async (el) => {
  const reason = prompt(
    'Reason for rejection (the company will see this):'
  );

  if (!reason) return;

  await post(
    `/admin/jobs/${el.dataset.id}/reject`,
    { reason }
  );

  toast('Job rejected');
  refresh();
};


/* Builds consistent previous/next navigation for paginated Admin lists. */
const renderAdminPager = (path, query, pagination) => {
  if (!pagination || pagination.totalPages <= 1) return '';
  const pageLink = (page, text, disabled = false) => disabled
    ? `<span class="btn btn-outline" aria-disabled="true">${text}</span>`
    : `<a class="btn btn-outline" href="#${path}${qstr({ ...query, page })}">${text}</a>`;
  return `
    <div class="row between wrap" style="margin-top:16px">
      <small class="muted">Showing page ${pagination.page} of ${pagination.totalPages} · ${pagination.total} total records</small>
      <div class="row">
        ${pageLink(pagination.page - 1, 'Previous', pagination.page <= 1)}
        ${pageLink(pagination.page + 1, 'Next', pagination.page >= pagination.totalPages)}
      </div>
    </div>`;
};

/* =========================================================
   4. USER MANAGEMENT
   ========================================================= */

/* Displays users and supports searching and filtering. */
route('/admin/people', async (p, q) => {
  const { people, pagination } = await api('/admin/people' + qstr(q));
  const me = getUser();

  return AL(
    'User Management',
    'people',
    `
      <p class="muted">
        Passwords are never visible.
        Admins cannot read candidate CVs.
      </p>

      <form class="toolbar"
            data-submit="admFilter"
            data-to="/admin/people">

        <input
          name="q"
          placeholder="Search name or email"
          value="${esc(q.q || '')}"
        >

        <select name="role">
          <option value="">All roles</option>

          ${['CANDIDATE', 'COMPANY', 'ADMIN']
            .map((s) => `
              <option
                ${q.role === s ? 'selected' : ''}
                value="${s}"
              >
                ${label(s)}
              </option>
            `).join('')}
        </select>

        <select name="status">
          <option value="">All statuses</option>

          ${['ACTIVE', 'SUSPENDED', 'BLOCKED']
            .map((s) => `
              <option
                ${q.status === s ? 'selected' : ''}
                value="${s}"
              >
                ${label(s)}
              </option>
            `).join('')}
        </select>

        <button class="btn btn-primary" type="submit">
          Filter
        </button>
      </form>

      ${table(
        ['Name', 'Email', 'Role', 'Company', 'Status', ''],

        people.map((u) => {
          const isSelf = u.id === me.id;
          const buttons = [];

          /* Prevent the current Admin from changing their own account. */
          if (!isSelf) {

            /* Active non-admin users can be suspended or blocked. */
            if (u.status === 'ACTIVE' && u.role !== 'ADMIN') {
              buttons.push(
                btn('Suspend', 'person', {
                  id: u.id,
                  a: 'suspend'
                }),

                btn('Block', 'person', {
                  id: u.id,
                  a: 'block'
                }, 'btn-danger')
              );
            }

            /* Suspended users can be reinstated. */
            if (u.status === 'SUSPENDED') {
              buttons.push(
                btn('Reinstate', 'person', {
                  id: u.id,
                  a: 'reinstate'
                }, 'btn-primary')
              );
            }

            /* Blocked users can be unblocked. */
            if (u.status === 'BLOCKED') {
              buttons.push(
                btn('Unblock', 'person', {
                  id: u.id,
                  a: 'unblock'
                }, 'btn-primary')
              );
            }

            /* Admin privileges can be removed from another Admin. */
            if (u.role === 'ADMIN') {
              buttons.push(
                btn('Remove Admin', 'person', {
                  id: u.id,
                  a: 'remove-admin'
                }, 'btn-danger')
              );
            }

            /* Active candidates can be promoted to Admin. */
            else if (
              u.role === 'CANDIDATE' &&
              u.status === 'ACTIVE'
            ) {
              buttons.push(
                btn('Make Admin', 'person', {
                  id: u.id,
                  a: 'grant-admin'
                })
              );
            }
          }

          return [
            esc(u.name),
            esc(u.email),
            label(u.role),

            u.membership
              ? esc(u.membership.company.name) +
                (u.membership.isOwner ? ' (owner)' : '')
              : '',

            statePill(u.status),

            `<div class="row wrap">
              ${buttons.join('')}
            </div>`
          ];
        }),

        'No people found.'
      )}

      ${renderAdminPager('/admin/people', q, pagination)}
    `
  );
}, R_ADM);


/* Performs user status changes and Admin role actions. */
actions.person = async (el) => {
  const action = el.dataset.a.replace('-', ' ');

  if (!confirm(`${label(action)}?`)) return;

  await post(
    `/admin/people/${el.dataset.id}/${el.dataset.a}`
  );

  toast('Done');
  refresh();
};


/* =========================================================
   5. PLANS
   Existing route retained for compatibility.
   It is not displayed in the main Admin sidebar.
   ========================================================= */

/* Builds the form used to create or edit a plan. */
const planForm = (p = {}) => `
  <form class="form"
        data-submit="savePlan"
        data-id="${p.id || ''}">

    ${field('Name', 'name', {
      value: p.name,
      required: true
    })}

    ${field('Description', 'description', {
      type: 'textarea',
      value: p.description,
      rows: 2
    })}

    <div class="profile-grid">
      ${field('Price (cents per month)', 'priceCents', {
        type: 'number',
        value: p.priceCents ?? 0,
        required: true
      })}

      ${field('Live jobs', 'liveJobs', {
        type: 'number',
        value: p.liveJobs ?? 1,
        required: true
      })}

      ${field('Team seats', 'seats', {
        type: 'number',
        value: p.seats ?? 1,
        required: true
      })}

      ${field('CV unlocks', 'cvUnlocks', {
        type: 'number',
        value: p.cvUnlocks ?? 0,
        required: true
      })}
    </div>

    <button class="btn btn-primary" type="submit">
      Save plan
    </button>
  </form>
`;


/* Displays all plans and their current usage. */
route('/admin/plans', async () => {
  const { plans } = await api('/admin/plans');

  window.__plans = Object.fromEntries(
    plans.map((p) => [p.id, p])
  );

  return AL(
    'Plans & Pricing',
    'plans',
    `
      <p class="muted">
        Plans are data. Changing the limits of a live plan
        raises its version number; other plans are not affected.
      </p>

      ${table(
        [
          'Plan', 'Price', 'Live jobs', 'Seats',
          'CV unlocks', 'Version', 'Status', 'In use', ''
        ],

        plans.map((p) => [
          `<strong>${esc(p.name)}</strong>`,
          money(p.priceCents),
          p.liveJobs,
          p.seats,
          p.cvUnlocks,
          'v' + p.version,
          statePill(p.status),
          p._count.subscriptions,

          `
            <div class="row wrap">
              ${btn('Edit', 'editPlan', { id: p.id })}

              ${
                p.status !== 'ACTIVE'
                  ? btn('Activate', 'planAct', {
                      id: p.id,
                      a: 'activate'
                    }, 'btn-primary')
                  : ''
              }

              ${
                p.status === 'ACTIVE'
                  ? btn('Retire', 'planAct', {
                      id: p.id,
                      a: 'retire'
                    }, 'btn-danger')
                  : ''
              }
            </div>
          `
        ]),
        'No plans yet.'
      )}
    `,
    btn('New Plan', 'newPlan', {}, 'btn-primary')
  );
}, R_ADM);


/* Opens the form for creating a new plan. */
actions.newPlan = () => {
  openModal('New Plan', planForm());
};


/* Opens the form with the selected plan's existing data. */
actions.editPlan = (el) => {
  openModal(
    'Edit Plan',
    planForm(window.__plans[el.dataset.id])
  );
};


/* Creates a new plan or updates an existing plan. */
submits.savePlan = async (data, form) => {
  const body = {
    ...data,
    priceCents: Number(data.priceCents),
    liveJobs: Number(data.liveJobs),
    seats: Number(data.seats),
    cvUnlocks: Number(data.cvUnlocks)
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


/* Activates or retires a plan. */
actions.planAct = async (el) => {
  await post(
    `/admin/plans/${el.dataset.id}/${el.dataset.a}`
  );

  refresh();
};


/* =========================================================
   6. ROLES & PERMISSIONS
   ========================================================= */

/* Displays company roles and their permissions. */
route('/admin/roles', async () => {
  const { roles, all } = await api('/admin/roles');

  window.__roles = Object.fromEntries(
    roles.map((r) => [r.id, r])
  );

  window.__perms = all;

  return AL(
    'Roles & Permissions',
    'roles',
    `
      <p class="muted">
        Roles control what company team members can do.
        The system Owner role has every permission and cannot be weakened.
      </p>

      ${table(
        ['Role', 'Description', 'Permissions', 'Members', ''],

        roles.map((r) => [
          `<strong>${esc(r.name)}</strong> ${r.isSystem ? pill('System') : ''}`,
          esc(r.description || ''),
          r.isSystem
            ? 'All permissions'
            : tags(r.permissions.map((p) => all[p])),
          r.members,

          r.isSystem
            ? ''
            : `
              <div class="row">
                ${btn('Edit', 'editRole', { id: r.id })}
                ${btn('Delete', 'delRole', {
                  id: r.id
                }, 'btn-danger')}
              </div>
            `
        ]),
        'No roles found.'
      )}
    `,
    btn('New Role', 'newRole', {}, 'btn-primary')
  );
}, R_ADM);


/* Builds the form for creating or editing a company role. */
const roleForm = (r = { permissions: [] }) => `
  <form class="form"
        data-submit="saveRole"
        data-id="${r.id || ''}">

    ${field('Role name', 'name', {
      value: r.name,
      required: true
    })}

    ${field('Description', 'description', {
      value: r.description
    })}

    <div class="field">
      <label>Permissions</label>

      ${Object.entries(window.__perms)
        .map(([key, value]) => `
          <label class="check">
            <input
              type="checkbox"
              name="perm:${key}"
              ${r.permissions.includes(key) ? 'checked' : ''}
            >
            ${esc(value)}
          </label>
        `).join('')}
    </div>

    <button class="btn btn-primary" type="submit">
      Save role
    </button>
  </form>
`;


/* Opens a blank form for a new role. */
actions.newRole = () => {
  openModal('New Role', roleForm());
};


/* Opens the selected role for editing. */
actions.editRole = (el) => {
  openModal(
    'Edit Role',
    roleForm(window.__roles[el.dataset.id])
  );
};


/* Saves a new role or updates an existing role. */
submits.saveRole = async (data, form) => {
  const body = {
    name: data.name,
    description: data.description,

    permissions: Object.keys(data)
      .filter((key) => key.startsWith('perm:') && data[key])
      .map((key) => key.slice(5))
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


/* Deletes a role after confirmation. */
actions.delRole = async (el) => {
  if (!confirm('Delete this role?')) return;

  await del('/admin/roles/' + el.dataset.id);
  refresh();
};


/* =========================================================
   7. SKILLS & SPECIALIZATIONS
   ========================================================= */

/* Displays and manages skills or specializations. */
route('/admin/taxonomies', async (p, q) => {
  const kind = q.kind === 'specializations'
    ? 'specializations'
    : 'skills';

  const { terms } = await api('/admin/taxonomies/' + kind);

  return AL(
    'Skills & Specializations',
    'tax',
    `
      <div class="row" style="margin-bottom:14px">
        <a
          class="btn ${kind === 'skills' ? 'btn-primary' : 'btn-outline'}"
          href="#/admin/taxonomies?kind=skills"
        >
          Skills
        </a>

        <a
          class="btn ${kind === 'specializations' ? 'btn-primary' : 'btn-outline'}"
          href="#/admin/taxonomies?kind=specializations"
        >
          Specializations
        </a>
      </div>

      <form class="toolbar"
            data-submit="addTerm"
            data-kind="${kind}">

        <input name="name" placeholder="New term" required>

        <button class="btn btn-primary" type="submit">
          Add
        </button>
      </form>

      ${table(
        ['Term', 'Active', ''],

        terms.map((t) => [
          esc(t.name),

          `
            <input
              type="checkbox"
              data-tg="termActive"
              data-kind="${kind}"
              data-id="${t.id}"
              ${t.active ? 'checked' : ''}
            >
          `,

          btn('Rename', 'renameTerm', {
            kind,
            id: t.id,
            name: t.name
          })
        ]),
        'No terms yet.'
      )}
    `
  );
}, R_ADM);


/* Adds a new skill or specialization. */
submits.addTerm = async (data, form) => {
  await post(
    '/admin/taxonomies/' + form.dataset.kind,
    { name: data.name }
  );

  toast('Term added');
  refresh();
};


/* Activates or deactivates a skill or specialization. */
toggles.termActive = async (toggle) => {
  await put(
    `/admin/taxonomies/${toggle.dataset.kind}/${toggle.dataset.id}`,
    { active: toggle.checked }
  );

  toast(toggle.checked ? 'Activated' : 'Deactivated');
};


/* Renames an existing skill or specialization. */
actions.renameTerm = async (el) => {
  const name = prompt('New name:', el.dataset.name);

  if (!name) return;

  await put(
    `/admin/taxonomies/${el.dataset.kind}/${el.dataset.id}`,
    { name }
  );

  refresh();
};


/* =========================================================
   8. ASSESSMENTS
   Existing routes retained for compatibility.
   ========================================================= */

/* Displays all assessments and their details. */
route('/admin/assessments', async () => {
  const { assessments } = await api('/admin/assessments');

  return AL(
    'Assessment Bank',
    'asm',
    table(
      [
        'Title', 'Version', 'Status', 'Questions',
        'Duration', 'Attempts taken', ''
      ],

      assessments.map((a) => [
        `<strong>${esc(a.title)}</strong>`,
        'v' + a.version,
        statePill(a.status),
        a._count.questions,
        a.durationMin + ' min',
        a._count.attemptList,
        `<a href="#/admin/assessment/${a.id}">Open</a>`
      ]),
      'No assessments yet.'
    ),
    btn('New Assessment', 'newAsm', {}, 'btn-primary')
  );
}, R_ADM);


/* Builds the form for creating or editing an assessment. */
const asmForm = (a = {}) => `
  <form class="form"
        data-submit="saveAsm"
        data-id="${a.id || ''}">

    ${field('Title', 'title', {
      value: a.title,
      required: true
    })}

    ${field('Description', 'description', {
      type: 'textarea',
      value: a.description,
      rows: 2
    })}

    ${field('Specialization (optional)', 'specialization', {
      value: a.specialization
    })}

    <div class="profile-grid">
      ${field('Duration (minutes)', 'durationMin', {
        type: 'number',
        value: a.durationMin ?? 15,
        required: true
      })}

      ${field('Attempts allowed', 'attempts', {
        type: 'number',
        value: a.attempts ?? 1,
        required: true
      })}

      ${field('Pass mark (%)', 'passMark', {
        type: 'number',
        value: a.passMark ?? 50,
        required: true
      })}
    </div>

    <button class="btn btn-primary" type="submit">
      Save
    </button>
  </form>
`;


/* Opens a blank form for creating an assessment. */
actions.newAsm = () => {
  openModal('New Assessment', asmForm());
};


/* Creates an assessment or updates an existing draft. */
submits.saveAsm = async (data, form) => {
  const body = {
    title: data.title,
    description: data.description,
    specialization: data.specialization,
    durationMin: Number(data.durationMin),
    attempts: Number(data.attempts),
    passMark: Number(data.passMark)
  };

  if (form.dataset.id) {
    await put('/admin/assessments/' + form.dataset.id, body);

    toast('Saved');
    closeModal();
    refresh();
  } else {
    const result = await post('/admin/assessments', body);

    closeModal();

    location.hash =
      '#/admin/assessment/' + result.assessment.id;
  }
};


/* Displays an assessment, its questions and available actions. */
route('/admin/assessment/:id', async ({ id }) => {
  const { assessment: a } =
    await api('/admin/assessments/' + id);

  window.__asm = a;

  const draft = a.status === 'DRAFT';

  return AL(
    `${esc(a.title)} (v${a.version})`,
    'asm',
    `
      <div class="card">
        <p>
          ${statePill(a.status)}
          ${tags([
            `${a.durationMin} min`,
            `${a.attempts} attempt(s)`,
            `Pass ${a.passMark}%`,
            a.specialization
          ].filter(Boolean))}
        </p>

        <p class="muted">${esc(a.description || '')}</p>

        <div class="row wrap">
          ${
            draft
              ? btn('Edit Details', 'editAsm', {}) +
                btn('Publish This Version', 'pubAsm', {
                  id: a.id
                }, 'btn-primary')
              : `
                  <span class="muted">
                    Published versions are immutable.
                  </span>
                  ${btn('Create New Version', 'newVer', {
                    id: a.id
                  }, 'btn-primary')}
                `
          }

          ${
            a.status !== 'ARCHIVED'
              ? btn('Archive', 'archAsm', {
                  id: a.id
                }, 'btn-danger')
              : ''
          }
        </div>
      </div>

      <h3 style="margin-top:24px">Questions</h3>

      ${
        a.questions.length
          ? a.questions.map((q, i) => `
              <div class="card" style="margin-bottom:10px">
                <div class="row between">
                  <strong>
                    ${i + 1}. ${esc(q.text)}
                  </strong>

                  ${
                    draft
                      ? btn('Delete', 'delQ', {
                          id: a.id,
                          q: q.id
                        }, 'btn-danger')
                      : ''
                  }
                </div>

                <ol type="A">
                  ${q.options.map((option, k) => `
                    <li ${k === q.correctIndex ? 'class="correct"' : ''}>
                      ${esc(option)}
                      ${k === q.correctIndex ? ' (correct)' : ''}
                    </li>
                  `).join('')}
                </ol>
              </div>
            `).join('')
          : empty('No questions yet.')
      }

      ${
        draft
          ? `
              <div class="card">
                <h3 style="margin-top:0">Add a Question</h3>

                <form class="form"
                      data-submit="addQ"
                      data-id="${a.id}">

                  ${field('Question', 'text', {
                    type: 'textarea',
                    rows: 2,
                    required: true
                  })}

                  ${field('Options (one per line, 2 to 6)', 'options', {
                    type: 'textarea',
                    rows: 4,
                    required: true
                  })}

                  <div class="profile-grid">
                    ${field('Correct option number (1 = first)', 'correct', {
                      type: 'number',
                      value: 1
                    })}

                    ${field('Points', 'points', {
                      type: 'number',
                      value: 1
                    })}
                  </div>

                  <button class="btn btn-outline" type="submit">
                    Add Question
                  </button>
                </form>
              </div>
            `
          : ''
      }
    `,
    '<a class="btn btn-outline" href="#/admin/assessments">Back</a>'
  );
}, R_ADM);


/* Opens the current assessment draft for editing. */
actions.editAsm = () => {
  openModal('Edit Assessment', asmForm(window.__asm));
};


/* Adds a question to an assessment draft. */
submits.addQ = async (data, form) => {
  await post(
    `/admin/assessments/${form.dataset.id}/questions`,
    {
      text: data.text,
      options: data.options
        .split('\n')
        .map((x) => x.trim())
        .filter(Boolean),
      correctIndex: Number(data.correct) - 1,
      points: Number(data.points) || 1
    }
  );

  toast('Question added');
  refresh();
};


/* Deletes a question from an assessment draft. */
actions.delQ = async (el) => {
  await del(
    `/admin/assessments/${el.dataset.id}/questions/${el.dataset.q}`
  );

  refresh();
};


/* Publishes an assessment draft. */
actions.pubAsm = async (el) => {
  if (!confirm(
    'Publish this version? It cannot be edited afterwards, and any older version is archived.'
  )) return;

  await post(
    `/admin/assessments/${el.dataset.id}/publish`
  );

  toast('Published');
  refresh();
};


/* Creates a new editable version of an assessment. */
actions.newVer = async (el) => {
  const result = await post(
    `/admin/assessments/${el.dataset.id}/new-version`
  );

  location.hash =
    '#/admin/assessment/' + result.assessment.id;
};


/* Archives an assessment. */
actions.archAsm = async (el) => {
  if (!confirm(
    'Archive this assessment? Candidates will no longer see it.'
  )) return;

  await post(
    `/admin/assessments/${el.dataset.id}/archive`
  );

  refresh();
};


/* =========================================================
   9. SUBSCRIPTIONS, REFUNDS, TRIALS AND ADD-ONS
   Existing routes retained for compatibility.
   ========================================================= */

/* Displays subscriptions, invoices and refund requests. */
route('/admin/subscriptions', async () => {
  const d = await api('/admin/subscriptions');

  return AL(
    'Subscriptions & Invoices',
    'subs',
    `
      <p class="muted">All amounts are test data.</p>

      <h3>Refund Requests</h3>

      ${table(
        ['Company', 'Invoice', 'Reason', 'Status', ''],

        d.refunds.map((r) => [
          esc(r.invoice.company.name),
          esc(r.invoice.description),
          esc(r.reason),
          statePill(r.status),

          r.status === 'PENDING'
            ? `
                <div class="row">
                  ${btn('Approve', 'refundDecide', {
                    id: r.id,
                    a: 'approve'
                  }, 'btn-primary')}

                  ${btn('Reject', 'refundDecide', {
                    id: r.id,
                    a: 'reject'
                  }, 'btn-danger')}
                </div>
              `
            : ''
        ]),
        'No refund requests.'
      )}

      <h3 style="margin-top:24px">Subscriptions</h3>

      ${table(
        ['Company', 'Plan', 'Status', 'Ends', 'Add-on credits'],

        d.subscriptions.map((s) => [
          esc(s.company.name),
          s.plan
            ? esc(s.plan.name) + (s.isTrial ? ' (trial)' : '')
            : '-',
          statePill(s.status),
          s.endsAt ? fmt(s.endsAt) : '-',
          s.addonCredits
        ]),
        'None.'
      )}

      <h3 style="margin-top:24px">Invoices</h3>

      ${table(
        ['#', 'Company', 'Description', 'Amount', 'Date', 'Status'],

        d.invoices.map((i) => [
          i.id,
          esc(i.company.name),
          esc(i.description),
          money(i.amountCents),
          fmt(i.createdAt),
          statePill(i.status)
        ]),
        'None.'
      )}
    `
  );
}, R_ADM);


/* Approves or rejects a refund request. */
actions.refundDecide = async (el) => {
  if (!confirm(`${label(el.dataset.a)} this refund?`)) return;

  await post(
    `/admin/refunds/${el.dataset.id}/${el.dataset.a}`
  );

  refresh();
};


/* Displays trial offers, grants and running trials. */
route('/admin/trials', async () => {
  const d = await api('/admin/trials');

  return AL(
    'Trials',
    'trials',
    `
      <h3 style="margin-top:0">Public Trial Offers</h3>

      <p class="muted">
        "Visible" shows the offer on the Employers page.
        "Registrations open" lets companies start it.
        Hiding an offer never ends a trial that is already running.
      </p>

      ${table(
        ['Offer', 'Plan', 'Days', 'Visible', 'Registrations open'],

        d.offers.map((o) => [
          esc(o.title),
          esc(o.plan.name),
          o.days,

          `
            <input
              type="checkbox"
              data-tg="offer"
              data-f="visible"
              data-id="${o.id}"
              ${o.visible ? 'checked' : ''}
            >
          `,

          `
            <input
              type="checkbox"
              data-tg="offer"
              data-f="registrationsOpen"
              data-id="${o.id}"
              ${o.registrationsOpen ? 'checked' : ''}
            >
          `
        ]),
        'No offers yet.'
      )}

      <div class="card" style="margin-top:14px">
        <h3 style="margin-top:0">New Public Offer</h3>

        <form class="form" data-submit="newOffer">
          <div class="profile-grid">
            ${field('Title', 'title', { required: true })}

            ${field('Plan', 'planId', {
              options: d.plans.map((p) => [p.id, p.name])
            })}

            ${field('Days', 'days', {
              type: 'number',
              value: 14
            })}
          </div>

          <button class="btn btn-primary" type="submit">
            Create Offer
          </button>
        </form>
      </div>

      <div class="card" style="margin-top:18px">
        <h3 style="margin-top:0">Private Trial Grant</h3>

        <p class="muted">
          Give one company a trial.
          Needs "admin grants" to be on in Settings.
        </p>

        <form class="form" data-submit="grantTrial">
          <div class="profile-grid">
            ${field('Company', 'companyId', {
              options: d.companies.map((c) => [c.id, c.name])
            })}

            ${field('Plan', 'planId', {
              options: d.plans.map((p) => [p.id, p.name])
            })}

            ${field('Days', 'days', {
              type: 'number',
              value: 14
            })}
          </div>

          <button class="btn btn-primary" type="submit">
            Grant Trial
          </button>
        </form>
      </div>

      <h3 style="margin-top:24px">Running Trials</h3>

      ${table(
        ['Company', 'Plan', 'Ends', ''],

        d.running.map((s) => [
          esc(s.company.name),
          esc(s.plan?.name || ''),
          fmt(s.endsAt),
          btn('End Trial', 'endTrial', {
            id: s.companyId
          }, 'btn-danger')
        ]),
        'No trials are running.'
      )}
    `
  );
}, R_ADM);


/* Updates the visibility or registration status of a trial offer. */
toggles.offer = async (toggle) => {
  await put(
    '/admin/trials/offers/' + toggle.dataset.id,
    { [toggle.dataset.f]: toggle.checked }
  );

  toast('Saved');
};


/* Creates a public trial offer. */
submits.newOffer = async (data) => {
  await post('/admin/trials/offers', {
    title: data.title,
    planId: Number(data.planId),
    days: Number(data.days)
  });

  toast('Offer created');
  refresh();
};


/* Grants a private trial to a selected company. */
submits.grantTrial = async (data) => {
  await post('/admin/trials/grant', {
    companyId: Number(data.companyId),
    planId: Number(data.planId),
    days: Number(data.days)
  });

  toast('Trial granted');
  refresh();
};


/* Ends an active company trial after confirmation. */
actions.endTrial = async (el) => {
  if (!confirm(
    'End this trial now? The company returns to free limits.'
  )) return;

  await post(`/admin/trials/${el.dataset.id}/end`);
  refresh();
};


/* Displays and manages add-ons. */
route('/admin/addons', async () => {
  const { addons } = await api('/admin/addons');

  return AL(
    'Add-ons',
    'addons',
    `
      ${table(
        ['Name', 'Kind', 'Credits', 'Price', ''],

        addons.map((a) => [
          esc(a.name),
          label(a.kind),
          a.kind === 'CREDITS' ? a.credits : '-',
          money(a.priceCents),
          btn('Delete', 'delAddon', {
            id: a.id
          }, 'btn-danger')
        ]),
        'No add-ons yet.'
      )}

      <div class="card" style="margin-top:18px">
        <h3 style="margin-top:0">New Add-on</h3>

        <p class="muted">
          Credit add-ons never expire.
          Package credits expire when the package ends.
        </p>

        <form class="form" data-submit="newAddon">
          <div class="profile-grid">
            ${field('Name', 'name', { required: true })}

            ${field('Kind', 'kind', {
              options: [
                ['CREDITS', 'Credits'],
                ['FEATURE', 'Timed feature']
              ]
            })}

            ${field('Credits (for credit add-ons)', 'credits', {
              type: 'number',
              value: 10
            })}

            ${field('Price (cents)', 'priceCents', {
              type: 'number',
              value: 1900
            })}
          </div>

          <button class="btn btn-primary" type="submit">
            Create Add-on
          </button>
        </form>
      </div>
    `
  );
}, R_ADM);


/* Creates a new add-on. */
submits.newAddon = async (data) => {
  await post('/admin/addons', {
    name: data.name,
    kind: data.kind,
    credits: Number(data.credits),
    priceCents: Number(data.priceCents)
  });

  toast('Add-on created');
  refresh();
};


/* Deletes an add-on after confirmation. */
actions.delAddon = async (el) => {
  if (!confirm('Delete this add-on?')) return;

  await del('/admin/addons/' + el.dataset.id);
  refresh();
};


/* =========================================================
   10. NOTIFICATIONS
   ========================================================= */

/* Displays notification rules and captured emails. */
route('/admin/notifications', async () => {
  const { rules, emails } = await api('/admin/notifications');

  window.__emails = Object.fromEntries(
    emails.map((e) => [e.id, e])
  );

  return AL(
    'Notifications',
    'notif',
    `
      <h3 style="margin-top:0">Rules</h3>

      ${table(
        ['Event', 'In-app', 'Email'],

        rules.map((r) => [
          esc(r.label),

          `
            <input
              type="checkbox"
              data-tg="rule"
              data-e="${esc(r.event)}"
              data-f="inApp"
              ${r.inApp ? 'checked' : ''}
            >
          `,

          `
            <input
              type="checkbox"
              data-tg="rule"
              data-e="${esc(r.event)}"
              data-f="email"
              ${r.email ? 'checked' : ''}
            >
          `
        ])
      )}

      <h3 style="margin-top:24px">Captured Emails</h3>

      <p class="muted">
        No SMTP server is connected.
        Emails that would be sent are stored here so you can test.
      </p>

      ${table(
        ['To', 'Subject', 'Date', ''],

        emails.map((e) => [
          esc(e.toEmail),
          esc(e.subject),
          fmtT(e.createdAt),
          btn('Read', 'readEmail', { id: e.id })
        ]),
        'No emails captured yet.'
      )}
    `
  );
}, R_ADM);


/* Updates notification settings for an event. */
toggles.rule = async (toggle) => {
  const row = [
    ...document.querySelectorAll(
      `[data-tg=rule][data-e="${toggle.dataset.e}"]`
    )
  ];

  const body = {};

  row.forEach((item) => {
    body[item.dataset.f] = item.checked;
  });

  await put(
    '/admin/notifications/rules/' +
      encodeURIComponent(toggle.dataset.e),
    body
  );

  toast('Rule saved');
};


/* Opens the content of a captured email. */
actions.readEmail = (el) => {
  const email = window.__emails[el.dataset.id];

  openModal(
    email.subject,
    `
      <p class="muted">
        To: ${esc(email.toEmail)}
      </p>

      <p class="pre">${esc(email.body)}</p>
    `
  );
};


/* =========================================================
   11. AI MANAGEMENT
   Existing route retained for compatibility.
   ========================================================= */

/* Displays AI tasks, usage and monthly budget. */
route('/admin/ai', async () => {
  const d = await api('/admin/ai');

  return AL(
    'AI Assistance',
    'ai',
    `
      <p class="muted">
        Local mock provider only: output is placeholder text.
        Every task is off until you switch it on.
      </p>

      ${table(
        ['Task', 'Enabled', 'Requests this month'],

        d.tasks.map((t) => [
          esc(t.label),

          `
            <input
              type="checkbox"
              data-tg="aiTask"
              data-k="${esc(t.key)}"
              ${t.enabled ? 'checked' : ''}
            >
          `,

          d.byTask[t.key] || 0
        ])
      )}

      <div class="card" style="margin-top:18px">
        <h3 style="margin-top:0">Monthly Budget</h3>

        <p>
          Used <strong>${d.used}</strong>
          of <strong>${d.budget}</strong>
          requests this month.
        </p>

        <form class="form" data-submit="aiBudget">
          <div class="row">
            ${field('Budget (requests per month)', 'budget', {
              type: 'number',
              value: d.budget
            })}

            <button class="btn btn-primary" type="submit">
              Save
            </button>
          </div>
        </form>
      </div>

      <h3 style="margin-top:24px">Recent Usage</h3>

      ${table(
        ['Task', 'User id', 'When'],

        d.recent.map((u) => [
          esc(u.task),
          u.userId,
          fmtT(u.createdAt)
        ]),
        'No AI requests yet.'
      )}
    `
  );
}, R_ADM);


/* Enables or disables an AI task. */
toggles.aiTask = async (toggle) => {
  await put(
    '/admin/ai/tasks/' + encodeURIComponent(toggle.dataset.k),
    { enabled: toggle.checked }
  );

  toast(
    toggle.checked
      ? 'Task switched on'
      : 'Task switched off'
  );
};


/* Updates the monthly AI request budget. */
submits.aiBudget = async (data) => {
  await put('/admin/ai/budget', {
    budget: Number(data.budget)
  });

  toast('Budget saved');
  refresh();
};


/* =========================================================
   12. SETTINGS
   Platform controls and personal Admin account settings.
   ========================================================= */
route('/admin/settings', async () => {
  const [{ settings: s, help }, { profile }, { preferences }] = await Promise.all([
    api('/admin/settings'), api('/admin/profile'), api('/admin/notification-preferences')
  ]);
  const bools = ['talentSearch', 'cvUnlock', 'jobReview', 'autoCloseJobs'];
  const names = {
    talentSearch: 'Talent search', cvUnlock: 'CV unlock', jobReview: 'Job review',
    autoCloseJobs: 'Auto-hide jobs after closing date'
  };
  return AL('Settings', 'settings', `
    <section class="card" style="margin-bottom:18px">
      <h3 style="margin-top:0">Platform Settings</h3>
      <p class="muted">Control platform-wide candidate visibility, job review and operational reminders.</p>
      <form class="form" data-submit="saveSettings">
        ${bools.map((key) => field(`<strong>${names[key]}</strong>`, key, { type: 'checkbox', value: s[key], hint: esc(help[key]) })).join('')}
        ${field('Interview reminder (hours before)', 'interviewReminderHours', { type: 'number', value: s.interviewReminderHours, hint: esc(help.interviewReminderHours), attrs: 'min="0" step="1"' })}
        <button class="btn btn-primary" type="submit">Save platform settings</button>
      </form>
    </section>

    <section class="card" style="margin-bottom:18px">
      <h3 style="margin-top:0">Admin Profile</h3>
      <p class="muted">Update the name and email address of your administrator account.</p>
      <form class="form" data-submit="saveAdminProfile">
        ${field('Full name', 'name', { value: profile.name, required: true })}
        ${field('Email address', 'email', { type: 'email', value: profile.email, required: true })}
        <button class="btn btn-primary" type="submit">Save profile</button>
      </form>
    </section>

    <section class="card" style="margin-bottom:18px">
      <h3 style="margin-top:0">Change Password</h3>
      <form class="form" data-submit="changeAdminPassword">
        ${field('Current password', 'currentPassword', { type: 'password', required: true })}
        ${field('New password', 'newPassword', { type: 'password', required: true, hint: 'Use at least 8 characters.' })}
        <button class="btn btn-primary" type="submit">Change password</button>
      </form>
    </section>

    <section class="card">
      <h3 style="margin-top:0">Notification Preferences</h3>
      <p class="muted">These preferences are personal to your admin account. Email delivery requires an email provider to be connected.</p>
      <form class="form" data-submit="saveAdminNotificationPreferences">
        ${field('In-app notifications', 'inApp', { type: 'checkbox', value: preferences.inApp, hint: 'Receive notifications inside MERIT.' })}
        ${field('Email notifications', 'email', { type: 'checkbox', value: preferences.email, hint: 'Save your email preference; SMTP delivery is not currently connected.' })}
        <button class="btn btn-primary" type="submit">Save notification preferences</button>
      </form>
    </section>
  `);
}, R_ADM);

submits.saveSettings = async (data) => {
  const body = { ...data, interviewReminderHours: Number(data.interviewReminderHours) };
  await put('/admin/settings', body);
  toast('Platform settings saved');
  refresh();
};

submits.saveAdminProfile = async (data) => {
  await put('/admin/profile', { name: data.name, email: data.email });
  await refreshUser();
  toast('Admin profile updated');
  refresh();
};

submits.changeAdminPassword = async (data, form) => {
  await post('/admin/change-password', { currentPassword: data.currentPassword, newPassword: data.newPassword });
  form.reset();
  toast('Password changed successfully');
};

submits.saveAdminNotificationPreferences = async (data) => {
  await put('/admin/notification-preferences', { inApp: !!data.inApp, email: !!data.email });
  toast('Notification preferences saved');
};


/* =========================================================
   13. INTEGRATIONS
   Existing route retained for compatibility.
   ========================================================= */

/* Displays the status of connected and local integrations. */
route('/admin/integrations', async () => {
  const { adapters } = await api('/admin/integrations');

  return AL(
    'Integrations',
    'integ',
    table(
      ['Adapter', 'Mode', 'State', 'Notes'],

      adapters.map((a) => [
        `<strong>${esc(a.name)}</strong>`,
        pill(a.mode, a.mode === 'live' ? 'st-HIRED' : ''),
        statePill(a.state),
        esc(a.note || '')
      ])
    ) +
    `
      <p class="muted">
        Adapters marked "local" are development stand-ins.
        Nothing is connected to a live store.
      </p>
    `
  );
}, R_ADM);


/* =========================================================
   14. STORE INTEGRATION
   Existing route retained for compatibility.
   ========================================================= */

/* Displays the store connection status and configuration form. */
route('/admin/store', async () => {
  const s = await api('/admin/store');

  return AL(
    'Store Integration',
    'store',
    `
      <div class="card">
        <p>
          State: <strong>${esc(s.state)}</strong>.
          Secret:
          ${s.hasSecret ? 'saved (never shown again)' : 'not set'}.
        </p>

        <form class="form" data-submit="saveStore">

          ${field('Store address', 'url', {
            value: s.url,
            placeholder: 'https://staging.example.com',
            hint: 'Only staging or local addresses are accepted outside production. The live store is refused.'
          })}

          ${field('Secret', 'secret', {
            type: 'password',
            hint: 'Leave empty to keep the current secret.'
          })}

          <div class="row">
            <button class="btn btn-primary" type="submit">
              Save
            </button>

            ${btn('Test Connection', 'testStore')}
          </div>
        </form>
      </div>
    `
  );
}, R_ADM);


/* Saves the store URL and optional secret. */
submits.saveStore = async (data) => {
  await put('/admin/store', {
    url: data.url,
    secret: data.secret || undefined
  });

  toast('Saved');
  refresh();
};


/* Tests the configured store connection. */
actions.testStore = async () => {
  const result = await post('/admin/store/test');

  toast(
    result.message,
    result.ok ? 'ok' : 'error'
  );
};


/* =========================================================
   15. ACTIVITY LOGS
   ========================================================= */

/* Displays Admin activity logs with optional filters. */
route('/admin/audit', async (p, q) => {
  const { logs, pagination } = await api('/admin/audit' + qstr(q));

  return AL(
    'Audit Log',
    'audit',
    `
      <p class="muted">A chronological record of important administrative actions, including who performed them and which record was affected.</p>
      <form class="toolbar"
            data-submit="admFilter"
            data-to="/admin/audit">

        <input
          name="action"
          placeholder="Search action (e.g. company.approve)"
          value="${esc(q.action || '')}"
        >

        <input
          name="entity"
          placeholder="Record type (e.g. company, user)"
          value="${esc(q.entity || '')}"
        >

        <input
          type="date"
          name="from"
          aria-label="From date"
          value="${esc(q.from || '')}"
        >

        <input
          type="date"
          name="to"
          aria-label="To date"
          value="${esc(q.to || '')}"
        >

        <button class="btn btn-primary" type="submit">Filter</button>
        <a class="btn btn-outline" href="#/admin/audit">Clear</a>
      </form>

      ${table(
        ['Date & time', 'Performed by', 'Action', 'Record', 'Details'],
        logs.map((log) => [
          fmtT(log.createdAt),
          esc(log.actorName || 'System'),
          `<code>${esc(log.action)}</code>`,
          `${esc(label(log.entity || 'System'))}${log.entityId ? ` #${esc(log.entityId)}` : ''}`,
          esc(log.detail || '-')
        ]),
        'No audit entries match these filters.'
      )}

      ${renderAdminPager('/admin/audit', q, pagination)}
    `
  );
}, R_ADM);


/* =========================================================
   END OF ADMIN PANEL
   ========================================================= */
