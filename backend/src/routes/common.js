import { Router } from 'express';
import { z } from 'zod';
import path from 'node:path';
import fs from 'node:fs';
import prisma from '../lib/prisma.js';
import { notFound, toId, parse } from '../lib/http.js';
import { rolePerms } from '../lib/perms.js';
import { runAi } from '../lib/ai.js';

const r = Router();

// ---- Notifications (every role) ----
r.get('/notifications', async (req, res) => {
  const [items, unread] = await Promise.all([
    prisma.notification.findMany({ where: { userId: req.user.id }, orderBy: { createdAt: 'desc' }, take: 100 }),
    prisma.notification.count({ where: { userId: req.user.id, read: false } })
  ]);
  res.json({ notifications: items, unread });
});
r.post('/notifications/read-all', async (req, res) => {
  await prisma.notification.updateMany({ where: { userId: req.user.id, read: false }, data: { read: true } });
  res.json({ ok: true });
});
r.post('/notifications/:id/read', async (req, res) => {
  await prisma.notification.updateMany({ where: { id: toId(req.params.id), userId: req.user.id }, data: { read: true } });
  res.json({ ok: true });
});

// ---- Document download. Candidates: own files. Companies: the CV attached to one of their
// applications, or a CV they unlocked. Admins can never read CVs. ----
r.get('/documents/:id/download', async (req, res) => {
  const doc = await prisma.candidateDocument.findUnique({ where: { id: toId(req.params.id) }, include: { candidate: true } });
  if (!doc) throw notFound();
  let allowed = false;
  if (req.user.role === 'CANDIDATE') allowed = doc.candidate.userId === req.user.id;
  if (req.user.role === 'COMPANY') {
    const m = await prisma.companyMember.findUnique({ where: { userId: req.user.id }, include: { role: true } });
    if (m && (m.isOwner || rolePerms(m.role).includes('applications.view'))) {
      const viaApp = await prisma.application.count({ where: { documentId: doc.id, job: { companyId: m.companyId } } });
      const viaUnlock = await prisma.cvUnlock.count({ where: { companyId: m.companyId, profileId: doc.candidateId } });
      allowed = viaApp > 0 || (viaUnlock > 0 && doc.candidate.allowCvUnlock);
    }
  }
  if (!allowed) throw notFound();
  const file = path.resolve(doc.path);
  if (!fs.existsSync(file)) throw notFound('The file is no longer available');
  res.download(file, doc.name);
});

// ---- AI assistance (mock provider; every task is off until an admin switches it on) ----
r.get('/ai/status', async (req, res) => {
  const tasks = await prisma.aiTask.findMany();
  res.json({ enabled: tasks.filter((t) => t.enabled).map((t) => t.key) });
});
r.post('/ai/run', async (req, res) => {
  const { task, input } = parse(z.object({ task: z.string().max(60), input: z.record(z.string(), z.any()).optional() }), req.body);
  const allowedFor = { CANDIDATE: ['candidate.summary'], COMPANY: ['company.job_description'] }[req.user.role] || [];
  if (!allowedFor.includes(task)) throw notFound();
  res.json(await runAi(task, req.user.id, input));
});

export default r;
