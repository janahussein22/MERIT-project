import prisma from './prisma.js';
import { getSettings } from './settings.js';
import { notify } from './notify.js';
import { finalizeIfExpired } from './attempts.js';

export async function sweep() {
  const s = await getSettings();
  const horizon = new Date(Date.now() + s.interviewReminderHours * 3600 * 1000);
  const due = await prisma.interview.findMany({
    where: { status: 'SCHEDULED', reminded: false, scheduledAt: { gt: new Date(), lte: horizon } },
    include: { application: { include: { job: true } } }
  });
  for (const iv of due) {
    await notify([iv.application.candidateId], 'interview.reminder', {
      title: 'Interview reminder',
      body: `Your interview for "${iv.application.job.title}" is on ${iv.scheduledAt.toLocaleString()}.`,
      link: `/candidate/application/${iv.applicationId}`
    });
    await prisma.interview.update({ where: { id: iv.id }, data: { reminded: true } });
  }
  const open = await prisma.assessmentAttempt.findMany({ where: { status: 'IN_PROGRESS' }, include: { assessment: true } });
  for (const a of open) await finalizeIfExpired(a);
}

export function startScheduler() {
  const run = () => sweep().catch((e) => console.error('Scheduler error:', e.message));
  setTimeout(run, 5000);
  setInterval(run, 5 * 60 * 1000).unref();
}
