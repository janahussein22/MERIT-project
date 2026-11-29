import prisma from './prisma.js';
import { getSettings } from './settings.js';

export async function entitlements(companyId) {
  const s = await getSettings();
  const sub = await prisma.subscription.findUnique({ where: { companyId }, include: { plan: true } });
  const live = sub && sub.plan && sub.status !== 'ENDED' && (!sub.endsAt || sub.endsAt > new Date());
  if (live) {
    return {
      plan: sub.plan, subscription: sub, isTrial: sub.isTrial, endsAt: sub.endsAt,
      liveJobs: sub.plan.liveJobs, seats: sub.plan.seats, cvUnlocks: sub.plan.cvUnlocks,
      cvUnlocksUsed: sub.cvUnlocksUsed, addonCredits: sub.addonCredits
    };
  }
  return {
    plan: null, subscription: sub, isTrial: false, endsAt: sub?.endsAt ?? null,
    liveJobs: s.freeLiveJobs, seats: s.freeSeats, cvUnlocks: 0,
    cvUnlocksUsed: sub?.cvUnlocksUsed ?? 0, addonCredits: sub?.addonCredits ?? 0
  };
}

export async function usage(companyId) {
  const [liveJobs, members, invites] = await Promise.all([
    prisma.job.count({ where: { companyId, status: { in: ['PUBLISHED', 'PENDING_REVIEW'] } } }),
    prisma.companyMember.count({ where: { companyId } }),
    prisma.invitation.count({ where: { companyId, status: 'PENDING', expiresAt: { gt: new Date() } } })
  ]);
  return { liveJobs, seats: members + invites, members, invites };
}
