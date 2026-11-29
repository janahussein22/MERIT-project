# MERIT v2

Hiring platform with a public job marketplace, candidate area, company (employer) area and platform admin area.
Same stack as v1: HTML/CSS/vanilla JS frontend, Node.js + Express, MariaDB + Prisma, JWT + bcrypt.
v2 adds the PharmaHires feature set (see the feature map below).

## Requirements
- Node.js 20, 22 or 24 (Prisma 6 does not officially support newer versions)
- MariaDB 10.6+ (RHEL 9: `sudo dnf module enable mariadb:10.11 -y && sudo dnf install -y mariadb-server`)
- Python 3 (only to serve the frontend) or any static file server

## Quick start
```bash
# 1. Database (once)
sudo systemctl enable --now mariadb
sudo mariadb-upgrade                      # fixes "Cannot load from mysql.proc"
sudo mysql <<'SQL'
CREATE DATABASE IF NOT EXISTS hirebridge CHARACTER SET utf8mb4;
CREATE USER IF NOT EXISTS 'hirebridge_user'@'localhost' IDENTIFIED BY 'hirebridge_password';
GRANT ALL PRIVILEGES ON hirebridge.* TO 'hirebridge_user'@'localhost';
FLUSH PRIVILEGES;
SQL

# 2. Backend (once)
cd backend
cp .env.example .env                      # then set JWT_SECRET to a long random value
npm install
npm run setup                             # prisma generate + db push + seed demo data

# 3. Run (every time)
npm start                                 # API on http://localhost:5000
cd ../frontend && python3 -m http.server 5500   # site on http://localhost:5500
```
Or run `./start.sh` from the project folder to start both and open the browser.

The frontend talks to the API on the same host, port 5000. To change that, set `window.HB_API_ORIGIN`
in `frontend/index.html` before the scripts. `FRONTEND_URL` in `backend/.env` is the allowed CORS origin
(comma separated for several; leave it empty to allow any origin during development).

## Demo accounts (password `Password123`)
| Email | Role |
|---|---|
| admin@hirebridge.local | Platform admin |
| company@hirebridge.local | Owner of TechNova (verified, Growth plan) |
| recruiter@hirebridge.local | TechNova team member (Recruiter role, no billing access) |
| owner2@hirebridge.local | Owner of Nile Pharma (pending verification: use it to test approval) |
| candidate@hirebridge.local | Candidate with a profile and one application |
| candidate2@hirebridge.local | Second candidate (for isolation tests) |

## Feature map (from the PharmaHires test guide)
| Area | What is in v2 |
|---|---|
| Public | Job list with search and filters (only published jobs of verified companies), job page, verified-company page, Employers page with plans and trial band, public Assessments page, `/#/status`, responsive layout |
| Accounts | Register as candidate or company; company owner is created with the company; team invitations by link; suspended or blocked users are refused immediately |
| Candidate | Profile (summary, experience, education, certifications, skills with suggestions), up to 5 documents (5 MB, PDF/DOC/DOCX, content is checked, not just the name), CV builder, privacy switches, saved jobs, apply once per job, withdraw, status history, timed assessments with autosave and auto-finish, notifications, optional mock AI summary |
| Company | Registration and verification status, profile and logo, jobs (draft, publish, close, reopen, closing date, live-job limit), applicants, private notes, pipeline board, compare, interviews (schedule, reschedule, cancel, report that becomes read-only when finalised), assign assessments, talent search and CV unlock, analytics, team and roles, billing access (owner only), plan, trial, add-ons, invoices and refund requests, learning courses (simulated) |
| Admin | Dashboard, company verification (approve, reject, revoke, restore, featured logo), job review, all jobs (read-only), people (suspend, block, grant or remove admin; last admin protected), plans (versioned, activate, retire), roles, taxonomies, assessment bank (published versions are immutable, edits create a new version), subscriptions and refund decisions, trial offers and private grants, add-ons, notification rules and captured emails, AI switches and budget, settings, integrations, store integration (live store refused), audit log |
| Security | Every company query is scoped to the company (other companies get "not found"); admins cannot read CVs, applicants or notes; CVs are never served statically; output is escaped (no script injection); rate limiting; JWT checked against the database on each request; helmet headers |

## Intentionally simplified
- **Sign-in** is local email + password (bcrypt + JWT). The guide uses WordPress OIDC; that adapter is the part to replace later (`backend/src/routes/auth.js`, `middleware/auth.js`).
- **Email** is captured in the database (Admin > Notifications > captured emails). No SMTP is connected. Plug a transport into `backend/src/lib/notify.js` (`sendEmail`).
- **AI** is a mock provider that returns placeholder text (`backend/src/lib/ai.js`). Every task is off until an admin switches it on.
- **Payments** are test data only: buying a plan creates a test invoice. The store bridge is not implemented.
- **Learning** progress is simulated. **Virus scanning** is not available (the upload page says so).
- Talent search and CV unlock are **off by default**; an admin turns them on in Settings.

## Project layout
```
backend/prisma/schema.prisma   database model
backend/prisma/seed.js         demo data (safe to run again)
backend/src/routes/            auth, public, candidate, company, admin, common
backend/src/lib/               settings, permissions, notifications, entitlements, uploads, AI, scheduler
frontend/js/                   core (router, helpers), public, candidate, company, admin
```
A small background job (every 5 minutes) sends interview reminders and closes expired assessment attempts.

## Troubleshooting
- **"Failed to fetch"**: the backend is not running. Start it with `npm start` and check `http://localhost:5000/api/health`.
- **"The table `User` does not exist"**: run `npm run setup` (or `npx prisma db push`).
- **"Cannot load from mysql.proc"**: run `sudo mariadb-upgrade`, then `sudo systemctl restart mariadb`.
- **Prisma "Validation Error"**: do not edit `schema.prisma` into single-line blocks; each field needs its own line.
- **Upgrading from v1**: v2 changes the database model. Use a fresh database, or in MariaDB run `DROP DATABASE hirebridge; CREATE DATABASE hirebridge CHARACTER SET utf8mb4;` then `npm run setup`. v1 data is not migrated.
