import prisma from './prisma.js';
import { ALL_PERMS } from './perms.js';
import { AI_TASKS } from './ai.js';

export const RULES = [
  ['application.received', 'A candidate applied to a job', true, true],
  ['application.stage', 'Application status changed', true, true],
  ['application.withdrawn', 'A candidate withdrew an application', true, false],
  ['interview.scheduled', 'An interview was scheduled', true, true],
  ['interview.changed', 'An interview was rescheduled or cancelled', true, true],
  ['interview.reminder', 'Interview reminder', true, true],
  ['assessment.assigned', 'An assessment was assigned', true, true],
  ['assessment.completed', 'A candidate completed an assessment', true, false],
  ['company.decision', 'Company verification decision', true, true],
  ['job.decision', 'Job review decision', true, true],
  ['team.invited', 'Team invitation', false, true],
  ['team.joined', 'A member joined the team', true, false],
  ['billing.refund', 'Refund decision', true, true]
];

export const SYSTEM_ROLES = [
  { name: 'Owner', description: 'Full access. Cannot be changed.', isSystem: true, permissions: ALL_PERMS },
  { name: 'Recruiter', description: 'Manages jobs, applicants and interviews.', permissions: ['jobs.manage', 'applications.view', 'applications.manage', 'interviews.manage', 'assessments.manage', 'talent.view'] },
  { name: 'Hiring Manager', description: 'Reviews applicants and writes interview reports.', permissions: ['applications.view', 'applications.manage', 'interviews.manage', 'analytics.view'] },
  { name: 'Viewer', description: 'Read-only access to applicants.', permissions: ['applications.view'] }
];

export async function ensureBaseData() {
  for (const r of SYSTEM_ROLES) {
    await prisma.companyRole.upsert({
      where: { name: r.name },
      update: r.isSystem ? { permissions: JSON.stringify(r.permissions), isSystem: true } : {},
      create: { name: r.name, description: r.description, isSystem: !!r.isSystem, permissions: JSON.stringify(r.permissions) }
    });
  }
  for (const [event, label, inApp, email] of RULES) {
    await prisma.notificationRule.upsert({ where: { event }, update: {}, create: { event, label, inApp, email } });
  }
  for (const t of AI_TASKS) {
    await prisma.aiTask.upsert({ where: { key: t.key }, update: { label: t.label }, create: { key: t.key, label: t.label, enabled: false } });
  }
}
