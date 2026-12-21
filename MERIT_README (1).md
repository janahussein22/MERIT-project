# MERIT — Hiring Management System

**Live application:** https://merit.pharmacores.com/

## Introduction

MERIT is a web-based Hiring Management System that brings candidates and employers into one organised recruitment environment. The word *merit* refers to the quality of being good, deserving, or worthy of recognition. The name reflects the platform's aim: helping employers recognise suitable talent and helping candidates present their qualifications and potential.

MERIT supports the hiring journey from job discovery and application submission to applicant review, interviews, assessments, and recruitment follow-up. It provides separate workspaces for visitors, candidates, company teams, and platform administrators.

## Main users and responsibilities

- **Visitors** browse and search public job listings and employer information.
- **Candidates** maintain their professional profiles and CV documents, save jobs, apply, follow application progress, complete assigned assessments, and review notifications.
- **Company owners and members** manage company information, publish vacancies, review applicants, update recruitment stages, arrange interviews, and manage team access according to permissions.
- **Platform administrators** verify companies, moderate jobs, manage users and platform permissions, maintain shared skills and specialisations, configure platform settings, and review the Audit Log.

## How the hiring workflow works

1. A company registers and provides its employer information.
2. A platform administrator reviews the company verification request.
3. An authorised company member creates a vacancy and submits it for publication.
4. If job review is enabled, an administrator reviews the posting before it becomes public.
5. Candidates browse the marketplace, open job details, and submit applications.
6. The company reviews applicants and moves applications through its recruitment stages.
7. Where required, the company assigns an assessment or schedules an interview.
8. Candidates follow their application and assessment activity, while the company records recruitment progress.
9. Administrators supervise platform users, companies, jobs, settings, and administrative activity.

## Main features

### Public marketplace
- Browse published job opportunities.
- Search and filter job listings.
- View job details and public employer information.

### Candidate workspace
- Manage personal and professional profile information.
- Maintain skills, education, experience, and certifications.
- Upload, preview, and manage CV and supporting documents.
- Save jobs and submit applications.
- View application status and stage history.
- Complete assigned assessments within the allowed time.
- View and manage in-app notifications.

### Company workspace
- Manage company profile information.
- Create, edit, duplicate, publish, and close job postings.
- Review and filter applicants for the company's own jobs.
- Update application stages and add internal notes where permitted.
- Compare applicants.
- Schedule, reschedule, cancel, and record interviews.
- Assign assessments to applicants.
- Manage company team members and permissions.
- Use candidate search and CV access where platform settings and candidate consent allow it.

### Admin workspace
- View platform dashboard information.
- Review, approve, reject, revoke, restore, and feature company records.
- Review and moderate job postings.
- Search and filter users and manage account status.
- Manage platform roles and permissions.
- Maintain skills and specialisations.
- Manage platform settings and notification rules.
- Review the Audit Log.
- Manage the administrator's own profile, password, and notification preferences.

## Technology stack

| Layer | Technology |
|---|---|
| Frontend | HTML5, CSS3, vanilla JavaScript |
| Backend | Node.js, Express |
| Database | MariaDB / MySQL-compatible relational database |
| ORM | Prisma |
| Authentication | bcryptjs and JSON Web Tokens |
| File uploads | Multer and server-side document storage |
| Testing | Node.js built-in test runner |
| CI | GitHub Actions |

## Repository structure

```text
.
├── .github/workflows/       # Automated CI workflows
├── backend/
│   ├── prisma/              # Prisma schema and seed data
│   ├── src/
│   │   ├── routes/          # Authentication, public, candidate, company and admin APIs
│   │   ├── middleware/      # Authentication and error handling
│   │   ├── lib/             # Database, permissions, settings, notifications and audit
│   │   └── services/        # Shared business services
│   ├── tests/               # Backend tests
│   └── .env.example
├── frontend/
│   ├── index.html
│   ├── css/
│   └── js/
└── docs/                    # Project and technical documentation
```

## Local setup

### Prerequisites

- Node.js 20 or 22
- npm
- MariaDB 10.6+ or a compatible MySQL service
- A modern web browser
- Python 3 for the simple local frontend server (or another static server)

### 1. Prepare the database

Create a local database, for example:

```sql
CREATE DATABASE merit_hiring
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;
```

Use a local database account with permissions to create and update tables. Do not use production credentials for local development.

### 2. Configure and start the backend

From the repository root:

**Windows PowerShell**
```powershell
cd backend
Copy-Item .env.example .env
```

**macOS / Linux**
```bash
cd backend
cp .env.example .env
```

Edit `backend/.env` and set the database connection and a secure JWT secret. Example:

```env
DATABASE_URL="mysql://username:password@localhost:3306/merit_hiring"
JWT_SECRET="replace-this-with-a-long-random-secret"
PORT=5000
FRONTEND_URL="http://localhost:5500"
```

Then install dependencies and prepare the local database:

```bash
npm install
npm run setup
npm start
```

The backend normally starts at `http://localhost:5000`. Check `http://localhost:5000/api/health`.

### 3. Start the frontend

Open a second terminal at the repository root:

```bash
cd frontend
python -m http.server 5500
```

On systems where the command is `python3`, use:

```bash
python3 -m http.server 5500
```

Open `http://localhost:5500` in your browser.

### 4. Run tests

From the `backend` directory:

```bash
npm test
```

The test suite expects the test environment and database configuration described by the repository's test scripts and CI workflows. Use a separate test database; do not point tests at production data.

## Security and data handling

- Passwords are stored as hashes rather than plain text.
- Protected API requests require authentication.
- Company operations are restricted by company membership and assigned permissions.
- Candidate documents are accessed through protected routes.
- Candidate visibility and CV access are subject to platform settings and candidate consent.
- Do not commit `.env` files, credentials, or real candidate documents.

## Further documentation

The project documentation describes the hiring workflow, user responsibilities, functional requirements, business rules, and technical specifications. Keep the documentation aligned with the current source code when features or workflows change.
