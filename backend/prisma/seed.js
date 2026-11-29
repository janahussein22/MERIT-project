import 'dotenv/config';
import bcrypt from 'bcryptjs';
import prisma from '../src/lib/prisma.js';
import { ensureBaseData } from '../src/lib/bootstrap.js';
import { calculateMatch } from '../src/services/matching.js';

await ensureBaseData();
const pw = await bcrypt.hash('Password123', 12);

async function user(email, name, role, extra = {}) {
  return prisma.user.upsert({ where: { email }, update: {}, create: { email, name, role, passwordHash: pw, ...extra } });
}
async function skill(name) {
  return prisma.skill.upsert({ where: { name }, update: {}, create: { name } });
}

// Taxonomies
for (const n of ['Software Engineering', 'Data & Analytics', 'Quality Control', 'Quality Assurance', 'Regulatory Affairs', 'Pharmacovigilance', 'Sales & Marketing']) {
  await prisma.specialization.upsert({ where: { name: n }, update: {}, create: { name: n } });
}
const skills = {};
for (const n of ['JavaScript', 'HTML', 'CSS', 'React', 'Node.js', 'Express', 'SQL', 'Python', 'Git', 'GMP', 'HPLC', 'Regulatory Affairs', 'Pharmacovigilance', 'Excel']) skills[n] = await skill(n);

// Plans, add-ons, trial offer
async function plan(name, data) {
  return (await prisma.plan.findFirst({ where: { name } })) || prisma.plan.create({ data: { name, status: 'ACTIVE', ...data } });
}
const starter = await plan('Starter', { description: 'For small teams hiring occasionally.', priceCents: 0, liveJobs: 3, seats: 3, cvUnlocks: 5 });
const growth = await plan('Growth', { description: 'For growing hiring teams.', priceCents: 4900, liveJobs: 10, seats: 10, cvUnlocks: 50 });
await plan('Enterprise', { description: 'High volume hiring.', priceCents: 19900, liveJobs: 50, seats: 50, cvUnlocks: 500 });
if (!(await prisma.addon.findFirst({ where: { name: '10 CV unlock credits' } }))) {
  await prisma.addon.create({ data: { name: '10 CV unlock credits', kind: 'CREDITS', credits: 10, priceCents: 1900 } });
  await prisma.addon.create({ data: { name: 'Featured employer (30 days)', kind: 'FEATURE', credits: 0, priceCents: 2900 } });
}
if (!(await prisma.trialOffer.findFirst())) {
  await prisma.trialOffer.create({ data: { title: '14-day Growth trial', planId: growth.id, days: 14, isPublic: true, visible: true, registrationsOpen: true } });
}

// People
await user('admin@hirebridge.local', 'MERIT Admin', 'ADMIN');
const ownerRole = await prisma.companyRole.findUnique({ where: { name: 'Owner' } });
const recruiterRole = await prisma.companyRole.findUnique({ where: { name: 'Recruiter' } });

let technova = await prisma.company.findFirst({ where: { name: 'TechNova' } });
if (!technova) {
  const owner = await user('company@hirebridge.local', 'TechNova HR', 'COMPANY');
  technova = await prisma.company.create({
    data: { name: 'TechNova', description: 'A growing software company building useful digital products.', location: 'Cairo', website: 'https://example.com', verification: 'VERIFIED', featured: true }
  });
  await prisma.companyMember.create({ data: { companyId: technova.id, userId: owner.id, roleId: ownerRole.id, isOwner: true } });
  const member = await user('recruiter@hirebridge.local', 'Omar Recruiter', 'COMPANY');
  await prisma.companyMember.create({ data: { companyId: technova.id, userId: member.id, roleId: recruiterRole.id } });
  await prisma.subscription.create({ data: { companyId: technova.id, planId: growth.id, status: 'ACTIVE', endsAt: new Date(Date.now() + 30 * 86400000) } });
  await prisma.invoice.create({ data: { companyId: technova.id, description: 'Plan: Growth (v1), test payment', amountCents: 4900 } });
}

if (!(await prisma.company.findFirst({ where: { name: 'Nile Pharma' } }))) {
  const owner2 = await user('owner2@hirebridge.local', 'Nile Pharma HR', 'COMPANY');
  const c2 = await prisma.company.create({ data: { name: 'Nile Pharma', description: 'Pharmaceutical manufacturer (waiting for verification).', location: 'Giza' } });
  await prisma.companyMember.create({ data: { companyId: c2.id, userId: owner2.id, roleId: ownerRole.id, isOwner: true } });
}

const cand = await user('candidate@hirebridge.local', 'Sara Ahmed', 'CANDIDATE', {
  candidate: { create: { headline: 'Computer Science Student', location: 'Giza', bio: 'CS student interested in software engineering and data.', specialization: 'Software Engineering', searchable: true, allowCvUnlock: true } }
});
const candidate = await prisma.candidateProfile.findUnique({ where: { userId: cand.id } });
for (const n of ['JavaScript', 'React', 'SQL']) {
  await prisma.candidateSkill.upsert({ where: { candidateId_skillId: { candidateId: candidate.id, skillId: skills[n].id } }, update: {}, create: { candidateId: candidate.id, skillId: skills[n].id } });
}
await user('candidate2@hirebridge.local', 'Mona Hassan', 'CANDIDATE', {
  candidate: { create: { headline: 'QC Analyst', location: 'Cairo', specialization: 'Quality Control' } }
});

// Jobs
async function job(title, data, skillNames) {
  let j = await prisma.job.findFirst({ where: { companyId: technova.id, title } });
  if (!j) j = await prisma.job.create({ data: { companyId: technova.id, title, status: 'PUBLISHED', publishedAt: new Date(), ...data, skills: { create: skillNames.map((n) => ({ skillId: skills[n].id })) } } });
  return j;
}
const fullstack = await job('Junior Full Stack Developer', {
  description: 'Build responsive web experiences and REST APIs with a collaborative engineering team.',
  requirements: 'Good knowledge of JavaScript. Familiarity with React and SQL is a plus.',
  specialization: 'Software Engineering', location: 'Cairo', type: 'FULL_TIME', workMode: 'HYBRID', salaryMin: 12000, salaryMax: 18000
}, ['JavaScript', 'React', 'Node.js', 'SQL']);
await job('QC Analyst', {
  description: 'Perform routine quality control testing of raw materials and finished products.',
  requirements: 'Degree in pharmacy or chemistry. HPLC experience preferred.',
  specialization: 'Quality Control', location: 'Giza', type: 'FULL_TIME', workMode: 'ONSITE'
}, ['GMP', 'HPLC']);

if (!(await prisma.application.findFirst({ where: { candidateId: cand.id, jobId: fullstack.id } }))) {
  const full = await prisma.candidateProfile.findUnique({ where: { id: candidate.id }, include: { skills: { include: { skill: true } } } });
  const m = calculateMatch(full.skills, await prisma.jobSkill.findMany({ where: { jobId: fullstack.id }, include: { skill: true } }));
  await prisma.application.create({
    data: {
      candidateId: cand.id, jobId: fullstack.id, coverNote: 'I would love to join the team.',
      events: { create: { stage: 'APPLIED', actorId: cand.id } },
      aiAnalysis: { create: { score: m.score, matchingSkills: JSON.stringify(m.matchingSkills), missingSkills: JSON.stringify(m.missingSkills), explanation: m.explanation } }
    }
  });
}

// Assessment
if (!(await prisma.assessment.findFirst({ where: { title: 'JavaScript Basics' } }))) {
  await prisma.assessment.create({
    data: {
      groupKey: 'seed-js-basics', title: 'JavaScript Basics', description: 'Short quiz on JavaScript fundamentals.', specialization: 'Software Engineering',
      durationMin: 10, attempts: 2, passMark: 60, status: 'PUBLISHED',
      questions: { create: [
        { text: 'Which keyword declares a block-scoped variable?', options: JSON.stringify(['var', 'let', 'define', 'dim']), correctIndex: 1 },
        { text: 'What does "===" check?', options: JSON.stringify(['Value only', 'Type only', 'Value and type', 'Reference only']), correctIndex: 2 },
        { text: 'Which method adds an item to the end of an array?', options: JSON.stringify(['push', 'pop', 'shift', 'concat']), correctIndex: 0 }
      ] }
    }
  });
}

console.log('Seed complete.\nDemo accounts (password: Password123):\n  admin@hirebridge.local\n  company@hirebridge.local (owner of TechNova)\n  recruiter@hirebridge.local (TechNova member)\n  owner2@hirebridge.local (Nile Pharma, pending verification)\n  candidate@hirebridge.local\n  candidate2@hirebridge.local');
await prisma.$disconnect();
