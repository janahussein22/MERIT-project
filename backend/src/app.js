import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import prisma from './lib/prisma.js';
import { LOGO_DIR } from './lib/upload.js';
import { auth } from './middleware/auth.js';
import { notFoundHandler, errorHandler } from './middleware/error.js';
import authRoutes from './routes/auth.js';
import publicRoutes from './routes/public.js';
import candidateRoutes from './routes/candidate.js';
import companyRoutes from './routes/company.js';
import adminRoutes from './routes/admin.js';
import commonRoutes from './routes/common.js';

const app = express();
const origin = process.env.FRONTEND_URL ? process.env.FRONTEND_URL.split(',') : true;
const tooMany = { message: 'Too many requests. Please wait a minute and try again.' };

app.set('trust proxy', 1);
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({ origin }));
app.use(express.json({ limit: '1mb' }));
if (process.env.NODE_ENV !== 'test') app.use(morgan('dev'));
app.use('/api', rateLimit({ windowMs: 60 * 1000, limit: 300, message: tooMany, standardHeaders: true, legacyHeaders: false }));
app.use('/api/auth/login', rateLimit({ windowMs: 60 * 1000, limit: 60, message: tooMany }));
app.use('/api/auth/register', rateLimit({ windowMs: 60 * 1000, limit: 60, message: tooMany }));

// Only company logos are public. CVs are never served statically.
app.use('/uploads/logos', express.static(LOGO_DIR));

app.get('/api/health', (req, res) => res.json({ status: 'ok', app: 'MERIT API' }));
app.get('/api/status', async (req, res) => {
  let database = 'ok';
  try { await prisma.$queryRaw`SELECT 1`; } catch { database = 'error'; }
  res.status(database === 'ok' ? 200 : 503).json({ api: 'ok', database });
});

app.use('/api/auth', authRoutes);
app.use('/api/public', publicRoutes);
app.use('/api/candidate', candidateRoutes);
app.use('/api/company', companyRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api', auth, commonRoutes);

app.use(notFoundHandler);
app.use(errorHandler);
export default app;
