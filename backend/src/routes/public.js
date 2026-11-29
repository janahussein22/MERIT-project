import { Router } from 'express';
import prisma from '../lib/prisma.js';
import { notFound, toId } from '../lib/http.js';
import { getSettings } from '../lib/settings.js';

const r = Router();
const companyCard = { select: { id: true, name: true, location: true, logoUrl: true, featured: true } };

export async function publicJobWhere() {
  const s = await getSettings();
  const where = { status: 'PUBLISHED', company: { verification: 'VERIFIED' } };
  if (s.autoCloseJobs) where.OR = [{ closingDate: null }, { closingDate: { gte: new Date() } }];
  return where;
}

r.get('/jobs', async (req, res) => {
  const { search, location, type, workMode, specialization } = req.query;
  const where = await publicJobWhere();
  const and = [];
  if (search) and.push({ OR: [{ title: { contains: String(search) } }, { description: { contains: String(search) } }] });
  if (location) and.push({ location: { contains: String(location) } });
  if (specialization) and.push({ specialization: String(specialization) });
  if (type) and.push({ type: String(type) });
  if (workMode) and.push({ workMode: String(workMode) });
  if (and.length) where.AND = and;
  const jobs = await prisma.job.findMany({
    where, orderBy: { publishedAt: 'desc' }, take: 100,
    include: { company: companyCard, skills: { include: { skill: true } } }
  });
  res.json({ jobs });
});

r.get('/jobs/:id', async (req, res) => {
  const where = await publicJobWhere();
  const job = await prisma.job.findFirst({
    where: { ...where, id: toId(req.params.id) },
    include: { company: companyCard, skills: { include: { skill: true } } }
  });
  if (!job) throw notFound('This job was not found');
  res.json({ job });
});

r.get('/companies/:id', async (req, res) => {
  const company = await prisma.company.findFirst({
    where: { id: toId(req.params.id), verification: 'VERIFIED' },
    select: { id: true, name: true, description: true, website: true, location: true, logoUrl: true, featured: true }
  });
  if (!company) throw notFound('This company was not found');
  const base = await publicJobWhere();
  const jobs = await prisma.job.findMany({
    where: { ...base, companyId: company.id }, orderBy: { publishedAt: 'desc' },
    include: { skills: { include: { skill: true } } }
  });
  res.json({ company, jobs });
});

r.get('/employers', async (req, res) => {
  const s = await getSettings();
  const plans = await prisma.plan.findMany({ where: { status: 'ACTIVE' }, orderBy: { priceCents: 'asc' } });
  const offers = await prisma.trialOffer.findMany({ where: { isPublic: true, visible: true }, include: { plan: true } });
  const featured = await prisma.company.findMany({
    where: { featured: true, verification: 'VERIFIED' }, select: { id: true, name: true, logoUrl: true }
  });
  res.json({
    plans,
    trials: s.trials ? offers.map((o) => ({ id: o.id, title: o.title, days: o.days, planName: o.plan.name, open: o.registrationsOpen })) : [],
    featured
  });
});

r.get('/assessments', async (req, res) => {
  const assessments = await prisma.assessment.findMany({
    where: { status: 'PUBLISHED' }, orderBy: { title: 'asc' },
    select: { id: true, title: true, description: true, specialization: true, durationMin: true, attempts: true }
  });
  res.json({ assessments });
});

r.get('/taxonomies', async (req, res) => {
  const [skills, specializations] = await Promise.all([
    prisma.skill.findMany({ where: { active: true }, orderBy: { name: 'asc' } }),
    prisma.specialization.findMany({ where: { active: true }, orderBy: { name: 'asc' } })
  ]);
  res.json({ skills: skills.map((s) => s.name), specializations: specializations.map((s) => s.name) });
});

export default r;
