import prisma from './prisma.js';

export async function audit(req, action, entity, entityId, detail) {
  await prisma.auditLog.create({
    data: {
      actorId: req?.user?.id ?? null,
      actorName: req?.user ? `${req.user.name} <${req.user.email}>` : null,
      action,
      entity: entity ?? null,
      entityId: entityId != null ? String(entityId) : null,
      detail: detail ? String(detail).slice(0, 2000) : null
    }
  });
}
