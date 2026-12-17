import { Router } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { z } from 'zod';
import prisma from '../lib/prisma.js';
import { parse, bad, conflict, notFound, toId, unjson } from '../lib/http.js';
import { auth, roles } from '../middleware/auth.js';
import { calculateMatch } from '../services/matching.js';
import { CV_DIR, cvUpload, sniffOk, removeFile } from '../lib/upload.js';
import { notify, companyUserIds } from '../lib/notify.js';
import { getSettings } from '../lib/settings.js';
import { gradeAttempt, finalizeIfExpired, deadline } from '../lib/attempts.js';

const r = Router();
r.use(auth, roles('CANDIDATE'));

const MAX_DOCS = 5;
const thisYear = new Date().getFullYear();
const str = (max, label = 'is too long') => z.string().trim().max(max, label);
const year = z.preprocess((v) => (v === '' || v == null ? null : v), z.coerce.number().int('must be a whole year').min(1950, 'is not a valid year').max(thisYear + 6, 'is not a valid year').nullable());

async function prof(req) {
  return (await prisma.candidateProfile.findUnique({ where: { userId: req.user.id } }))
    || prisma.candidateProfile.create({ data: { userId: req.user.id } });
}

const profileInclude = {
  educations: true, experiences: true, certifications: true,
  skills: { include: { skill: true } }, documents: { orderBy: { createdAt: 'desc' } }
};

function completeness(p) {
  const checks = [p.headline, p.phone, p.location, p.bio, p.specialization, p.skills.length, p.educations.length, p.experiences.length, p.documents.length];
  return Math.round((checks.filter(Boolean).length / checks.length) * 100);
}

// ---------- Profile ----------
r.get('/profile', async (req, res) => {
  const p = await prisma.candidateProfile.findUnique({ where: { userId: req.user.id }, include: profileInclude })
    || await prisma.candidateProfile.create({ data: { userId: req.user.id }, include: profileInclude });
  res.json({ profile: { ...p, completeness: completeness(p) }, name: req.user.name, email: req.user.email });
});

r.put('/profile', async (req, res) => {
  const d = parse(z.object({
    name: str(100).min(2, 'is required').optional(),
    headline: str(150).optional(), phone: str(40).optional(), location: str(120).optional(),
    bio: str(4000).optional(), specialization: str(120).optional()
  }), req.body);
  const p = await prof(req);
  const { name, ...rest } = d;
  if (name) await prisma.user.update({ where: { id: req.user.id }, data: { name } });
  const profile = await prisma.candidateProfile.update({ where: { id: p.id }, data: rest });
  res.json({ profile });
});

r.put('/skills', async (req, res) => {
  const { skills } = parse(z.object({ skills: z.array(z.string().trim().min(1).max(60)).max(100, 'You can add up to 100 skills') }), req.body);
  const p = await prof(req);
  const unique = [...new Map(skills.map((s) => [s.toLowerCase(), s])).values()];
  const rows = [];
  for (const name of unique) {
    const found = await prisma.skill.findFirst({ where: { name } });
    rows.push(found || await prisma.skill.create({ data: { name } }));
  }
  await prisma.$transaction([
    prisma.candidateSkill.deleteMany({ where: { candidateId: p.id } }),
    prisma.candidateSkill.createMany({ data: rows.map((s) => ({ candidateId: p.id, skillId: s.id })) })
  ]);
  res.json({ skills: rows.map((s) => s.name) });
});

r.put('/privacy', async (req, res) => {
  const d = parse(z.object({ searchable: z.boolean(), allowCvUnlock: z.boolean() }), req.body);
  const p = await prof(req);
  const profile = await prisma.candidateProfile.update({ where: { id: p.id }, data: d });
  res.json({ searchable: profile.searchable, allowCvUnlock: profile.allowCvUnlock });
});

// ---------- Education / experience / certifications ----------
function crud(route, model, schema) {
  r.post(`/${route}`, async (req, res) => {
    const p = await prof(req);
    const d = parse(schema, req.body);
    res.status(201).json({ item: await prisma[model].create({ data: { ...d, candidateId: p.id } }) });
  });
  r.put(`/${route}/:id`, async (req, res) => {
    const p = await prof(req);
    const id = toId(req.params.id);
    if (!(await prisma[model].findFirst({ where: { id, candidateId: p.id } }))) throw notFound();
    res.json({ item: await prisma[model].update({ where: { id }, data: parse(schema, req.body) }) });
  });
  r.delete(`/${route}/:id`, async (req, res) => {
    const p = await prof(req);
    await prisma[model].deleteMany({ where: { id: toId(req.params.id), candidateId: p.id } });
    res.json({ ok: true });
  });
}
const years = (o) => o.refine((v) => v.startYear == null || v.endYear == null || v.endYear >= v.startYear, { message: 'End year cannot be before the start year', path: ['endYear'] });
crud('educations', 'education', years(z.object({ institution: str(150).min(1, 'is required'), degree: str(150).min(1, 'is required'), field: str(150).optional(), startYear: year, endYear: year })));
crud('experiences', 'experience', years(z.object({ company: str(150).min(1, 'is required'), title: str(150).min(1, 'is required'), description: str(3000).optional(), startYear: year, endYear: year })));
crud('certifications', 'certification', z.object({ name: str(150).min(1, 'is required'), issuer: str(150).optional(), year }));

// ---------- Documents (CVs) ----------
const docLimit = async (req, res, next) => {
  const p = await prof(req);
  if ((await prisma.candidateDocument.count({ where: { candidateId: p.id } })) >= MAX_DOCS) throw bad(`You can store up to ${MAX_DOCS} documents. Delete one first`);
  next();
};

r.get('/documents', async (req, res) => {
  const p = await prof(req);
  const documents = await prisma.candidateDocument.findMany({ where: { candidateId: p.id }, orderBy: { createdAt: 'desc' } });
  res.json({ documents: documents.map(({ path: file, ...doc }) => ({ ...doc, previewable: path.extname(file).toLowerCase() === '.pdf' || (path.extname(file).toLowerCase() === '.html' && doc.mime === 'text/html') })), max: MAX_DOCS });
});

r.post('/documents', docLimit, cvUpload, async (req, res) => {
  if (!req.file) throw bad('Choose a file to upload');
  const ext = path.extname(req.file.originalname).toLowerCase();
  if (!sniffOk(req.file.path, ext)) { removeFile(req.file.path); throw bad('The file content does not match its type'); }
  const p = await prof(req);
  const original = Buffer.from(req.file.originalname, 'latin1').toString('utf8');
  const name = original.slice(0, original.length - ext.length).slice(0, 150 - ext.length) + ext;
  const document = await prisma.candidateDocument.create({
    data: { candidateId: p.id, name, path: req.file.path, size: req.file.size, mime: req.file.mimetype }
  }).catch((err) => { removeFile(req.file.path); throw err; });
  res.status(201).json({ document });
});

// Rename a document without moving its underlying file or changing its extension.
r.put('/documents/:id', async (req, res) => {
  const { name } = parse(z.object({ name: str(150).min(1, 'Enter a document name') }), req.body);
  const p = await prof(req);
  const doc = await prisma.candidateDocument.findFirst({ where: { id: toId(req.params.id), candidateId: p.id } });
  if (!doc) throw notFound();
  const ext = path.extname(doc.path).toLowerCase();
  const base = (ext && name.toLowerCase().endsWith(ext) ? name.slice(0, -ext.length) : name).trim();
  if (!base || base.length + ext.length > 150 || /[\x00-\x1f\x7f/\\]/.test(base)) throw bad('Enter a valid document name');
  const document = await prisma.candidateDocument.update({ where: { id: doc.id }, data: { name: base + ext } });
  res.json({ document });
});

// Only the owner may preview PDFs and the app's generated HTML CVs.
r.get('/documents/:id/preview', async (req, res) => {
  const p = await prof(req);
  const doc = await prisma.candidateDocument.findFirst({ where: { id: toId(req.params.id), candidateId: p.id } });
  if (!doc) throw notFound();
  const file = path.resolve(doc.path);
  const ext = path.extname(file).toLowerCase();
  if (!['.pdf', '.html'].includes(ext)) throw bad('Preview is available for PDFs and generated CVs only');
  if (!file.startsWith(path.resolve(CV_DIR) + path.sep) || !fs.existsSync(file)) throw notFound('The file is no longer available');
  if (ext === '.pdf' && !sniffOk(file, ext)) throw bad('The file is not a valid PDF');
  if (ext === '.html' && doc.mime !== 'text/html') throw bad('This file cannot be previewed');
  res.set({ 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox" });
  res.type(ext === '.pdf' ? 'application/pdf' : 'text/html');
  res.sendFile(file);
});

r.delete('/documents/:id', async (req, res) => {
  const p = await prof(req);
  const doc = await prisma.candidateDocument.findFirst({ where: { id: toId(req.params.id), candidateId: p.id } });
  if (!doc) throw notFound();
  await prisma.candidateDocument.delete({ where: { id: doc.id } });
  removeFile(doc.path);
  res.json({ ok: true });
});

const h = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

r.post('/cv/build', docLimit, async (req, res) => {
  const p = await prisma.candidateProfile.findUnique({ where: { userId: req.user.id }, include: profileInclude });
  const range = (a, b) => (a || b ? `${a ?? ''} - ${b ?? 'Present'}` : '');
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>CV - ${h(req.user.name)}</title>
<style>body{font-family:Arial,sans-serif;max-width:780px;margin:30px auto;color:#222;line-height:1.5}h1{margin:0}h2{border-bottom:2px solid #635bff;padding-bottom:4px;margin-top:26px}.muted{color:#666}</style></head><body>
<h1>${h(req.user.name)}</h1><div class="muted">${h(p.headline)}</div>
<div class="muted">${[req.user.email, p.phone, p.location].filter(Boolean).map(h).join(' | ')}</div>
${p.bio ? `<h2>Summary</h2><p>${h(p.bio)}</p>` : ''}
${p.skills.length ? `<h2>Skills</h2><p>${p.skills.map((s) => h(s.skill.name)).join(', ')}</p>` : ''}
${p.experiences.length ? `<h2>Experience</h2>${p.experiences.map((e) => `<p><b>${h(e.title)}</b>, ${h(e.company)} <span class="muted">${h(range(e.startYear, e.endYear))}</span><br>${h(e.description)}</p>`).join('')}` : ''}
${p.educations.length ? `<h2>Education</h2>${p.educations.map((e) => `<p><b>${h(e.degree)}</b>${e.field ? `, ${h(e.field)}` : ''}, ${h(e.institution)} <span class="muted">${h(range(e.startYear, e.endYear))}</span></p>`).join('')}` : ''}
${p.certifications.length ? `<h2>Certifications</h2><ul>${p.certifications.map((c) => `<li>${h(c.name)}${c.issuer ? `, ${h(c.issuer)}` : ''}${c.year ? ` (${c.year})` : ''}</li>`).join('')}</ul>` : ''}
</body></html>`;
  const file = path.join(CV_DIR, `${crypto.randomUUID()}.html`);
  fs.writeFileSync(file, html);
  const document = await prisma.candidateDocument.create({
    data: { candidateId: p.id, name: `Generated CV - ${req.user.name}.html`, path: file, size: Buffer.byteLength(html), mime: 'text/html' }
  }).catch((err) => { removeFile(file); throw err; });
  res.status(201).json({ document });
});

// ---------- Dashboard ----------
r.get('/dashboard', async (req, res) => {
  const p = await prisma.candidateProfile.findUnique({ where: { userId: req.user.id }, include: profileInclude }) || await prof(req);
  const full = p.skills ? p : await prisma.candidateProfile.findUnique({ where: { id: p.id }, include: profileInclude });
  const [applications, byStage, interviews, unread, saved, recent, settings] = await Promise.all([
    prisma.application.count({ where: { candidateId: req.user.id } }),
    prisma.application.groupBy({ by: ['stage'], where: { candidateId: req.user.id }, _count: true }),
    prisma.interview.findMany({
      where: { status: 'SCHEDULED', scheduledAt: { gt: new Date() }, application: { candidateId: req.user.id } },
      include: { application: { include: { job: { select: { title: true } } } } }, orderBy: { scheduledAt: 'asc' }, take: 5
    }),
    prisma.notification.count({ where: { userId: req.user.id, read: false } }),
    prisma.savedJob.count({ where: { userId: req.user.id } }),
    prisma.applicationEvent.findMany({ where: { application: { candidateId: req.user.id } },
      select: { id: true, stage: true, createdAt: true, applicationId: true, application: { select: { job: { select: { title: true } } } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 5 }),
    getSettings()
  ]);
  const profileChecklist = [
    ['Headline', full.headline], ['Phone', full.phone], ['Location', full.location],
    ['Summary', full.bio], ['Specialization', full.specialization], ['Skills', full.skills.length],
    ['Education', full.educations.length], ['Experience', full.experiences.length], ['CV', full.documents.length]
  ].map(([label, value]) => ({ label, done: Boolean(value) }));
  const available = full.skills.length ? await prisma.job.findMany({ where: {
    status: 'PUBLISHED', company: { verification: 'VERIFIED' },
    ...(settings.autoCloseJobs ? { OR: [{ closingDate: null }, { closingDate: { gte: new Date() } }] } : {}),
    applications: { none: { candidateId: req.user.id } },
    skills: { some: { skillId: { in: full.skills.map((x) => x.skillId) } } }
  }, select: { id: true, title: true, location: true, type: true, workMode: true,
    company: { select: { id: true, name: true } }, skills: { include: { skill: true } } },
    orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }], take: 100 }) : [];
  const recommended = available.map((job) => ({ ...job, match: calculateMatch(full.skills, job.skills).score }))
    .filter((j) => j.match > 0).sort((a, b) => b.match - a.match).slice(0, 4);
  res.json({
    completeness: completeness(full), applications, saved, unread, profileChecklist, recommended,
    recent: recent.map((e) => ({ id: e.id, stage: e.stage, createdAt: e.createdAt, applicationId: e.applicationId, job: e.application.job.title })),
    byStage: Object.fromEntries(byStage.map((s) => [s.stage, s._count])),
    interviews: interviews.map((i) => ({ id: i.id, applicationId: i.applicationId, job: i.application.job.title, scheduledAt: i.scheduledAt, mode: i.mode }))
  });
});

// ---------- Saved jobs ----------
r.get('/saved', async (req, res) => {
  const rows = await prisma.savedJob.findMany({
    where: { userId: req.user.id }, orderBy: { createdAt: 'desc' },
    include: { job: { include: { company: { select: { id: true, name: true, location: true, verification: true } } } } }
  });
  const [settings, applications] = await Promise.all([getSettings(), prisma.application.findMany({
    where: { candidateId: req.user.id, jobId: { in: rows.map((x) => x.jobId) } }, select: { id: true, jobId: true }
  })]);
  const applied = new Map(applications.map((a) => [a.jobId, a.id]));
  const now = new Date();
  // Keep the original public consumer's `ids` contract. Only expose safe summary fields.
  res.json({ jobs: rows.map(({ job: j }) => ({ id: j.id, title: j.title, company: j.company,
    type: j.type, workMode: j.workMode, location: j.location, specialization: j.specialization,
    closingDate: j.closingDate, salaryMin: j.salaryMin, salaryMax: j.salaryMax,
    open: j.status === 'PUBLISHED' && j.company.verification === 'VERIFIED' &&
      !(settings.autoCloseJobs && j.closingDate && j.closingDate < now),
    expired: Boolean(j.closingDate && j.closingDate < now), applicationId: applied.get(j.id) ?? null
  })), ids: rows.map((x) => x.jobId) });
});
r.post('/saved/:jobId', async (req, res) => {
  const jobId = toId(req.params.jobId);
  if (!(await prisma.job.findFirst({ where: { id: jobId, status: 'PUBLISHED', company: { verification: 'VERIFIED' } } }))) throw notFound('This job was not found');
  await prisma.savedJob.upsert({ where: { userId_jobId: { userId: req.user.id, jobId } }, update: {}, create: { userId: req.user.id, jobId } });
  res.json({ saved: true });
});
r.delete('/saved/:jobId', async (req, res) => {
  await prisma.savedJob.deleteMany({ where: { userId: req.user.id, jobId: toId(req.params.jobId) } });
  res.json({ saved: false });
});

// ---------- Applications ----------
r.post('/jobs/:id/apply', async (req, res) => {
  const d = parse(z.object({ documentId: z.coerce.number().int().optional().nullable(), coverNote: str(3000).optional() }), req.body);
  const s = await getSettings();
  const job = await prisma.job.findFirst({
    where: { id: toId(req.params.id), status: 'PUBLISHED', company: { verification: 'VERIFIED' } },
    include: { skills: { include: { skill: true } }, company: true }
  });
  if (!job || (s.autoCloseJobs && job.closingDate && job.closingDate < new Date())) throw notFound('This job is not open for applications');
  if (await prisma.application.findUnique({ where: { candidateId_jobId: { candidateId: req.user.id, jobId: job.id } } })) throw conflict('You have already applied to this job');
  const p = await prisma.candidateProfile.findUnique({ where: { userId: req.user.id }, include: { skills: { include: { skill: true } } } }) || await prof(req);
  if (d.documentId) {
    const ok = await prisma.candidateDocument.findFirst({ where: { id: d.documentId, candidateId: p.id } });
    if (!ok) throw bad('Choose one of your own documents');
  }
  const m = calculateMatch(p.skills || [], job.skills);
  const application = await prisma.application.create({
    data: {
      candidateId: req.user.id, jobId: job.id, documentId: d.documentId || null, coverNote: d.coverNote || null,
      events: { create: { stage: 'APPLIED', actorId: req.user.id } },
      aiAnalysis: { create: { score: m.score, matchingSkills: JSON.stringify(m.matchingSkills), missingSkills: JSON.stringify(m.missingSkills), explanation: m.explanation } }
    }
  });
  await notify(await companyUserIds(job.companyId, 'applications.view'), 'application.received', {
    title: `New application for ${job.title}`, body: `${req.user.name} applied (match ${m.score}%).`, link: `/company/application/${application.id}`
  });
  res.status(201).json({ application, match: m });
});

r.get('/applications', async (req, res) => {
  const applications = await prisma.application.findMany({
    where: { candidateId: req.user.id }, orderBy: { appliedAt: 'desc' },
    include: { job: { select: { id: true, title: true, company: { select: { id: true, name: true } } } }, aiAnalysis: { select: { score: true } } }
  });
  res.json({ applications });
});

r.get('/applications/:id', async (req, res) => {
  const a = await prisma.application.findFirst({
    where: { id: toId(req.params.id), candidateId: req.user.id },
    include: {
      job: { select: { id: true, title: true, location: true, company: { select: { id: true, name: true } } } },
      events: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
      interviews: { select: { id: true, scheduledAt: true, mode: true, link: true, status: true }, orderBy: { scheduledAt: 'asc' } },
      assignments: { include: { assessment: { select: { id: true, title: true, durationMin: true } }, attempts: { where: { candidateId: req.user.id }, select: { id: true, status: true, score: true } } } },
      aiAnalysis: true, document: { select: { id: true, name: true } }
    }
  });
  if (!a) throw notFound();
  if (a.aiAnalysis) a.aiAnalysis = { ...a.aiAnalysis, matchingSkills: unjson(a.aiAnalysis.matchingSkills), missingSkills: unjson(a.aiAnalysis.missingSkills) };
  res.json({ application: a });
});

r.post('/applications/:id/withdraw', async (req, res) => {
  const a = await prisma.application.findFirst({ where: { id: toId(req.params.id), candidateId: req.user.id }, include: { job: true } });
  if (!a) throw notFound();
  if (['WITHDRAWN', 'REJECTED', 'HIRED'].includes(a.stage)) throw bad('This application can no longer be withdrawn');
  await prisma.application.update({ where: { id: a.id }, data: { stage: 'WITHDRAWN', events: { create: { stage: 'WITHDRAWN', actorId: req.user.id } } } });
  await prisma.interview.updateMany({ where: { applicationId: a.id, status: 'SCHEDULED' }, data: { status: 'CANCELLED' } });
  await notify(await companyUserIds(a.job.companyId, 'applications.view'), 'application.withdrawn', {
    title: `${req.user.name} withdrew from ${a.job.title}`, link: `/company/application/${a.id}`
  });
  res.json({ ok: true });
});

// ---------- Assessments ----------
const parseQs = (qs) => qs.map((q) => ({ id: q.id, text: q.text, options: unjson(q.options), points: q.points }));

async function canTake(req, assessment) {
  if (await prisma.assessmentAssignment.findFirst({ where: { assessmentId: assessment.id, candidateId: req.user.id } })) return true;
  if (assessment.status !== 'PUBLISHED') return false;
  if (!assessment.specialization) return true;
  const p = await prof(req);
  return p.specialization === assessment.specialization;
}

r.get('/assessments', async (req, res) => {
  const p = await prof(req);
  const assignments = await prisma.assessmentAssignment.findMany({ where: { candidateId: req.user.id } });
  const ids = assignments.map((a) => a.assessmentId);
  const list = await prisma.assessment.findMany({
    where: { OR: [{ id: { in: ids } }, { status: 'PUBLISHED', OR: [{ specialization: null }, { specialization: p.specialization || '__none__' }] }] },
    orderBy: { title: 'asc' }
  });
  const attempts = await prisma.assessmentAttempt.findMany({ where: { candidateId: req.user.id } });
  res.json({
    assessments: list.map((a) => {
      const mine = attempts.filter((t) => t.assessmentId === a.id);
      const scores = mine.filter((t) => t.score != null).map((t) => t.score);
      return {
        id: a.id, title: a.title, description: a.description, durationMin: a.durationMin, attempts: a.attempts, passMark: a.passMark,
        assigned: ids.includes(a.id), used: mine.length, best: scores.length ? Math.max(...scores) : null,
        inProgress: mine.some((t) => t.status === 'IN_PROGRESS')
      };
    })
  });
});

function attemptPayload(attempt, assessment, questions) {
  return {
    attempt: { id: attempt.id, status: attempt.status, startedAt: attempt.startedAt, endsAt: deadline(attempt, assessment), answers: unjson(attempt.answers, {}), score: attempt.score },
    assessment: { id: assessment.id, title: assessment.title, durationMin: assessment.durationMin, passMark: assessment.passMark },
    questions: parseQs(questions)
  };
}

r.post('/assessments/:id/start', async (req, res) => {
  const a = await prisma.assessment.findUnique({ where: { id: toId(req.params.id) }, include: { questions: true } });
  if (!a || !(await canTake(req, a))) throw notFound('This assessment is not available');
  let open = await prisma.assessmentAttempt.findFirst({ where: { assessmentId: a.id, candidateId: req.user.id, status: 'IN_PROGRESS' }, include: { assessment: true } });
  if (open) {
    open = await finalizeIfExpired(open);
    if (open.status === 'IN_PROGRESS') return res.json(attemptPayload(open, a, a.questions));
  }
  if (!a.questions.length) throw bad('This assessment has no questions yet');
  const used = await prisma.assessmentAttempt.count({ where: { assessmentId: a.id, candidateId: req.user.id } });
  if (used >= a.attempts) throw bad('You have used all the attempts allowed for this assessment');
  const assignment = await prisma.assessmentAssignment.findFirst({ where: { assessmentId: a.id, candidateId: req.user.id }, orderBy: { id: 'desc' } });
  const attempt = await prisma.assessmentAttempt.create({ data: { assessmentId: a.id, candidateId: req.user.id, assignmentId: assignment?.id ?? null, answers: '{}' } });
  res.status(201).json(attemptPayload(attempt, a, a.questions));
});

async function myAttempt(req) {
  const t = await prisma.assessmentAttempt.findFirst({ where: { id: toId(req.params.id), candidateId: req.user.id }, include: { assessment: { include: { questions: true } } } });
  if (!t) throw notFound();
  return finalizeIfExpired(t).then((x) => ({ ...x, assessment: x.assessment || t.assessment, _qs: t.assessment.questions }));
}

r.get('/attempts/:id', async (req, res) => {
  const t = await myAttempt(req);
  const payload = attemptPayload(t, t.assessment, t._qs);
  res.json({ ...payload, result: t.status === 'IN_PROGRESS' ? null : { score: t.score, passed: t.score >= t.assessment.passMark, status: t.status } });
});

r.put('/attempts/:id/answers', async (req, res) => {
  const { answers } = parse(z.object({ answers: z.record(z.string(), z.number().int().min(0).max(20)) }), req.body);
  const t = await myAttempt(req);
  if (t.status !== 'IN_PROGRESS') throw bad('Time is up. This attempt has been submitted automatically');
  const merged = { ...unjson(t.answers, {}), ...answers };
  await prisma.assessmentAttempt.update({ where: { id: t.id }, data: { answers: JSON.stringify(merged) } });
  res.json({ saved: true });
});

r.post('/attempts/:id/submit', async (req, res) => {
  const t = await myAttempt(req);
  if (t.status !== 'IN_PROGRESS') return res.json({ result: { score: t.score, passed: t.score >= t.assessment.passMark, status: t.status } });
  const score = await gradeAttempt(t);
  await prisma.assessmentAttempt.update({ where: { id: t.id }, data: { status: 'SUBMITTED', finishedAt: new Date(), score } });
  if (t.assignmentId) {
    const asg = await prisma.assessmentAssignment.findUnique({ where: { id: t.assignmentId } });
    if (asg) await notify(await companyUserIds(asg.companyId, 'applications.view'), 'assessment.completed', {
      title: `${req.user.name} completed "${t.assessment.title}"`, body: `Score: ${score}%`, link: asg.applicationId ? `/company/application/${asg.applicationId}` : '/company/applications'
    });
  }
  res.json({ result: { score, passed: score >= t.assessment.passMark, status: 'SUBMITTED' } });
});

export default r;
