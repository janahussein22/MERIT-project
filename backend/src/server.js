import 'dotenv/config';
import app from './app.js';
import { ensureBaseData } from './lib/bootstrap.js';
import { startScheduler } from './lib/scheduler.js';

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 16) {
  console.error('JWT_SECRET is missing or too short. Set a long random value in backend/.env');
  process.exit(1);
}
const port = process.env.PORT || 5000;
try { await ensureBaseData(); }
catch (e) { console.error('Database is not ready. Did you run "npm run setup"?\n', e.message); process.exit(1); }
startScheduler();
app.listen(port, () => console.log(`MERIT API running on http://localhost:${port}`));
