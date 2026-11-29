import jwt from 'jsonwebtoken';
import prisma from '../lib/prisma.js';
import { HttpError, forbidden } from '../lib/http.js';
import { rolePerms } from '../lib/perms.js';

function tokenOf(req) {
  const h = req.headers.authorization || '';
  return h.startsWith('Bearer ') ? h.slice(7) : null;
}

export async function auth(req, res, next) {
  const token = tokenOf(req);
  if (!token) throw new HttpError(401, 'Please sign in to continue');
  let payload;
  try { payload = jwt.verify(token, process.env.JWT_SECRET); }
  catch { throw new HttpError(401, 'Your session has expired. Please sign in again'); }
  const user = await prisma.user.findUnique({ where: { id: payload.id } });
  if (!user) throw new HttpError(401, 'Account not found');
  if (user.status === 'SUSPENDED') throw new HttpError(403, 'Your account is suspended. Contact the platform administrator');
  if (user.status === 'BLOCKED') throw new HttpError(403, 'Your account is blocked');
  req.user = user;
  next();
}

export const roles = (...allowed) => (req, res, next) => {
  if (!allowed.includes(req.user.role)) throw forbidden('You are not authorized for this action');
  next();
};

// Loads the company the signed-in person belongs to, and their permissions.
export async function companyCtx(req, res, next) {
  const member = await prisma.companyMember.findUnique({
    where: { userId: req.user.id },
    include: { company: true, role: true }
  });
  if (!member) throw forbidden('You are not a member of a company');
  req.member = member;
  req.company = member.company;
  req.perms = new Set(rolePerms(member.role));
  req.canBill = member.isOwner || member.billingAccess;
  next();
}

export const perm = (...needed) => (req, res, next) => {
  if (!needed.some((p) => req.perms.has(p))) throw forbidden('Your role does not allow this action');
  next();
};
