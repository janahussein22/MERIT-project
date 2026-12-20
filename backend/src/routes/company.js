import { Router } from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import { z } from 'zod';
import prisma from '../lib/prisma.js';
import { parse, bad, conflict, notFound, forbidden, toId, unjson } from '../lib/http.js';
import { auth, roles, companyCtx, perm } from '../middleware/auth.js';
import { rolePerms } from '../lib/perms.js';
import { notify, sendEmail } from '../lib/notify.js';
import { getSettings } from '../lib/settings.js';
import { entitlements, usage } from '../lib/entitlements.js';
import { logoUpload, sniffOk, removeFile } from '../lib/upload.js';

const r = Router();
r.use(auth, roles('COMPANY'), companyCtx);

const FRONT = process.env.FRONTEND_URL?.split(',')[0] || 'http://localhost:5500';
const str = (max) => z.string().trim().max(max, 'is too long');
const nint = z.preprocess((v) => (v === '' || v == null ? null : v), z.coerce.number().int('must be a whole number').min(0, 'cannot be negative').nullable());
const optDate = z.preprocess((v) => (v === '' || v == null ? null : (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? dateOnly(v, true) : v)), z.coerce.date({ message: 'is not a valid date' }).nullable());
const cid = (req) => req.company.id;
const JOB_STATUSES = ['DRAFT', 'PENDING_REVIEW', 'PUBLISHED', 'REJECTED', 'CLOSED'];
const APP_STAGES = ['APPLIED', 'SHORTLISTED', 'INTERVIEW', 'OFFER', 'HIRED', 'REJECTED', 'WITHDRAWN'];
const IV_STATUSES = ['SCHEDULED', 'CANCELLED', 'COMPLETED'];
const dateOnly = (value, end = false) => {
  const text = String(value);
  const date = new Date(text + (end ? 'T23:59:59.999Z' : 'T00:00:00.000Z'));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== text) throw bad('Choose a valid date (YYYY-MM-DD)');
  return date;
};

// ---------- Company profile ----------
r.get('/profile', async (req, res) => {
  res.json({ company: req.company, member: { isOwner: req.member.isOwner, role: req.member.role.name, billingAccess: req.canBill, permissions: [...req.perms] } });
});

r.put('/profile', perm('company.manage'), async (req, res) => {
  const d = parse(z.object({
    name: str(150).min(2, 'is required'),
    description: str(5000).optional(),
    website: z.union([z.literal(''), z.url('must be a full address such as https://example.com').refine((u) => /^https?:\/\//i.test(u), 'must start with http:// or https://')]).optional(),
    location: str(120).optional()
  }), req.body);
  res.json({ company: await prisma.company.update({ where: { id: cid(req) }, data: d }) });
});

r.post('/logo', perm('company.manage'), logoUpload, async (req, res) => {
  if (!req.file) throw bad('Choose an image');
  if (!sniffOk(req.file.path, path.extname(req.file.originalname).toLowerCase())) { removeFile(req.file.path); throw bad('The file content does not match its type'); }
  if (req.company.logoUrl?.startsWith('/uploads/logos/')) removeFile(path.join(path.dirname(req.file.path), path.basename(req.company.logoUrl)));
  const company = await prisma.company.update({ where: { id: cid(req) }, data: { logoUrl: `/uploads/logos/${req.file.filename}` } });
  res.json({ company });
});

// ---------- Dashboard ----------
r.get('/dashboard', async (req, res) => {
  const companyId = cid(req);
  const out = { verification: req.company.verification };
  const [jobs, ent, use] = await Promise.all([
    prisma.job.groupBy({ by: ['status'], where: { companyId }, _count: true }),
    entitlements(companyId), usage(companyId)
  ]);
  out.jobs = Object.fromEntries(jobs.map((j) => [j.status, j._count]));
  out.plan = { name: ent.plan?.name || 'No package', isTrial: ent.isTrial, endsAt: ent.endsAt, liveJobs: `${use.liveJobs}/${ent.liveJobs}`, seats: `${use.seats}/${ent.seats}` };
  if (req.perms.has('applications.view')) {
    out.applicants = await prisma.application.count({ where: { job: { companyId } } });
    out.newApplicants = await prisma.application.count({ where: { job: { companyId }, stage: 'APPLIED' } });
    const [stages, recent] = await Promise.all([
      prisma.application.groupBy({ by: ['stage'], where: { job: { companyId } }, _count: true }),
      prisma.application.findMany({ where: { job: { companyId } }, orderBy: { appliedAt: 'desc' }, take: 5,
        include: { candidate: { select: { name: true } }, job: { select: { title: true } } } })
    ]);
    out.byStage = Object.fromEntries(stages.map((a) => [a.stage, a._count]));
    out.recentApplicants = recent.map((a) => ({ id: a.id, name: a.candidate.name, job: a.job.title, stage: a.stage, appliedAt: a.appliedAt }));
    const upcoming = await prisma.interview.findMany({
      where: { status: 'SCHEDULED', scheduledAt: { gt: new Date() }, application: { job: { companyId } } },
      include: { application: { include: { candidate: { select: { name: true } }, job: { select: { title: true } } } } },
      orderBy: { scheduledAt: 'asc' }, take: 5
    });
    out.interviews = upcoming.map((i) => ({ id: i.id, applicationId: i.applicationId, candidate: i.application.candidate.name, job: i.application.job.title, scheduledAt: i.scheduledAt, mode: i.mode }));
  }
  res.json(out);
});

// ---------- Jobs ----------
const jobSchema = z.object({
  title: str(150).min(3, 'must be at least 3 characters'),
  description: str(10000).min(10, 'must be at least 10 characters'),
  requirements: str(5000).optional(),
  specialization: str(120).optional(),
  location: str(120).optional(),
  type: z.enum(['FULL_TIME', 'PART_TIME', 'INTERNSHIP', 'CONTRACT']).default('FULL_TIME'),
  workMode: z.enum(['ONSITE', 'REMOTE', 'HYBRID']).default('ONSITE'),
  salaryMin: nint.optional(), salaryMax: nint.optional(),
  closingDate: optDate.optional(),
  skills: z.array(z.string().trim().min(1).max(60)).max(30, 'Up to 30 skills').default([])
}).refine((v) => v.salaryMin == null || v.salaryMax == null || v.salaryMax >= v.salaryMin, { message: 'Maximum salary cannot be below the minimum', path: ['salaryMax'] });

async function skillRows(names) {
  const rows = [];
  for (const name of [...new Map(names.map((n) => [n.toLowerCase(), n])).values()]) {
    rows.push((await prisma.skill.findFirst({ where: { name } })) || (await prisma.skill.create({ data: { name } })));
  }
  return rows;
}

async function myJob(req, id, include) {
  const job = await prisma.job.findFirst({ where: { id: toId(id), companyId: cid(req) }, include });
  if (!job) throw notFound();
  return job;
}

r.get('/jobs', async (req, res) => {
  const where = { companyId: cid(req) };
  const status = String(req.query.status || '');
  const q = String(req.query.q || '').trim().slice(0, 150);
  const type = String(req.query.type || '');
  const workMode = String(req.query.workMode || '');
  const deadline = String(req.query.deadline || '');
  const sort = String(req.query.sort || 'newest');
  if (status) { if (!JOB_STATUSES.includes(status)) throw bad('Invalid job status'); where.status = status; }
  if (type) {
    if (!['FULL_TIME', 'PART_TIME', 'INTERNSHIP', 'CONTRACT'].includes(type)) throw bad('Invalid job type');
    where.type = type;
  }
  if (workMode) {
    if (!['ONSITE', 'REMOTE', 'HYBRID'].includes(workMode)) throw bad('Invalid work mode');
    where.workMode = workMode;
  }
  if (deadline) {
    const now = new Date();
    if (deadline === 'soon') {
      // Keep any explicit status filter; non-published jobs must not appear here.
      where.AND = [{ status: 'PUBLISHED', closingDate: { gte: now, lte: new Date(now.getTime() + 7 * 86400000) } }];
    } else if (deadline === 'past') where.closingDate = { lt: now };
    else if (deadline === 'none') where.closingDate = null;
    else throw bad('Invalid deadline filter');
  }
  if (q) where.OR = ['title', 'location', 'specialization'].map((key) => ({ [key]: { contains: q } }));
  const orders = {
    newest: [{ createdAt: 'desc' }, { id: 'desc' }],
    oldest: [{ createdAt: 'asc' }, { id: 'asc' }],
    applicants: [{ applications: { _count: 'desc' } }, { createdAt: 'desc' }, { id: 'desc' }],
    deadline: [{ closingDate: { sort: 'asc', nulls: 'last' } }, { id: 'asc' }]
  };
  if (!Object.hasOwn(orders, sort)) throw bad('Invalid job sort option');
  const jobs = await prisma.job.findMany({ where, orderBy: orders[sort], include: { _count: { select: { applications: true } } } });
  res.json({ jobs });
});

r.get('/jobs/:id', async (req, res) => {
  res.json({ job: await myJob(req, req.params.id, { skills: { include: { skill: true } } }) });
});

r.post('/jobs', perm('jobs.manage'), async (req, res) => {
  const { skills, ...d } = parse(jobSchema, req.body);
  const rows = await skillRows(skills);
  const job = await prisma.job.create({ data: { ...d, companyId: cid(req), skills: { create: rows.map((s) => ({ skillId: s.id })) } } });
  res.status(201).json({ job });
});

r.put('/jobs/:id', perm('jobs.manage'), async (req, res) => {
  const job = await myJob(req, req.params.id);
  const { skills, ...d } = parse(jobSchema, req.body);
  const rows = await skillRows(skills);
  await prisma.$transaction([
    prisma.jobSkill.deleteMany({ where: { jobId: job.id } }),
    prisma.job.update({ where: { id: job.id }, data: { ...d, skills: { create: rows.map((s) => ({ skillId: s.id })) } } })
  ]);
  res.json({ job: await prisma.job.findUnique({ where: { id: job.id } }) });
});

// Copy only job content and skills. Applications, publication and approval are never copied.
r.post('/jobs/:id/duplicate', perm('jobs.manage'), async (req, res) => {
  const j = await myJob(req, req.params.id, { skills: true });
  const { description, requirements, specialization, location, type, workMode, salaryMin, salaryMax } = j;
  const job = await prisma.job.create({ data: {
    companyId: cid(req), title: j.title.slice(0, 143) + ' (copy)', description, requirements, specialization,
    location, type, workMode, salaryMin, salaryMax, status: 'DRAFT',
    skills: { create: j.skills.map(({ skillId, required }) => ({ skillId, required })) }
  } });
  res.status(201).json({ job });
});

// Publish (also used to reopen a closed job)
r.post('/jobs/:id/publish', perm('jobs.manage'), async (req, res) => {
  const job = await myJob(req, req.params.id);
  if (['PUBLISHED', 'PENDING_REVIEW'].includes(job.status)) throw bad('This job is already live or waiting for review');
  if (req.company.verification !== 'VERIFIED') {
    throw bad(`Your company must be verified by an administrator before jobs can be published (current status: ${req.company.verification.toLowerCase()}).`);
  }
  if (job.closingDate && job.closingDate < new Date()) throw bad('The closing date has passed. Edit the job and set a new closing date first');
  const [ent, use, s] = await Promise.all([entitlements(cid(req)), usage(cid(req)), getSettings()]);
  if (use.liveJobs >= ent.liveJobs) throw bad(`Your ${ent.plan ? `"${ent.plan.name}" package` : 'current access'} allows ${ent.liveJobs} live job(s) and you already have ${use.liveJobs}. Close a job or upgrade your plan.`);
  const status = s.jobReview ? 'PENDING_REVIEW' : 'PUBLISHED';
  const updated = await prisma.job.update({ where: { id: job.id }, data: { status, rejectionReason: null, publishedAt: status === 'PUBLISHED' ? new Date() : job.publishedAt } });
  res.json({ job: updated, message: status === 'PENDING_REVIEW' ? 'Your job was sent for admin approval' : 'Your job is live' });
});

r.post('/jobs/:id/close', perm('jobs.manage'), async (req, res) => {
  const job = await myJob(req, req.params.id);
  if (!['PUBLISHED', 'PENDING_REVIEW'].includes(job.status)) throw bad('Only a live or pending-review job can be closed');
  res.json({ job: await prisma.job.update({ where: { id: job.id }, data: { status: 'CLOSED' } }) });
});

r.delete('/jobs/:id', perm('jobs.manage'), async (req, res) => {
  const job = await myJob(req, req.params.id, { _count: { select: { applications: true } } });
  if (job.status !== 'DRAFT' || job._count.applications) throw bad('Only drafts without applications can be deleted. Close a live job instead');
  await prisma.job.delete({ where: { id: job.id } });
  res.json({ ok: true });
});

// ---------- Applications ----------
async function myApp(req, id, include) {
  const a = await prisma.application.findFirst({ where: { id: toId(id), job: { companyId: cid(req) } }, include });
  if (!a) throw notFound();
  return a;
}

r.get('/applications', perm('applications.view'), async (req, res) => {
  const where = { job: { companyId: cid(req) } };
  if (req.query.jobId) where.jobId = toId(req.query.jobId);
  if (req.query.stage) {
    const stage = String(req.query.stage);
    if (!APP_STAGES.includes(stage)) throw bad('Invalid application stage');
    where.stage = stage;
  }
  const q = String(req.query.q || '').trim().slice(0, 150);
  if (q) where.OR = [{ candidate: { name: { contains: q } } }, { job: { title: { contains: q } } }];
  if (req.query.minMatch != null && req.query.minMatch !== '') {
    const score = Number(req.query.minMatch);
    if (!Number.isInteger(score) || score < 0 || score > 100) throw bad('Minimum match must be 0–100');
    where.aiAnalysis = { is: { score: { gte: score } } };
  }
  const sort = String(req.query.sort || 'newest');
  if (!['newest', 'oldest', 'match'].includes(sort)) throw bad('Invalid sort option');
  const applications = await prisma.application.findMany({
    where, orderBy: sort === 'match' ? [{ aiAnalysis: { score: 'desc' } }, { appliedAt: 'desc' }] : { appliedAt: sort === 'oldest' ? 'asc' : 'desc' },
    include: { candidate: { select: { id: true, name: true } }, job: { select: { id: true, title: true } }, aiAnalysis: { select: { score: true } } }
  });
  res.json({ applications });
});

r.get('/applications/compare', perm('applications.manage'), async (req, res) => {
  const ids = [...new Set(String(req.query.ids || '').split(',').map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 4);
  if (ids.length < 2) throw bad('Select at least two applicants to compare');
  const apps = await prisma.application.findMany({
    where: { id: { in: ids }, job: { companyId: cid(req) } },
    include: {
      candidate: { select: { name: true, candidate: { include: { skills: { include: { skill: true } }, experiences: true, educations: true } } } },
      job: { select: { title: true } }, aiAnalysis: true
    }
  });
  if (apps.length !== ids.length) throw notFound('One or more applicants were not found');
  res.json({
    applicants: apps.map((a) => ({
      id: a.id, name: a.candidate.name, job: a.job.title, stage: a.stage,
      headline: a.candidate.candidate?.headline, location: a.candidate.candidate?.location,
      skills: a.candidate.candidate?.skills.map((s) => s.skill.name) || [],
      experiences: a.candidate.candidate?.experiences.length || 0, educations: a.candidate.candidate?.educations.length || 0,
      match: a.aiAnalysis?.score ?? null, missing: unjson(a.aiAnalysis?.missingSkills)
    }))
  });
});

r.get('/applications/:id', perm('applications.view'), async (req, res) => {
  const a = await myApp(req, req.params.id, {
    candidate: { select: { id: true, name: true, email: true, candidate: { include: { skills: { include: { skill: true } }, educations: true, experiences: true, certifications: true } } } },
    job: { select: { id: true, title: true } },
    document: { select: { id: true, name: true } },
    events: { orderBy: { createdAt: 'asc' } },
    notes: { where: { companyId: cid(req) }, orderBy: { createdAt: 'desc' } },
    interviews: { orderBy: { scheduledAt: 'desc' } },
    assignments: { where: { companyId: cid(req) }, include: { assessment: { select: { id: true, title: true, passMark: true } }, attempts: { select: { id: true, status: true, score: true, finishedAt: true } } } },
    aiAnalysis: true
  });
  if (a.aiAnalysis) a.aiAnalysis = { ...a.aiAnalysis, matchingSkills: unjson(a.aiAnalysis.matchingSkills), missingSkills: unjson(a.aiAnalysis.missingSkills) };
  res.json({ application: a });
});

r.post('/applications/:id/notes', perm('applications.manage'), async (req, res) => {
  const { text } = parse(z.object({ text: str(2000).min(1, 'is required') }), req.body);
  const a = await myApp(req, req.params.id);
  const note = await prisma.applicationNote.create({ data: { applicationId: a.id, companyId: cid(req), authorId: req.user.id, authorName: req.user.name, text } });
  res.status(201).json({ note });
});

const STAGE_LABEL = { SHORTLISTED: 'Shortlisted', INTERVIEW: 'Interview', OFFER: 'Offer', HIRED: 'Hired', REJECTED: 'Not selected' };
r.put('/applications/:id/stage', perm('applications.manage'), async (req, res) => {
  const { stage, note } = parse(z.object({ stage: z.enum(['SHORTLISTED', 'INTERVIEW', 'OFFER', 'HIRED', 'REJECTED']), note: str(500).optional() }), req.body);
  const a = await myApp(req, req.params.id, { job: true });
  if (a.stage === 'WITHDRAWN') throw bad('The candidate withdrew this application');
  if (a.stage === stage) throw bad('The applicant is already in this stage');
  await prisma.$transaction(async (tx) => {
    const result = await tx.application.updateMany({ where: { id: a.id, stage: a.stage }, data: { stage } });
    if (result.count !== 1) throw conflict('The application changed. Refresh and try again');
    await tx.applicationEvent.create({ data: { applicationId: a.id, stage, actorId: req.user.id, note: note || null } });
    if (stage === 'REJECTED') await tx.interview.updateMany({ where: { applicationId: a.id, status: 'SCHEDULED' }, data: { status: 'CANCELLED' } });
  });
  await notify([a.candidateId], 'application.stage', { title: `Update on "${a.job.title}"`, body: `Your application status is now: ${STAGE_LABEL[stage]}.`, link: `/candidate/application/${a.id}` });
  res.json({ ok: true, stage });
});

// ---------- Interviews ----------
const ivSchema = z.object({
  scheduledAt: z.coerce.date({ message: 'is not a valid date and time' }).refine((d) => d > new Date(), 'must be in the future'),
  mode: z.enum(['ONLINE', 'ONSITE', 'PHONE']).default('ONLINE'),
  link: str(500).optional()
});

async function myInterview(req, id) {
  const iv = await prisma.interview.findFirst({ where: { id: toId(id), application: { job: { companyId: cid(req) } } }, include: { application: { include: { job: true } } } });
  if (!iv) throw notFound();
  return iv;
}

r.get('/interviews', perm('applications.view', 'interviews.manage'), async (req, res) => {
  const where = { application: { job: { companyId: cid(req) } } };
  const status = String(req.query.status || '');
  const mode = String(req.query.mode || '');
  if (status) { if (!IV_STATUSES.includes(status)) throw bad('Invalid interview status'); where.status = status; }
  if (mode) { if (!['ONLINE', 'ONSITE', 'PHONE'].includes(mode)) throw bad('Invalid interview mode'); where.mode = mode; }
  const period = String(req.query.period || 'all');
  if (!['all', 'upcoming', 'past'].includes(period)) throw bad('Invalid interview period');
  if (period === 'upcoming') { where.scheduledAt = { gte: new Date() }; if (!status) where.status = 'SCHEDULED'; }
  if (period === 'past') where.scheduledAt = { lt: new Date() };
  const list = await prisma.interview.findMany({
    where, orderBy: { scheduledAt: period === 'upcoming' ? 'asc' : 'desc' }, take: 200,
    include: { application: { include: { candidate: { select: { name: true } }, job: { select: { title: true } } } } }
  });
  res.json({ interviews: list.map((i) => ({ ...i, candidate: i.application.candidate.name, job: i.application.job.title, application: undefined })) });
});

r.post('/applications/:id/interviews', perm('interviews.manage'), async (req, res) => {
  const d = parse(ivSchema, req.body);
  const a = await myApp(req, req.params.id, { job: true });
  if (['WITHDRAWN', 'REJECTED'].includes(a.stage)) throw bad('You cannot schedule an interview for this applicant');
  if (await prisma.interview.findFirst({ where: { applicationId: a.id, scheduledAt: d.scheduledAt, status: 'SCHEDULED' } })) throw conflict('This applicant already has an interview at this time');
  const interview = await prisma.interview.create({ data: { ...d, applicationId: a.id } });
  await notify([a.candidateId], 'interview.scheduled', { title: `Interview invitation: ${a.job.title}`, body: `${d.scheduledAt.toLocaleString()} (${d.mode.toLowerCase()})${d.link ? ` - ${d.link}` : ''}`, link: `/candidate/application/${a.id}` });
  res.status(201).json({ interview });
});

r.put('/interviews/:id', perm('interviews.manage'), async (req, res) => {
  const d = parse(ivSchema, req.body);
  const iv = await myInterview(req, req.params.id);
  if (iv.status !== 'SCHEDULED') throw bad('Only a scheduled interview can be changed');
  if (['WITHDRAWN', 'REJECTED'].includes(iv.application.stage)) throw bad('You cannot reschedule an interview for this applicant');
  if (await prisma.interview.findFirst({ where: { id: { not: iv.id }, applicationId: iv.applicationId, scheduledAt: d.scheduledAt, status: 'SCHEDULED' } })) throw conflict('This applicant already has an interview at this time');
  const interview = await prisma.interview.update({ where: { id: iv.id }, data: { ...d, reminded: false } });
  await notify([iv.application.candidateId], 'interview.changed', { title: `Interview rescheduled: ${iv.application.job.title}`, body: `New time: ${d.scheduledAt.toLocaleString()} (${d.mode.toLowerCase()})`, link: `/candidate/application/${iv.applicationId}` });
  res.json({ interview });
});

r.post('/interviews/:id/cancel', perm('interviews.manage'), async (req, res) => {
  const iv = await myInterview(req, req.params.id);
  if (iv.status !== 'SCHEDULED') throw bad('Only a scheduled interview can be cancelled');
  await prisma.interview.update({ where: { id: iv.id }, data: { status: 'CANCELLED' } });
  await notify([iv.application.candidateId], 'interview.changed', { title: `Interview cancelled: ${iv.application.job.title}`, link: `/candidate/application/${iv.applicationId}` });
  res.json({ ok: true });
});

r.put('/interviews/:id/report', perm('interviews.manage'), async (req, res) => {
  const { report, finalize } = parse(z.object({ report: str(10000).min(1, 'is required'), finalize: z.boolean().default(false) }), req.body);
  const iv = await myInterview(req, req.params.id);
  if (iv.status === 'CANCELLED') throw bad('A cancelled interview has no report');
  if (iv.reportFinal) throw conflict('This report is final and read-only');
  const interview = await prisma.interview.update({
    where: { id: iv.id },
    data: { report, reportFinal: finalize, status: finalize ? 'COMPLETED' : iv.status }
  });
  res.json({ interview });
});

// ---------- Assessments ----------
r.get('/assessments', perm('assessments.manage', 'applications.view'), async (req, res) => {
  const assessments = await prisma.assessment.findMany({
    where: { status: 'PUBLISHED' }, orderBy: { title: 'asc' },
    select: { id: true, title: true, description: true, specialization: true, durationMin: true, attempts: true, passMark: true, version: true }
  });
  res.json({ assessments });
});

r.post('/applications/:id/assessments', perm('assessments.manage'), async (req, res) => {
  const { assessmentId } = parse(z.object({ assessmentId: z.coerce.number().int() }), req.body);
  const a = await myApp(req, req.params.id, { job: true });
  if (a.stage === 'WITHDRAWN') throw bad('The candidate withdrew this application');
  const asm = await prisma.assessment.findFirst({ where: { id: assessmentId, status: 'PUBLISHED' } });
  if (!asm) throw notFound('Assessment not found');
  if (await prisma.assessmentAssignment.findFirst({ where: { assessmentId, applicationId: a.id } })) throw conflict('This assessment is already assigned to the applicant');
  const assignment = await prisma.assessmentAssignment.create({ data: { assessmentId, companyId: cid(req), applicationId: a.id, candidateId: a.candidateId } });
  await notify([a.candidateId], 'assessment.assigned', { title: `Assessment assigned: ${asm.title}`, body: `For your application to ${a.job.title}. Duration: ${asm.durationMin} minutes.`, link: '/candidate/assessments' });
  res.status(201).json({ assignment });
});

// ---------- Talent search & CV unlock ----------
r.get('/talent', perm('talent.view'), async (req, res) => {
  const s = await getSettings();
  if (!s.talentSearch) return res.json({ enabled: false, message: 'Talent search is not switched on yet. The platform owner must approve the candidate-visibility policy first.' });
  const q = String(req.query.q || '').trim();
  const where = { searchable: true, user: { status: 'ACTIVE' } };
  if (req.query.specialization) where.specialization = String(req.query.specialization);
  if (q) where.OR = [{ headline: { contains: q } }, { bio: { contains: q } }, { skills: { some: { skill: { name: { contains: q } } } } }];
  const [profiles, unlocks, ent] = await Promise.all([
    prisma.candidateProfile.findMany({
      where, take: 60,
      include: { user: { select: { name: true, email: true } }, skills: { include: { skill: true } }, experiences: { select: { id: true } }, documents: { select: { id: true, name: true } } }
    }),
    prisma.cvUnlock.findMany({ where: { companyId: cid(req) } }), entitlements(cid(req))
  ]);
  const unlocked = new Set(unlocks.map((u) => u.profileId));
  res.json({
    enabled: true, cvUnlockEnabled: s.cvUnlock,
    credits: Math.max(0, ent.cvUnlocks - ent.cvUnlocksUsed) + ent.addonCredits,
    candidates: profiles.map((p) => {
      const open = unlocked.has(p.id) && p.allowCvUnlock;
      return {
        id: p.id, headline: p.headline, location: p.location, specialization: p.specialization,
        skills: p.skills.map((x) => x.skill.name), experiences: p.experiences.length,
        canUnlock: p.allowCvUnlock, unlocked: open,
        ...(open ? { name: p.user.name, email: p.user.email, phone: p.phone, documents: p.documents } : {})
      };
    })
  });
});

r.post('/talent/:id/unlock', perm('talent.view'), async (req, res) => {
  const s = await getSettings();
  if (!s.talentSearch || !s.cvUnlock) throw forbidden('CV unlock is not switched on yet');
  const p = await prisma.candidateProfile.findFirst({ where: { id: toId(req.params.id), searchable: true, user: { status: 'ACTIVE' } } });
  if (!p) throw notFound();
  if (!p.allowCvUnlock) throw forbidden('This candidate does not allow CV unlock');
  if (await prisma.cvUnlock.findUnique({ where: { companyId_profileId: { companyId: cid(req), profileId: p.id } } })) return res.json({ ok: true, already: true });
  const ent = await entitlements(cid(req));
  const sub = ent.subscription;
  if (ent.cvUnlocks - ent.cvUnlocksUsed > 0 && sub) await prisma.subscription.update({ where: { id: sub.id }, data: { cvUnlocksUsed: { increment: 1 } } });
  else if (ent.addonCredits > 0 && sub) await prisma.subscription.update({ where: { id: sub.id }, data: { addonCredits: { decrement: 1 } } });
  else throw bad('No CV unlock credits left. Upgrade your plan or buy an add-on');
  await prisma.cvUnlock.create({ data: { companyId: cid(req), profileId: p.id } });
  res.status(201).json({ ok: true });
});

// ---------- Analytics ----------
// Use UTC buckets, with at most 30 chart points even for long date ranges.
// Individual timestamps are grouped by Prisma; no candidate details leave the API.
function analyticsTrend(from, to, applicationTimes, interviewTimes) {
  const dayMs = 86400000;
  const days = Math.floor((to.getTime() - from.getTime()) / dayMs) + 1;
  const bucketDays = Math.max(1, Math.ceil(days / 30));
  const width = bucketDays * dayMs;
  const trend = Array.from({ length: Math.ceil(days / bucketDays) }, (_, i) => ({
    start: new Date(from.getTime() + i * width).toISOString().slice(0, 10),
    end: new Date(Math.min(to.getTime(), from.getTime() + (i + 1) * width - 1)).toISOString().slice(0, 10),
    applications: 0, interviews: 0
  }));
  for (const [groups, field, metric] of [
    [applicationTimes, 'appliedAt', 'applications'],
    [interviewTimes, 'createdAt', 'interviews']
  ]) {
    for (const row of groups) {
      const index = Math.floor((row[field].getTime() - from.getTime()) / width);
      if (trend[index]) trend[index][metric] += row._count;
    }
  }
  return { trend, bucketDays };
}

r.get('/analytics', perm('analytics.view'), async (req, res) => {
  const today = new Date().toISOString().slice(0, 10);
  const to = dateOnly(req.query.to || today, true);
  const from = dateOnly(req.query.from || new Date(to.getTime() - 29 * 86400000).toISOString().slice(0, 10));
  if (from > to) throw bad('Choose a valid period');
  const where = { job: { companyId: cid(req) }, appliedAt: { gte: from, lte: to } };
  const [byStage, perJob, avg, applicationTimes, interviewTimes] = await Promise.all([
    prisma.application.groupBy({ by: ['stage'], where, _count: true }),
    prisma.application.groupBy({ by: ['jobId'], where, _count: true }),
    prisma.aIAnalysis.aggregate({ where: { application: where }, _avg: { score: true } }),
    prisma.application.groupBy({ by: ['appliedAt'], where, _count: true }),
    prisma.interview.groupBy({ by: ['createdAt'], where: { createdAt: { gte: from, lte: to }, application: { job: { companyId: cid(req) } } }, _count: true })
  ]);
  const { trend, bucketDays } = analyticsTrend(from, to, applicationTimes, interviewTimes);
  // Derive totals from the same buckets so the chart always reconciles.
  const apps = trend.reduce((n, row) => n + row.applications, 0);
  const interviews = trend.reduce((n, row) => n + row.interviews, 0);
  const jobs = await prisma.job.findMany({ where: { id: { in: perJob.map((p) => p.jobId) } }, select: { id: true, title: true } });
  res.json({
    from, to, applications: apps, interviews, trend, bucketDays,
    averageMatch: avg._avg.score != null ? Math.round(avg._avg.score) : null,
    byStage: Object.fromEntries(byStage.map((s) => [s.stage, s._count])),
    perJob: perJob.map((p) => ({ id: p.jobId, title: jobs.find((j) => j.id === p.jobId)?.title || '(deleted)', count: p._count })).sort((a, b) => b.count - a.count)
  });
});

// ---------- Team ----------
r.get('/team', perm('team.manage'), async (req, res) => {
  const [members, invitations, rolesList, ent, use] = await Promise.all([
    prisma.companyMember.findMany({ where: { companyId: cid(req) }, include: { user: { select: { id: true, name: true, email: true } }, role: true }, orderBy: { id: 'asc' } }),
    prisma.invitation.findMany({ where: { companyId: cid(req), status: 'PENDING', expiresAt: { gt: new Date() } }, include: { role: true } }),
    prisma.companyRole.findMany({ orderBy: { id: 'asc' } }), entitlements(cid(req)), usage(cid(req))
  ]);
  res.json({
    members: members.map((m) => ({ id: m.id, name: m.user.name, email: m.user.email, role: m.role.name, roleId: m.roleId, isOwner: m.isOwner, billingAccess: m.isOwner || m.billingAccess })),
    invitations: invitations.map((i) => ({ id: i.id, email: i.email, role: i.role.name, expiresAt: i.expiresAt, link: `${FRONT}/#/accept/${i.token}` })),
    roles: rolesList.filter((x) => !(x.isSystem && x.name === 'Owner')).map((x) => ({ id: x.id, name: x.name, permissions: rolePerms(x) })),
    seats: { used: use.seats, limit: ent.seats }, isOwner: req.member.isOwner
  });
});

r.post('/invitations', perm('team.manage'), async (req, res) => {
  const d = parse(z.object({ email: z.email('is not a valid email').transform((s) => s.toLowerCase()), roleId: z.coerce.number().int() }), req.body);
  const role = await prisma.companyRole.findUnique({ where: { id: d.roleId } });
  if (!role || (role.isSystem && role.name === 'Owner')) throw bad('Choose a valid role');
  const [ent, use] = await Promise.all([entitlements(cid(req)), usage(cid(req))]);
  if (use.seats >= ent.seats) throw bad(`Your seat limit (${ent.seats}) is reached. Remove a member or upgrade your plan`);
  const existing = await prisma.user.findUnique({ where: { email: d.email }, include: { membership: true } });
  if (existing?.membership) throw conflict('This person already belongs to a company');
  if (await prisma.invitation.findFirst({ where: { companyId: cid(req), email: d.email, status: 'PENDING', expiresAt: { gt: new Date() } } })) throw conflict('An invitation is already pending for this email');
  const token = crypto.randomBytes(24).toString('hex');
  const invitation = await prisma.invitation.create({ data: { companyId: cid(req), email: d.email, roleId: role.id, token, expiresAt: new Date(Date.now() + 7 * 86400000) } });
  const link = `${FRONT}/#/accept/${token}`;
  await sendEmail(d.email, `You are invited to join ${req.company.name} on MERIT`, `${req.user.name} invited you as ${role.name}.\n\nAccept the invitation: ${link}\n\nThe link works for 7 days.`);
  res.status(201).json({ invitation: { id: invitation.id, email: d.email, role: role.name, link } });
});

r.delete('/invitations/:id', perm('team.manage'), async (req, res) => {
  await prisma.invitation.updateMany({ where: { id: toId(req.params.id), companyId: cid(req), status: 'PENDING' }, data: { status: 'REVOKED' } });
  res.json({ ok: true });
});

r.put('/members/:id', perm('team.manage'), async (req, res) => {
  const d = parse(z.object({ roleId: z.coerce.number().int().optional(), billingAccess: z.boolean().optional() }), req.body);
  const m = await prisma.companyMember.findFirst({ where: { id: toId(req.params.id), companyId: cid(req) } });
  if (!m) throw notFound();
  if (m.isOwner) throw forbidden('The owner cannot be changed');
  const data = {};
  if (d.roleId !== undefined) {
    const role = await prisma.companyRole.findUnique({ where: { id: d.roleId } });
    if (!role || (role.isSystem && role.name === 'Owner')) throw bad('Choose a valid role');
    data.roleId = role.id;
  }
  if (d.billingAccess !== undefined) {
    if (!req.member.isOwner) throw forbidden('Only the owner can grant or revoke billing access');
    data.billingAccess = d.billingAccess;
  }
  res.json({ member: await prisma.companyMember.update({ where: { id: m.id }, data }) });
});

r.delete('/members/:id', perm('team.manage'), async (req, res) => {
  const m = await prisma.companyMember.findFirst({ where: { id: toId(req.params.id), companyId: cid(req) } });
  if (!m) throw notFound();
  if (m.isOwner) throw forbidden('The owner cannot be removed');
  if (m.userId === req.user.id) throw bad('You cannot remove yourself');
  await prisma.companyMember.delete({ where: { id: m.id } });
  res.json({ ok: true });
});

// ---------- Plan, trial, credits, invoices (test data only: no real payment) ----------
const needBilling = (req) => { if (!req.canBill) throw forbidden('You need billing access to do this. Contact the billing administrator'); };

r.get('/plan', async (req, res) => {
  const s = await getSettings();
  const [ent, use, plans, addons, offers] = await Promise.all([
    entitlements(cid(req)), usage(cid(req)),
    prisma.plan.findMany({ where: { status: 'ACTIVE' }, orderBy: { priceCents: 'asc' } }),
    prisma.addon.findMany({ where: { active: true } }),
    prisma.trialOffer.findMany({ where: { isPublic: true, visible: true, registrationsOpen: true }, include: { plan: true } })
  ]);
  res.json({
    current: {
      name: ent.plan?.name || null, isTrial: ent.isTrial, endsAt: ent.endsAt,
      liveJobs: { used: use.liveJobs, limit: ent.liveJobs }, seats: { used: use.seats, limit: ent.seats },
      cvUnlocks: { used: ent.cvUnlocksUsed, limit: ent.cvUnlocks }, addonCredits: ent.addonCredits
    },
    canPurchase: req.canBill, plans, addons,
    trials: s.trials && !req.company.trialUsed && !ent.isTrial ? offers.map((o) => ({ id: o.id, title: o.title, days: o.days, planName: o.plan.name })) : [],
    trialUsed: req.company.trialUsed
  });
});

async function upsertSub(companyId, data) {
  const sub = await prisma.subscription.findUnique({ where: { companyId } });
  return sub ? prisma.subscription.update({ where: { id: sub.id }, data }) : prisma.subscription.create({ data: { companyId, ...data } });
}

r.post('/plan/purchase', async (req, res) => {
  needBilling(req);
  const { planId } = parse(z.object({ planId: z.coerce.number().int() }), req.body);
  const plan = await prisma.plan.findFirst({ where: { id: planId, status: 'ACTIVE' } });
  if (!plan) throw notFound('Plan not found');
  const use = await usage(cid(req));
  if (use.members > plan.seats) throw bad(`This plan has ${plan.seats} seat(s) but your team has ${use.members} members`);
  await prisma.invoice.create({ data: { companyId: cid(req), description: `Plan: ${plan.name} (v${plan.version}), test payment`, amountCents: plan.priceCents } });
  await upsertSub(cid(req), { planId: plan.id, status: 'ACTIVE', isTrial: false, startedAt: new Date(), endsAt: new Date(Date.now() + 30 * 86400000), cvUnlocksUsed: 0 });
  res.json({ ok: true });
});

r.post('/plan/trial', async (req, res) => {
  needBilling(req);
  const { offerId } = parse(z.object({ offerId: z.coerce.number().int() }), req.body);
  const s = await getSettings();
  if (!s.trials) throw bad('Trials are not available right now');
  const offer = await prisma.trialOffer.findFirst({ where: { id: offerId, isPublic: true, visible: true } });
  if (!offer) throw notFound('Trial offer not found');
  if (!offer.registrationsOpen) throw bad('Registrations for this trial are closed');
  if (req.company.trialUsed) throw conflict('Only one trial per company is allowed');
  const ent = await entitlements(cid(req));
  if (ent.plan && !ent.isTrial) throw bad('You already have an active package');
  await upsertSub(cid(req), { planId: offer.planId, status: 'TRIAL', isTrial: true, startedAt: new Date(), endsAt: new Date(Date.now() + offer.days * 86400000), cvUnlocksUsed: 0 });
  await prisma.company.update({ where: { id: cid(req) }, data: { trialUsed: true } });
  res.json({ ok: true });
});

r.post('/plan/addon', async (req, res) => {
  needBilling(req);
  const { addonId } = parse(z.object({ addonId: z.coerce.number().int() }), req.body);
  const addon = await prisma.addon.findFirst({ where: { id: addonId, active: true } });
  if (!addon) throw notFound('Add-on not found');
  await prisma.invoice.create({ data: { companyId: cid(req), description: `Add-on: ${addon.name}, test payment`, amountCents: addon.priceCents } });
  if (addon.kind === 'CREDITS') {
    const sub = await prisma.subscription.findUnique({ where: { companyId: cid(req) } });
    if (sub) await prisma.subscription.update({ where: { id: sub.id }, data: { addonCredits: { increment: addon.credits } } });
    else await prisma.subscription.create({ data: { companyId: cid(req), status: 'ENDED', addonCredits: addon.credits } });
  }
  res.json({ ok: true });
});

r.get('/invoices', async (req, res) => {
  needBilling(req);
  res.json({ invoices: await prisma.invoice.findMany({ where: { companyId: cid(req) }, orderBy: { createdAt: 'desc' }, include: { refund: true } }) });
});

r.post('/invoices/:id/refund', async (req, res) => {
  needBilling(req);
  const { reason } = parse(z.object({ reason: str(1000).min(5, 'must be at least 5 characters') }), req.body);
  const inv = await prisma.invoice.findFirst({ where: { id: toId(req.params.id), companyId: cid(req) }, include: { refund: true } });
  if (!inv) throw notFound();
  if (inv.status === 'REFUNDED' || inv.refund) throw conflict('A refund was already requested for this invoice');
  res.status(201).json({ refund: await prisma.refundRequest.create({ data: { invoiceId: inv.id, reason } }) });
});

// ---------- Team learning (local test adapter: progress is simulated) ----------
export const COURSES = ['GMP Basics', 'Pharmacovigilance Fundamentals', 'Quality Control Essentials', 'Regulatory Affairs Introduction', 'Interviewing Skills'];

r.get('/learning', perm('learning.manage'), async (req, res) => {
  const [members, assignments] = await Promise.all([
    prisma.companyMember.findMany({ where: { companyId: cid(req) }, include: { user: { select: { id: true, name: true } } } }),
    prisma.learningAssignment.findMany({ where: { companyId: cid(req) }, orderBy: { createdAt: 'desc' } })
  ]);
  const names = Object.fromEntries(members.map((m) => [m.user.id, m.user.name]));
  res.json({ courses: COURSES, members: members.map((m) => m.user), assignments: assignments.map((a) => ({ ...a, memberName: names[a.memberId] || '(removed)' })) });
});

r.post('/learning', perm('learning.manage'), async (req, res) => {
  const d = parse(z.object({ memberId: z.coerce.number().int(), course: z.enum(COURSES) }), req.body);
  if (!(await prisma.companyMember.findFirst({ where: { companyId: cid(req), userId: d.memberId } }))) throw notFound('Team member not found');
  res.status(201).json({ assignment: await prisma.learningAssignment.create({ data: { companyId: cid(req), memberId: d.memberId, course: d.course } }) });
});

r.post('/learning/:id/advance', perm('learning.manage'), async (req, res) => {
  const a = await prisma.learningAssignment.findFirst({ where: { id: toId(req.params.id), companyId: cid(req) } });
  if (!a) throw notFound();
  res.json({ assignment: await prisma.learningAssignment.update({ where: { id: a.id }, data: { progress: Math.min(100, a.progress + 25) } }) });
});

export default r;
