import prisma from './prisma.js';
import { rolePerms } from './perms.js';

const FRONT = process.env.FRONTEND_URL || 'http://localhost:5500';

export async function sendEmail(to, subject, body) {
  // Emails are captured in the database (Admin > Notifications > captured emails).
  // Plug a real SMTP transport in here when you want actual delivery.
  await prisma.emailLog.create({ data: { toEmail: to, subject, body } });
}

export async function notify(userIds, event, { title, body, link }) {
  const ids = [...new Set(userIds.filter(Boolean))];
  if (!ids.length) return;
  const rule = await prisma.notificationRule.findUnique({ where: { event } });
  const inApp = rule ? rule.inApp : true;
  const email = rule ? rule.email : false;
  const users = await prisma.user.findMany({ where: { id: { in: ids } } });
  const adminIds = users.filter((u) => u.role === 'ADMIN').map((u) => u.id);
  const adminPreferenceRows = adminIds.length
    ? await prisma.setting.findMany({ where: { key: { in: adminIds.map((id) => `adminNotificationPreferences:${id}`) } } })
    : [];
  const adminPreferences = new Map(adminPreferenceRows.map((row) => [row.key, (() => {
    try { return JSON.parse(row.value); } catch { return {}; }
  })()]));

  for (const u of users) {
    // Personal Admin preferences override the platform-wide event rule for Admin recipients only.
    const personal = u.role === 'ADMIN' ? adminPreferences.get(`adminNotificationPreferences:${u.id}`) : null;
    const shouldNotifyInApp = personal && typeof personal.inApp === 'boolean' ? personal.inApp : inApp;
    const shouldEmail = personal && typeof personal.email === 'boolean' ? personal.email : email;
    if (shouldNotifyInApp) await prisma.notification.create({ data: { userId: u.id, type: event, title, body: body || null, link: link || null } });
    if (shouldEmail) await sendEmail(u.email, title, `${body || ''}${link ? `\n\nOpen: ${FRONT}/#${link}` : ''}`.trim());
  }
}

export async function companyUserIds(companyId, perm) {
  const members = await prisma.companyMember.findMany({ where: { companyId }, include: { role: true } });
  return members.filter((m) => m.isOwner || !perm || rolePerms(m.role).includes(perm)).map((m) => m.userId);
}
