import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import prisma from '../lib/prisma.js';
import { parse, bad, conflict, notFound, forbidden, HttpError } from '../lib/http.js';
import { auth } from '../middleware/auth.js';
import { rolePerms } from '../lib/perms.js';
import { notify, companyUserIds } from '../lib/notify.js';

const r = Router();
const sign = (u) => jwt.sign({ id: u.id, role: u.role }, process.env.JWT_SECRET, { expiresIn: '7d' });

export async function publicUser(u) {
  const out = { id: u.id, name: u.name, email: u.email, role: u.role, status: u.status };
  if (u.role === 'COMPANY') {
    const m = await prisma.companyMember.findUnique({ where: { userId: u.id }, include: { company: true, role: true } });
    if (m) {
      out.company = { id: m.company.id, name: m.company.name, verification: m.company.verification, logoUrl: m.company.logoUrl };
      out.member = { isOwner: m.isOwner, billingAccess: m.isOwner || m.billingAccess, role: m.role.name, permissions: rolePerms(m.role) };
    }
  }
  return out;
}

const registerSchema = z.object({
  name: z.string().trim().min(2, 'is required').max(100),
  email: z.email('is not a valid email').transform((s) => s.toLowerCase()),
  password: z.string().min(8, 'must be at least 8 characters').max(100),
  role: z.enum(['CANDIDATE', 'COMPANY']),
  companyName: z.string().trim().max(150).optional(),
  inviteToken: z.string().max(100).optional()
});

r.post('/register', async (req, res) => {
  const d = parse(registerSchema, req.body);
  if (await prisma.user.findUnique({ where: { email: d.email } })) throw conflict('This email is already registered');
  const passwordHash = await bcrypt.hash(d.password, 12);

  let invite = null;
  if (d.inviteToken) {
    invite = await prisma.invitation.findUnique({ where: { token: d.inviteToken } });
    if (!invite || invite.status !== 'PENDING' || invite.expiresAt < new Date()) throw bad('This invitation is no longer valid');
    if (invite.email.toLowerCase() !== d.email) throw bad('Register with the email address the invitation was sent to');
  }

  let user;
  if (invite) {
    user = await prisma.user.create({ data: { name: d.name, email: d.email, passwordHash, role: 'COMPANY' } });
    await prisma.companyMember.create({ data: { companyId: invite.companyId, userId: user.id, roleId: invite.roleId } });
    await prisma.invitation.update({ where: { id: invite.id }, data: { status: 'ACCEPTED' } });
    await notify(await companyUserIds(invite.companyId, 'team.manage'), 'team.joined', { title: `${user.name} joined your team`, link: '/company/team' });
  } else if (d.role === 'COMPANY') {
    if (!d.companyName || d.companyName.length < 2) throw bad('companyName: is required');
    const owner = await prisma.companyRole.findUnique({ where: { name: 'Owner' } });
    if (!owner) throw new HttpError(500, 'Server is not initialised. Run the seed script');
    user = await prisma.user.create({ data: { name: d.name, email: d.email, passwordHash, role: 'COMPANY' } });
    const company = await prisma.company.create({ data: { name: d.companyName } });
    await prisma.companyMember.create({ data: { companyId: company.id, userId: user.id, roleId: owner.id, isOwner: true } });
  } else {
    user = await prisma.user.create({ data: { name: d.name, email: d.email, passwordHash, role: 'CANDIDATE', candidate: { create: {} } } });
  }
  res.status(201).json({ token: sign(user), user: await publicUser(user) });
});

r.post('/login', async (req, res) => {
  const { email, password } = parse(z.object({ email: z.string().max(200), password: z.string().max(100) }), req.body);
  const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) throw new HttpError(401, 'Invalid email or password');
  if (user.status === 'SUSPENDED') throw forbidden('Your account is suspended. Contact the platform administrator');
  if (user.status === 'BLOCKED') throw forbidden('Your account is blocked');
  res.json({ token: sign(user), user: await publicUser(user) });
});

r.get('/me', auth, async (req, res) => {
  res.json({ user: await publicUser(req.user) });
});

// Invitation links
r.get('/invitations/:token', async (req, res) => {
  const inv = await prisma.invitation.findUnique({ where: { token: req.params.token }, include: { company: true, role: true } });
  if (!inv || inv.status !== 'PENDING' || inv.expiresAt < new Date()) throw notFound('This invitation is no longer valid');
  res.json({ invitation: { email: inv.email, company: inv.company.name, role: inv.role.name } });
});

r.post('/invitations/:token/accept', auth, async (req, res) => {
  const inv = await prisma.invitation.findUnique({ where: { token: req.params.token } });
  if (!inv || inv.status !== 'PENDING' || inv.expiresAt < new Date()) throw notFound('This invitation is no longer valid');
  if (req.user.role !== 'COMPANY') throw forbidden('Only company accounts can join a team');
  if (inv.email.toLowerCase() !== req.user.email) throw forbidden('This invitation was sent to a different email address');
  if (await prisma.companyMember.findUnique({ where: { userId: req.user.id } })) throw conflict('You already belong to a company');
  await prisma.companyMember.create({ data: { companyId: inv.companyId, userId: req.user.id, roleId: inv.roleId } });
  await prisma.invitation.update({ where: { id: inv.id }, data: { status: 'ACCEPTED' } });
  await notify(await companyUserIds(inv.companyId, 'team.manage'), 'team.joined', { title: `${req.user.name} joined your team`, link: '/company/team' });
  res.json({ user: await publicUser(req.user) });
});

export default r;
