import { Router } from 'express';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import prisma from '../lib/prisma.js';
import { parse, bad, conflict, notFound, forbidden, toId, unjson, HttpError } from '../lib/http.js';
import { auth, roles } from '../middleware/auth.js';
import { ALL_PERMS, PERMISSIONS, rolePerms } from '../lib/perms.js';
import { audit } from '../lib/audit.js';
import { notify, companyUserIds } from '../lib/notify.js';
import { getSettings, setSettings, DEFAULTS, SETTING_HELP } from '../lib/settings.js';
import { AI_TASKS } from '../lib/ai.js';

const r = Router();
r.use(auth, roles('ADMIN'));

const only = (list, fn) => (req, res, next) => (list.includes(req.params.action) ? fn(req, res, next) : next('route'));
const str = (max) => z.string().trim().max(max, 'is too long');
const int = z.coerce.number().int('must be a whole number').min(0, 'cannot be negative');

// ---------- Dashboard & integrations ----------
r.get('/dashboard', async (req, res) => {
  const [people, candidates, companies, pendingCompanies, jobs, liveJobs, pendingJobs, applications, interviews] = await Promise.all([
    prisma.user.count(), prisma.user.count({ where: { role: 'CANDIDATE' } }),
    prisma.company.count(), prisma.company.count({ where: { verification: 'PENDING' } }),
    prisma.job.count(), prisma.job.count({ where: { status: 'PUBLISHED' } }), prisma.job.count({ where: { status: 'PENDING_REVIEW' } }),
    prisma.application.count(), prisma.interview.count()
  ]);
  res.json({ stats: { people, candidates, companies, pendingCompanies, jobs, liveJobs, pendingJobs, applications, interviews } });
});

r.get('/integrations', async (req, res) => {
  const s = await getSettings();
  let db = 'ok';
  try { await prisma.$queryRaw`SELECT 1`; } catch { db = 'error'; }
  res.json({ adapters: [
    { name: 'Database (MariaDB)', mode: 'live', state: db },
    { name: 'Identity / sign-in', mode: 'local', state: 'ok', note: 'Local email + password with JWT. Replace with OIDC later.' },
    { name: 'Email', mode: 'local', state: 'ok', note: 'Emails are captured in Notifications > captured emails. No SMTP is connected.' },
    { name: 'AI', mode: 'local', state: 'ok', note: 'Local mock provider (placeholder text).' },
    { name: 'Learning courses', mode: 'local', state: 'ok', note: 'Simulated progress.' },
    { name: 'Store / billing', mode: 'not connected', state: s.storeUrl ? 'configured' : 'off', note: 'Payments are test data only. Nothing is connected to a live store.' }
  ] });
});

// ---------- Admin account settings ----------
r.get('/profile', async (req, res) => {
  res.json({ profile: { id: req.user.id, name: req.user.name, email: req.user.email } });
});

r.put('/profile', async (req, res) => {
  const data = parse(z.object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
    email: z.email('Enter a valid email address').transform((value) => value.toLowerCase())
  }), req.body);
  try {
    const profile = await prisma.user.update({
      where: { id: req.user.id },
      data: { name: data.name, email: data.email },
      select: { id: true, name: true, email: true }
    });
    await audit(req, 'admin.profile.update', 'user', profile.id, 'Admin profile updated');
    res.json({ profile });
  } catch (error) {
    if (error?.code === 'P2002') throw conflict('This email address is already in use');
    throw error;
  }
});

r.post('/change-password', async (req, res) => {
  const data = parse(z.object({
    currentPassword: z.string().min(1, 'Current password is required').max(100),
    newPassword: z.string().min(8, 'New password must be at least 8 characters').max(100)
  }), req.body);
  const user = await prisma.user.findUnique({ where: { id: req.user.id } });
  if (!user || !(await bcrypt.compare(data.currentPassword, user.passwordHash))) {
    throw new HttpError(400, 'Current password is incorrect');
  }
  if (await bcrypt.compare(data.newPassword, user.passwordHash)) throw bad('New password must be different from the current password');
  const passwordHash = await bcrypt.hash(data.newPassword, 12);
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash } });
  await audit(req, 'admin.password.change', 'user', user.id, 'Admin password changed');
  res.json({ ok: true });
});

const DEFAULT_ADMIN_NOTIFICATION_PREFERENCES = { inApp: true, email: false };
const adminNotificationKey = (userId) => `adminNotificationPreferences:${userId}`;
r.get('/notification-preferences', async (req, res) => {
  const row = await prisma.setting.findUnique({ where: { key: adminNotificationKey(req.user.id) } });
  let preferences = DEFAULT_ADMIN_NOTIFICATION_PREFERENCES;
  if (row) { try { preferences = { ...preferences, ...JSON.parse(row.value) }; } catch { /* use defaults */ } }
  res.json({ preferences });
});

r.put('/notification-preferences', async (req, res) => {
  const preferences = parse(z.object({ inApp: z.boolean(), email: z.boolean() }), req.body);
  await prisma.setting.upsert({
    where: { key: adminNotificationKey(req.user.id) },
    update: { value: JSON.stringify(preferences) },
    create: { key: adminNotificationKey(req.user.id), value: JSON.stringify(preferences) }
  });
  await audit(req, 'admin.notification-preferences.update', 'user', req.user.id, JSON.stringify(preferences));
  res.json({ preferences });
});

// ---------- Settings ----------
r.get('/settings', async (req, res) => res.json({ settings: await getSettings(), help: SETTING_HELP }));

r.put('/settings', async (req, res) => {
  const patch = {};
  for (const [k, def] of Object.entries(DEFAULTS)) {
    if (k === 'storeUrl' || !(k in (req.body || {}))) continue;
    const v = req.body[k];
    if (typeof def === 'boolean') { if (typeof v !== 'boolean') throw bad(`${k}: must be on or off`); patch[k] = v; }
    else { const n = Number(v); if (!Number.isInteger(n) || n < 0) throw bad(`${k}: must be a whole number`); patch[k] = n; }
  }
  const before = await getSettings();
  await setSettings(patch);
  const changed = Object.keys(patch).filter((k) => before[k] !== patch[k]).map((k) => `${k}: ${before[k]} -> ${patch[k]}`);
  await audit(req, 'settings.update', 'settings', null, changed.join('; ') || 'no change');
  res.json({ settings: await getSettings() });
});

// ---------- Plans ----------
const planSchema = z.object({ name: str(100).min(2, 'is required'), description: str(1000).optional(), priceCents: int, liveJobs: int, seats: int.min(1, 'must be at least 1'), cvUnlocks: int });

r.get('/plans', async (req, res) => {
  res.json({ plans: await prisma.plan.findMany({ orderBy: { id: 'asc' }, include: { _count: { select: { subscriptions: true } } } }) });
});
r.post('/plans', async (req, res) => {
  const plan = await prisma.plan.create({ data: parse(planSchema, req.body) });
  await audit(req, 'plan.create', 'plan', plan.id, plan.name);
  res.status(201).json({ plan });
});
r.put('/plans/:id', async (req, res) => {
  const plan = await prisma.plan.findUnique({ where: { id: toId(req.params.id) } });
  if (!plan) throw notFound();
  const d = parse(planSchema, req.body);
  // Changing the limits of a plan that is already active creates a new version number
  const limitsChanged = ['priceCents', 'liveJobs', 'seats', 'cvUnlocks'].some((k) => d[k] !== plan[k]);
  const updated = await prisma.plan.update({ where: { id: plan.id }, data: { ...d, version: limitsChanged && plan.status !== 'DRAFT' ? { increment: 1 } : undefined } });
  await audit(req, 'plan.update', 'plan', plan.id, plan.name);
  res.json({ plan: updated });
});
r.post('/plans/:id/:action', only(['activate', 'retire'], async (req, res) => {
  const plan = await prisma.plan.findUnique({ where: { id: toId(req.params.id) } });
  if (!plan) throw notFound();
  const status = req.params.action === 'activate' ? 'ACTIVE' : 'RETIRED';
  await prisma.plan.update({ where: { id: plan.id }, data: { status } });
  await audit(req, `plan.${req.params.action}`, 'plan', plan.id, plan.name);
  res.json({ ok: true, status });
}));

// ---------- Company roles ----------
r.get('/roles', async (req, res) => {
  const rows = await prisma.companyRole.findMany({ orderBy: { id: 'asc' }, include: { _count: { select: { members: true } } } });
  res.json({ roles: rows.map((x) => ({ id: x.id, name: x.name, description: x.description, isSystem: x.isSystem, members: x._count.members, permissions: rolePerms(x) })), all: PERMISSIONS });
});
const roleSchema = z.object({ name: str(60).min(2, 'is required'), description: str(300).optional(), permissions: z.array(z.enum(ALL_PERMS)).max(ALL_PERMS.length) });
r.post('/roles', async (req, res) => {
  const d = parse(roleSchema, req.body);
  if (d.name.toLowerCase() === 'owner') throw conflict('The name "Owner" is reserved');
  const role = await prisma.companyRole.create({ data: { name: d.name, description: d.description, permissions: JSON.stringify(d.permissions) } });
  await audit(req, 'role.create', 'role', role.id, role.name);
  res.status(201).json({ role });
});
r.put('/roles/:id', async (req, res) => {
  const role = await prisma.companyRole.findUnique({ where: { id: toId(req.params.id) } });
  if (!role) throw notFound();
  if (role.isSystem) throw forbidden('The system Owner role cannot be changed');
  const d = parse(roleSchema, req.body);
  await prisma.companyRole.update({ where: { id: role.id }, data: { name: d.name, description: d.description, permissions: JSON.stringify(d.permissions) } });
  await audit(req, 'role.update', 'role', role.id, d.name);
  res.json({ ok: true });
});
r.delete('/roles/:id', async (req, res) => {
  const role = await prisma.companyRole.findUnique({ where: { id: toId(req.params.id) }, include: { _count: { select: { members: true, invitations: true } } } });
  if (!role) throw notFound();
  if (role.isSystem) throw forbidden('The system Owner role cannot be deleted');
  if (role._count.members || role._count.invitations) throw bad('This role is in use. Move the members to another role first');
  await prisma.companyRole.delete({ where: { id: role.id } });
  await audit(req, 'role.delete', 'role', role.id, role.name);
  res.json({ ok: true });
});

// ---------- Taxonomies (skills & specializations) ----------
const taxModel = (kind) => { if (kind === 'skills') return prisma.skill; if (kind === 'specializations') return prisma.specialization; throw notFound(); };
r.get('/taxonomies/:kind', async (req, res) => {
  res.json({ terms: await taxModel(req.params.kind).findMany({ orderBy: { name: 'asc' } }) });
});
r.post('/taxonomies/:kind', async (req, res) => {
  const { name } = parse(z.object({ name: str(80).min(1, 'is required') }), req.body);
  const term = await taxModel(req.params.kind).create({ data: { name } });
  await audit(req, `taxonomy.${req.params.kind}.create`, 'term', term.id, name);
  res.status(201).json({ term });
});
r.put('/taxonomies/:kind/:id', async (req, res) => {
  const d = parse(z.object({ name: str(80).min(1, 'is required').optional(), active: z.boolean().optional() }), req.body);
  const term = await taxModel(req.params.kind).update({ where: { id: toId(req.params.id) }, data: d });
  await audit(req, `taxonomy.${req.params.kind}.update`, 'term', term.id, JSON.stringify(d));
  res.json({ term });
});

// ---------- Notifications ----------
r.get('/notifications', async (req, res) => {
  const [rules, emails] = await Promise.all([
    prisma.notificationRule.findMany({ orderBy: { event: 'asc' } }),
    prisma.emailLog.findMany({ orderBy: { createdAt: 'desc' }, take: 100 })
  ]);
  res.json({ rules, emails });
});
r.put('/notifications/rules/:event', async (req, res) => {
  const d = parse(z.object({ inApp: z.boolean(), email: z.boolean() }), req.body);
  const rule = await prisma.notificationRule.update({ where: { event: req.params.event }, data: d });
  await audit(req, 'notification.rule', 'rule', rule.event, `inApp=${d.inApp}, email=${d.email}`);
  res.json({ rule });
});

// ---------- AI ----------
r.get('/ai', async (req, res) => {
  const s = await getSettings();
  const start = new Date(); start.setDate(1); start.setHours(0, 0, 0, 0);
  const [tasks, used, byTask, recent] = await Promise.all([
    prisma.aiTask.findMany(), prisma.aiUsage.count({ where: { createdAt: { gte: start } } }),
    prisma.aiUsage.groupBy({ by: ['task'], where: { createdAt: { gte: start } }, _count: true }),
    prisma.aiUsage.findMany({ orderBy: { createdAt: 'desc' }, take: 30 })
  ]);
  res.json({ tasks, budget: s.aiBudget, used, byTask: Object.fromEntries(byTask.map((b) => [b.task, b._count])), recent });
});
r.put('/ai/tasks/:key', async (req, res) => {
  const { enabled } = parse(z.object({ enabled: z.boolean() }), req.body);
  if (!AI_TASKS.some((t) => t.key === req.params.key)) throw notFound();
  await prisma.aiTask.update({ where: { key: req.params.key }, data: { enabled } });
  await audit(req, 'ai.task', 'ai', req.params.key, enabled ? 'on' : 'off');
  res.json({ ok: true });
});
r.put('/ai/budget', async (req, res) => {
  const { budget } = parse(z.object({ budget: int }), req.body);
  await setSettings({ aiBudget: budget });
  await audit(req, 'ai.budget', 'ai', null, String(budget));
  res.json({ ok: true });
});

// ---------- Companies ----------
r.get('/companies', async (req, res) => {
  const where = {};
  if (req.query.status) where.verification = String(req.query.status);
  if (req.query.q) where.name = { contains: String(req.query.q) };
  const companies = await prisma.company.findMany({ where, orderBy: { createdAt: 'desc' }, include: { _count: { select: { jobs: true, members: true } }, subscription: { include: { plan: true } } } });
  res.json({ companies });
});
r.get('/companies/:id', async (req, res) => {
  const company = await prisma.company.findUnique({
    where: { id: toId(req.params.id) },
    include: { members: { include: { user: { select: { name: true, email: true } }, role: true } }, jobs: { select: { id: true, title: true, status: true } }, subscription: { include: { plan: true } } }
  });
  if (!company) throw notFound();
  res.json({ company });
});
const decisions = { approve: ['VERIFIED', 'verified'], reject: ['REJECTED', 'rejected'], revoke: ['REVOKED', 'revoked'], restore: ['VERIFIED', 'restored'] };
r.post('/companies/:id/:action', only(['approve', 'reject', 'revoke', 'restore'], async (req, res) => {
  const { note } = parse(z.object({ note: str(1000).optional() }), req.body);
  const company = await prisma.company.findUnique({ where: { id: toId(req.params.id) } });
  if (!company) throw notFound();
  const [verification, word] = decisions[req.params.action];
  if (req.params.action === 'revoke' && company.verification !== 'VERIFIED') throw bad('Only a verified company can be revoked');
  if (req.params.action === 'restore' && company.verification !== 'REVOKED') throw bad('Only a revoked company can be restored');
  if (req.params.action === 'reject' && company.verification === 'VERIFIED') throw bad('Revoke a verified company instead of rejecting it');
  await prisma.company.update({ where: { id: company.id }, data: { verification, verificationNote: note || null } });
  await audit(req, `company.${req.params.action}`, 'company', company.id, `${company.name}${note ? `: ${note}` : ''}`);
  await notify(await companyUserIds(company.id), 'company.decision', { title: `Your company was ${word}`, body: note || undefined, link: '/company' });
  res.json({ ok: true, verification });
}));
r.post('/companies/:id/featured', async (req, res) => {
  const { featured } = parse(z.object({ featured: z.boolean() }), req.body);
  const company = await prisma.company.update({ where: { id: toId(req.params.id) }, data: { featured } });
  await audit(req, 'company.featured', 'company', company.id, String(featured));
  res.json({ ok: true });
});

// ---------- Jobs ----------
r.get('/jobs', async (req, res) => {
  const where = {};
  if (req.query.status) where.status = String(req.query.status);
  if (req.query.q) where.title = { contains: String(req.query.q) };
  const jobs = await prisma.job.findMany({ where, orderBy: { createdAt: 'desc' }, take: 200, include: { company: { select: { id: true, name: true, verification: true } }, _count: { select: { applications: true } } } });
  res.json({ jobs: jobs.map((j) => ({ ...j, applicantCount: j._count.applications, _count: undefined })) });
});
r.get('/jobs/:id', async (req, res) => {
  const job = await prisma.job.findUnique({ where: { id: toId(req.params.id) }, include: { company: { select: { id: true, name: true, verification: true } }, skills: { include: { skill: true } } } });
  if (!job) throw notFound();
  res.json({ job });
});
r.post('/jobs/:id/approve', async (req, res) => {
  const job = await prisma.job.findUnique({ where: { id: toId(req.params.id) }, include: { company: true } });
  if (!job) throw notFound();
  if (job.status !== 'PENDING_REVIEW') throw bad('This job is not waiting for review');
  if (job.company.verification !== 'VERIFIED') throw bad('The company must be verified before its jobs can be approved');
  await prisma.job.update({ where: { id: job.id }, data: { status: 'PUBLISHED', publishedAt: new Date(), rejectionReason: null } });
  await audit(req, 'job.approve', 'job', job.id, job.title);
  await notify(await companyUserIds(job.companyId, 'jobs.manage'), 'job.decision', { title: `Your job "${job.title}" was approved`, link: `/company/job/${job.id}` });
  res.json({ ok: true });
});
r.post('/jobs/:id/reject', async (req, res) => {
  const { reason } = parse(z.object({ reason: str(1000).min(3, 'is required') }), req.body);
  const job = await prisma.job.findUnique({ where: { id: toId(req.params.id) } });
  if (!job) throw notFound();
  if (job.status !== 'PENDING_REVIEW') throw bad('This job is not waiting for review');
  await prisma.job.update({ where: { id: job.id }, data: { status: 'REJECTED', rejectionReason: reason } });
  await audit(req, 'job.reject', 'job', job.id, `${job.title}: ${reason}`);
  await notify(await companyUserIds(job.companyId, 'jobs.manage'), 'job.decision', { title: `Your job "${job.title}" was rejected`, body: reason, link: `/company/job/${job.id}` });
  res.json({ ok: true });
});

// ---------- People ----------
r.get('/people', async (req, res) => {
  const where = {};
  const role = req.query.role ? String(req.query.role).toUpperCase() : '';
  const status = req.query.status ? String(req.query.status).toUpperCase() : '';
  if (role && !['CANDIDATE', 'COMPANY', 'ADMIN'].includes(role)) throw bad('Invalid user role filter');
  if (status && !['ACTIVE', 'SUSPENDED', 'BLOCKED'].includes(status)) throw bad('Invalid user status filter');
  if (role) where.role = role;
  if (status) where.status = status;
  if (req.query.q) {
    const search = String(req.query.q).trim().slice(0, 120);
    if (search) where.OR = [{ name: { contains: search } }, { email: { contains: search } }];
  }

  const pageValue = Number.parseInt(String(req.query.page || '1'), 10);
  const limitValue = Number.parseInt(String(req.query.limit || '50'), 10);
  const page = Number.isFinite(pageValue) && pageValue > 0 ? pageValue : 1;
  const limit = Number.isFinite(limitValue) ? Math.min(100, Math.max(1, limitValue)) : 50;
  const total = await prisma.user.count({ where });
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const currentPage = Math.min(page, totalPages);
  const people = await prisma.user.findMany({
    where,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    skip: (currentPage - 1) * limit,
    take: limit,
    select: { id: true, name: true, email: true, role: true, status: true, createdAt: true, membership: { select: { company: { select: { id: true, name: true } }, isOwner: true } } }
  });
  res.json({ people, pagination: { page: currentPage, limit, total, totalPages } });
});
r.get('/people/:id', async (req, res) => {
  const person = await prisma.user.findUnique({
    where: { id: toId(req.params.id) },
    select: { id: true, name: true, email: true, role: true, status: true, createdAt: true, membership: { include: { company: { select: { id: true, name: true } }, role: true } }, candidate: { select: { headline: true, location: true, specialization: true, searchable: true } } }
  });
  if (!person) throw notFound();
  res.json({ person });
});
const statusActions = { suspend: 'SUSPENDED', block: 'BLOCKED', reinstate: 'ACTIVE', unblock: 'ACTIVE' };
r.post('/people/:id/:action', only(['suspend', 'block', 'reinstate', 'unblock'], async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: toId(req.params.id) } });
  if (!user) throw notFound();
  if (user.id === req.user.id) throw bad('You cannot do this to your own account');
  if (user.role === 'ADMIN' && ['suspend', 'block'].includes(req.params.action)) throw bad('Remove admin rights first');
  await prisma.user.update({ where: { id: user.id }, data: { status: statusActions[req.params.action] } });
  await audit(req, `person.${req.params.action}`, 'user', user.id, user.email);
  res.json({ ok: true });
}));
r.post('/people/:id/grant-admin', async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: toId(req.params.id) } });
  if (!user) throw notFound();
  if (user.role === 'ADMIN') throw conflict('This person is already an admin');
  if (await prisma.companyMember.findUnique({ where: { userId: user.id } })) throw bad('A company member cannot become an admin. Use a separate account');
  await prisma.user.update({ where: { id: user.id }, data: { role: 'ADMIN' } });
  await audit(req, 'admin.grant', 'user', user.id, user.email);
  res.json({ ok: true });
});
r.post('/people/:id/remove-admin', async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: toId(req.params.id) } });
  if (!user || user.role !== 'ADMIN') throw notFound();
  if ((await prisma.user.count({ where: { role: 'ADMIN' } })) <= 1) throw bad('The last admin cannot be removed');
  await prisma.user.update({ where: { id: user.id }, data: { role: 'CANDIDATE' } });
  await prisma.candidateProfile.upsert({ where: { userId: user.id }, update: {}, create: { userId: user.id } });
  await audit(req, 'admin.remove', 'user', user.id, user.email);
  res.json({ ok: true });
});

// ---------- Audit log ----------
r.get('/audit', async (req, res) => {
  const where = {};
  if (req.query.action) where.action = { contains: String(req.query.action).trim().slice(0, 120) };
  if (req.query.entity) where.entity = { contains: String(req.query.entity).trim().slice(0, 80) };
  if (req.query.from || req.query.to) {
    where.createdAt = {};
    if (req.query.from) {
      const from = new Date(`${String(req.query.from)}T00:00:00.000`);
      if (Number.isNaN(from.getTime())) throw bad('Invalid audit start date');
      where.createdAt.gte = from;
    }
    if (req.query.to) {
      const to = new Date(`${String(req.query.to)}T23:59:59.999`);
      if (Number.isNaN(to.getTime())) throw bad('Invalid audit end date');
      where.createdAt.lte = to;
    }
    if (where.createdAt.gte && where.createdAt.lte && where.createdAt.gte > where.createdAt.lte) throw bad('Start date must be on or before end date');
  }

  const pageValue = Number.parseInt(String(req.query.page || '1'), 10);
  const limitValue = Number.parseInt(String(req.query.limit || '50'), 10);
  const page = Number.isFinite(pageValue) && pageValue > 0 ? pageValue : 1;
  const limit = Number.isFinite(limitValue) ? Math.min(100, Math.max(1, limitValue)) : 50;
  const total = await prisma.auditLog.count({ where });
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const currentPage = Math.min(page, totalPages);
  const logs = await prisma.auditLog.findMany({
    where,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    skip: (currentPage - 1) * limit,
    take: limit
  });
  res.json({ logs, pagination: { page: currentPage, limit, total, totalPages } });
});

// ---------- Assessment bank (published versions are immutable) ----------
const asmSchema = z.object({
  title: str(150).min(3, 'must be at least 3 characters'), description: str(2000).optional(), specialization: str(120).optional(),
  durationMin: int.min(1, 'must be at least 1 minute').max(240), attempts: int.min(1, 'must be at least 1').max(10), passMark: int.max(100)
});
const qSchema = z.object({
  text: str(1000).min(3, 'is required'), options: z.array(str(300).min(1, 'cannot be empty')).min(2, 'Add at least 2 options').max(6, 'Up to 6 options'),
  correctIndex: z.coerce.number().int().min(0), points: int.min(1).max(20).default(1)
}).refine((q) => q.correctIndex < q.options.length, { message: 'The correct answer must be one of the options', path: ['correctIndex'] });

r.get('/assessments', async (req, res) => {
  const list = await prisma.assessment.findMany({ orderBy: [{ groupKey: 'asc' }, { version: 'desc' }], include: { _count: { select: { questions: true, attemptList: true } } } });
  res.json({ assessments: list });
});
r.get('/assessments/:id', async (req, res) => {
  const a = await prisma.assessment.findUnique({ where: { id: toId(req.params.id) }, include: { questions: { orderBy: { id: 'asc' } } } });
  if (!a) throw notFound();
  res.json({ assessment: { ...a, questions: a.questions.map((q) => ({ ...q, options: unjson(q.options) })) } });
});
r.post('/assessments', async (req, res) => {
  const a = await prisma.assessment.create({ data: { ...parse(asmSchema, req.body), groupKey: crypto.randomUUID() } });
  await audit(req, 'assessment.create', 'assessment', a.id, a.title);
  res.status(201).json({ assessment: a });
});
async function draftOf(id) {
  const a = await prisma.assessment.findUnique({ where: { id: toId(id) } });
  if (!a) throw notFound();
  if (a.status !== 'DRAFT') throw forbidden('A published version cannot be edited. Create a new version instead');
  return a;
}
r.put('/assessments/:id', async (req, res) => {
  const a = await draftOf(req.params.id);
  res.json({ assessment: await prisma.assessment.update({ where: { id: a.id }, data: parse(asmSchema, req.body) }) });
});
r.post('/assessments/:id/questions', async (req, res) => {
  const a = await draftOf(req.params.id);
  const d = parse(qSchema, req.body);
  res.status(201).json({ question: await prisma.assessmentQuestion.create({ data: { ...d, options: JSON.stringify(d.options), assessmentId: a.id } }) });
});
r.put('/assessments/:id/questions/:qid', async (req, res) => {
  const a = await draftOf(req.params.id);
  const d = parse(qSchema, req.body);
  await prisma.assessmentQuestion.updateMany({ where: { id: toId(req.params.qid), assessmentId: a.id }, data: { ...d, options: JSON.stringify(d.options) } });
  res.json({ ok: true });
});
r.delete('/assessments/:id/questions/:qid', async (req, res) => {
  const a = await draftOf(req.params.id);
  await prisma.assessmentQuestion.deleteMany({ where: { id: toId(req.params.qid), assessmentId: a.id } });
  res.json({ ok: true });
});
r.post('/assessments/:id/publish', async (req, res) => {
  const a = await draftOf(req.params.id);
  if ((await prisma.assessmentQuestion.count({ where: { assessmentId: a.id } })) < 1) throw bad('Add at least one question before publishing');
  await prisma.$transaction([
    prisma.assessment.updateMany({ where: { groupKey: a.groupKey, status: 'PUBLISHED' }, data: { status: 'ARCHIVED' } }),
    prisma.assessment.update({ where: { id: a.id }, data: { status: 'PUBLISHED' } })
  ]);
  await audit(req, 'assessment.publish', 'assessment', a.id, `${a.title} v${a.version}`);
  res.json({ ok: true });
});
r.post('/assessments/:id/new-version', async (req, res) => {
  const a = await prisma.assessment.findUnique({ where: { id: toId(req.params.id) }, include: { questions: true } });
  if (!a) throw notFound();
  if (a.status === 'DRAFT') throw bad('This version is already a draft');
  const latest = await prisma.assessment.findFirst({ where: { groupKey: a.groupKey }, orderBy: { version: 'desc' } });
  if (latest.status === 'DRAFT') throw conflict('A draft version already exists. Edit that one');
  const copy = await prisma.assessment.create({
    data: {
      groupKey: a.groupKey, version: latest.version + 1, title: a.title, description: a.description, specialization: a.specialization,
      durationMin: a.durationMin, attempts: a.attempts, passMark: a.passMark,
      questions: { create: a.questions.map((q) => ({ text: q.text, options: q.options, correctIndex: q.correctIndex, points: q.points })) }
    }
  });
  await audit(req, 'assessment.new_version', 'assessment', copy.id, `${a.title} v${copy.version}`);
  res.status(201).json({ assessment: copy });
});
r.post('/assessments/:id/archive', async (req, res) => {
  const a = await prisma.assessment.findUnique({ where: { id: toId(req.params.id) } });
  if (!a) throw notFound();
  await prisma.assessment.update({ where: { id: a.id }, data: { status: 'ARCHIVED' } });
  await audit(req, 'assessment.archive', 'assessment', a.id, a.title);
  res.json({ ok: true });
});

// ---------- Subscriptions, invoices, refunds ----------
r.get('/subscriptions', async (req, res) => {
  const [subs, invoices, refunds] = await Promise.all([
    prisma.subscription.findMany({ include: { company: { select: { id: true, name: true } }, plan: true }, orderBy: { id: 'desc' } }),
    prisma.invoice.findMany({ include: { company: { select: { name: true } }, refund: true }, orderBy: { createdAt: 'desc' }, take: 200 }),
    prisma.refundRequest.findMany({ include: { invoice: { include: { company: { select: { id: true, name: true } } } } }, orderBy: { createdAt: 'desc' } })
  ]);
  res.json({ subscriptions: subs, invoices, refunds });
});
r.post('/refunds/:id/:action', only(['approve', 'reject'], async (req, res) => {
  const rf = await prisma.refundRequest.findUnique({ where: { id: toId(req.params.id) }, include: { invoice: true } });
  if (!rf) throw notFound();
  if (rf.status !== 'PENDING') throw conflict('This refund was already decided');
  const approve = req.params.action === 'approve';
  await prisma.refundRequest.update({ where: { id: rf.id }, data: { status: approve ? 'APPROVED' : 'REJECTED' } });
  if (approve) {
    await prisma.invoice.update({ where: { id: rf.invoiceId }, data: { status: 'REFUNDED' } });
    if (rf.invoice.description.startsWith('Plan:')) await prisma.subscription.updateMany({ where: { companyId: rf.invoice.companyId }, data: { status: 'ENDED', endsAt: new Date() } });
    else if (rf.invoice.description.startsWith('Add-on:')) {
      const sub = await prisma.subscription.findUnique({ where: { companyId: rf.invoice.companyId } });
      const addon = await prisma.addon.findFirst({ where: { name: rf.invoice.description.replace(/^Add-on: /, '').replace(/, test payment$/, '') } });
      if (sub && addon?.kind === 'CREDITS') await prisma.subscription.update({ where: { id: sub.id }, data: { addonCredits: Math.max(0, sub.addonCredits - addon.credits) } });
    }
  }
  await audit(req, `refund.${req.params.action}`, 'invoice', rf.invoiceId, rf.invoice.description);
  await notify(await companyUserIds(rf.invoice.companyId), 'billing.refund', { title: `Refund ${approve ? 'approved' : 'rejected'}`, body: rf.invoice.description, link: '/company/plan' });
  res.json({ ok: true });
}));

// ---------- Trials ----------
r.get('/trials', async (req, res) => {
  const [offers, plans, companies] = await Promise.all([
    prisma.trialOffer.findMany({ include: { plan: true }, orderBy: { id: 'desc' } }),
    prisma.plan.findMany({ where: { status: 'ACTIVE' } }), prisma.company.findMany({ select: { id: true, name: true, trialUsed: true } })
  ]);
  const running = await prisma.subscription.findMany({ where: { isTrial: true, status: 'TRIAL' }, include: { company: { select: { id: true, name: true } }, plan: true } });
  res.json({ offers, plans, companies, running });
});
const offerSchema = z.object({ title: str(120).min(2, 'is required'), planId: z.coerce.number().int(), days: int.min(1).max(365), visible: z.boolean().default(true), registrationsOpen: z.boolean().default(true) });
r.post('/trials/offers', async (req, res) => {
  const d = parse(offerSchema, req.body);
  if (!(await prisma.plan.findFirst({ where: { id: d.planId, status: 'ACTIVE' } }))) throw bad('Choose an active plan');
  const offer = await prisma.trialOffer.create({ data: { ...d, isPublic: true } });
  await audit(req, 'trial.offer.create', 'trial', offer.id, offer.title);
  res.status(201).json({ offer });
});
r.put('/trials/offers/:id', async (req, res) => {
  const d = parse(z.object({ visible: z.boolean().optional(), registrationsOpen: z.boolean().optional() }), req.body);
  const offer = await prisma.trialOffer.update({ where: { id: toId(req.params.id) }, data: d });
  await audit(req, 'trial.offer.update', 'trial', offer.id, JSON.stringify(d));
  res.json({ offer });
});
r.post('/trials/grant', async (req, res) => {
  const s = await getSettings();
  if (!s.adminGrants) throw forbidden('Private trial grants are switched off in Settings');
  const d = parse(z.object({ companyId: z.coerce.number().int(), planId: z.coerce.number().int(), days: int.min(1).max(365) }), req.body);
  const company = await prisma.company.findUnique({ where: { id: d.companyId } });
  if (!company) throw notFound('Company not found');
  if (!(await prisma.plan.findFirst({ where: { id: d.planId, status: 'ACTIVE' } }))) throw bad('Choose an active plan');
  const data = { planId: d.planId, status: 'TRIAL', isTrial: true, startedAt: new Date(), endsAt: new Date(Date.now() + d.days * 86400000), cvUnlocksUsed: 0 };
  const sub = await prisma.subscription.findUnique({ where: { companyId: company.id } });
  if (sub) await prisma.subscription.update({ where: { id: sub.id }, data }); else await prisma.subscription.create({ data: { companyId: company.id, ...data } });
  await prisma.company.update({ where: { id: company.id }, data: { trialUsed: true } });
  await audit(req, 'trial.grant', 'company', company.id, `${company.name}: ${d.days} days`);
  res.json({ ok: true });
});
r.post('/trials/:companyId/end', async (req, res) => {
  const sub = await prisma.subscription.findUnique({ where: { companyId: toId(req.params.companyId) } });
  if (!sub || !sub.isTrial) throw notFound('No running trial for this company');
  await prisma.subscription.update({ where: { id: sub.id }, data: { status: 'ENDED', endsAt: new Date() } });
  await audit(req, 'trial.end', 'company', sub.companyId);
  res.json({ ok: true });
});

// ---------- Add-ons ----------
const addonSchema = z.object({ name: str(100).min(2, 'is required'), kind: z.enum(['CREDITS', 'FEATURE']), credits: int, priceCents: int, active: z.boolean().default(true) });
r.get('/addons', async (req, res) => res.json({ addons: await prisma.addon.findMany({ orderBy: { id: 'asc' } }) }));
r.post('/addons', async (req, res) => {
  const addon = await prisma.addon.create({ data: parse(addonSchema, req.body) });
  await audit(req, 'addon.create', 'addon', addon.id, addon.name);
  res.status(201).json({ addon });
});
r.delete('/addons/:id', async (req, res) => {
  await prisma.addon.delete({ where: { id: toId(req.params.id) } });
  await audit(req, 'addon.delete', 'addon', req.params.id);
  res.json({ ok: true });
});

// ---------- Store integration (staging only; secrets are never returned) ----------
r.get('/store', async (req, res) => {
  const s = await getSettings();
  const secret = await prisma.setting.findUnique({ where: { key: 'storeSecret' } });
  res.json({ url: s.storeUrl, hasSecret: !!secret, state: s.storeUrl ? 'configured (not tested)' : 'not connected' });
});
r.put('/store', async (req, res) => {
  const d = parse(z.object({ url: z.union([z.literal(''), z.url('must be a full address such as https://staging.example.com')]), secret: str(200).optional() }), req.body);
  if (d.url) {
    const host = new URL(d.url).hostname.toLowerCase();
    const isLiveStore = host === 'pharmacores.com' || host === 'www.pharmacores.com';
    const isLocal = ['localhost', '127.0.0.1'].includes(host) || host.startsWith('staging.');
    if (process.env.NODE_ENV === 'production' ? false : (isLiveStore || !isLocal)) throw bad('Only staging or local store addresses are accepted outside production. The live store is refused');
  }
  await setSettings({ storeUrl: d.url });
  if (d.secret) await prisma.setting.upsert({ where: { key: 'storeSecret' }, update: { value: JSON.stringify(d.secret) }, create: { key: 'storeSecret', value: JSON.stringify(d.secret) } });
  await audit(req, 'store.update', 'store', null, d.url);
  res.json({ ok: true });
});
r.post('/store/test', async (req, res) => {
  const s = await getSettings();
  if (!s.storeUrl) throw bad('Enter the store address first');
  res.json({ ok: false, message: 'The store bridge add-on is not installed in this version, so the connection cannot be tested yet.' });
});

export default r;
