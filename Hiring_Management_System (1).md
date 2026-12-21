# Hiring Management System
This document describes the design visible in the supplied source repository. Mermaid diagrams are maintained as text so they can be reviewed and updated with the code. The diagrams intentionally model the implemented architecture and do not imply that external services (SMTP, payment gateway, live AI provider, or store) are connected.

## 1. Architecture overview

MERIT uses a browser-based single-page frontend and a modular Express API. The browser calls JSON endpoints. The backend applies authentication and authorization, executes business logic, and accesses MariaDB through Prisma. A small in-process scheduler performs periodic maintenance work.

```mermaid
flowchart TB
  subgraph Client[Client tier]
    Browser[Browser]
    UI[HTML / CSS / Vanilla JavaScript SPA]
    Router[Hash router and shared API helpers]
    Browser --> UI --> Router
  end
  subgraph Server[Application tier]
    Express[Express application]
    Security[Helmet / CORS / rate limiting]
    Auth[JWT authentication]
    Routes[Public, Auth, Candidate, Company, Admin, Common routes]
    Services[Settings, permissions, notifications, audit, uploads, AI, matching]
    Scheduler[Five-minute scheduler]
    Express --> Security --> Auth --> Routes
    Routes --> Services
    Scheduler --> Services
  end
  subgraph Data[Data tier]
    Prisma[Prisma Client]
    MariaDB[(MariaDB)]
    Uploads[(Private candidate documents / public company logos)]
  end
  Router -->|HTTPS / JSON| Express
  Routes --> Prisma --> MariaDB
  Services --> Prisma
  Services --> Uploads
```

### 1.1 Architectural decisions

| Decision | Rationale / consequence |
|---|---|
| Vanilla JavaScript SPA | Keeps the frontend lightweight and deployable as static files; feature modules are separated by user area. |
| Express route modules | Separates public, authentication, candidate, company, admin, and shared API responsibilities. |
| Prisma ORM | Provides a typed data-access layer and a schema source of truth. |
| Relational MariaDB | Supports relationships and constraints across users, companies, jobs, applications, interviews, and assessments. |
| JWT plus database lookup | Allows stateless token transport while checking current account status and role from the database on requests. |
| Company context and permissions | Prevents company members from operating outside their company and assigned role. |
| Private CV storage | Prevents candidate documents from being exposed through public static hosting. |
| In-process scheduler | Simple for the current deployment; multiple backend instances would require coordination to avoid duplicate work. |

## 2. System context diagram

```mermaid
flowchart LR
  Visitor[Visitor] -->|Browse / register| MERIT((MERIT))
  Candidate[Candidate] -->|Profile, CV, applications, assessments| MERIT
  Company[Company owner / member] -->|Jobs, applicants, interviews, team| MERIT
  Admin[Platform admin] -->|Moderation and configuration| MERIT
  MERIT -->|In-app notifications| Candidate
  MERIT -->|In-app notifications| Company
  MERIT -->|In-app notifications| Admin
  Scheduler[Internal scheduler] -->|Reminder and expiry processing| MERIT
  DB[(MariaDB)] <-->|Persist and retrieve data| MERIT
  Email[SMTP provider — not connected] -. future integration .-> MERIT
  Payment[Payment gateway — not connected] -. future integration .-> MERIT
  AI[Production AI provider — mock currently] -. future integration .-> MERIT
```

## 3. Use-case model

```mermaid
flowchart TB
  V([Visitor])
  C([Candidate])
  CO([Company Owner / Member])
  A([Platform Admin])
  S([Scheduler])
  subgraph System[MERIT]
    U1((Browse jobs and companies))
    U2((Register / sign in))
    U3((Maintain profile and documents))
    U4((Save / apply to jobs))
    U5((Track applications and assessments))
    U6((Manage company profile and team))
    U7((Create and manage jobs))
    U8((Manage applicants and pipeline))
    U9((Schedule and manage interviews))
    U10((Search talent / unlock CV))
    U11((Verify companies))
    U12((Moderate jobs and users))
    U13((Manage platform settings))
    U14((Review audit log))
    U15((Send reminders / expire attempts))
  end
  V --> U1
  V --> U2
  C --> U2
  C --> U3
  C --> U4
  C --> U5
  CO --> U2
  CO --> U6
  CO --> U7
  CO --> U8
  CO --> U9
  CO --> U10
  A --> U11
  A --> U12
  A --> U13
  A --> U14
  S --> U15
```

## 4. Component diagram

```mermaid
flowchart TB
  subgraph Frontend[Frontend — frontend/]
    Index[index.html]
    Boot[boot.js]
    Core[core.js — router, API, helpers]
    Public[public.js]
    Candidate[candidate.js]
    Company[company.js]
    Admin[admin.js]
    Index --> Boot --> Core
    Core --> Public
    Core --> Candidate
    Core --> Company
    Core --> Admin
  end
  subgraph Backend[Backend — backend/src/]
    App[app.js]
    AuthRoutes[routes/auth.js]
    PublicRoutes[routes/public.js]
    CandidateRoutes[routes/candidate.js]
    CompanyRoutes[routes/company.js]
    AdminRoutes[routes/admin.js]
    CommonRoutes[routes/common.js]
    Middleware[middleware/auth.js and error.js]
    Lib[lib: settings, perms, notify, audit, upload, AI, scheduler]
    App --> Middleware
    App --> AuthRoutes
    App --> PublicRoutes
    App --> CandidateRoutes
    App --> CompanyRoutes
    App --> AdminRoutes
    App --> CommonRoutes
    AuthRoutes --> Lib
    CandidateRoutes --> Lib
    CompanyRoutes --> Lib
    AdminRoutes --> Lib
    CommonRoutes --> Lib
  end
  Frontend -->|/api requests| App
  Lib --> Prisma[lib/prisma.js]
  Prisma --> DB[(MariaDB)]
```

## 5. Deployment diagram

```mermaid
flowchart TB
  User[User browser] -->|HTTPS| Web[Web server / Nginx]
  Web -->|Static assets| Frontend[MERIT frontend]
  Web -->|API proxy / HTTPS| Node[Node.js + Express API]
  Node --> Prisma[Prisma Client]
  Prisma --> DB[(MariaDB)]
  Node --> Storage[(Server upload directory)]
  Node --> Timer[In-process scheduler]
  GitHub[GitHub repository and Actions] -. source validation / CI .-> Node
```

**Deployment note:** The source repository documents local startup and CI workflows. Production host-specific Nginx, service-unit, backup, and deployment automation configuration is not present in this ZIP. The diagram therefore shows the logical production topology, not a verified inventory of the live server. The public application URL supplied for this project is https://merit.pharmacores.com/.

## 6. Sequence diagrams

### 6.1 Sign in

```mermaid
sequenceDiagram
  actor User
  participant UI as Frontend
  participant API as Auth route
  participant DB as MariaDB / Prisma
  User->>UI: Enter email and password
  UI->>API: POST /api/auth/login
  API->>DB: Find user by email
  DB-->>API: User record and password hash
  API->>API: Compare password using bcrypt
  alt Credentials valid and account active
    API->>API: Sign JWT
    API-->>UI: Token and user information
    UI->>UI: Store session and route by role
  else Invalid / suspended / blocked
    API-->>UI: Authentication or access error
    UI-->>User: Display error
  end
```

### 6.2 Candidate applies to a job

```mermaid
sequenceDiagram
  actor Candidate
  participant UI as Candidate frontend
  participant API as Candidate route
  participant Auth as Auth middleware
  participant DB as Prisma / MariaDB
  Candidate->>UI: Select Apply
  UI->>API: POST /api/candidate/jobs/:id/apply
  API->>Auth: Validate bearer JWT
  Auth->>DB: Load current user and status
  DB-->>Auth: Active candidate
  Auth-->>API: Authenticated user
  API->>DB: Load job and check availability
  API->>DB: Check existing candidate/job application
  alt No existing application and job available
    API->>DB: Create Application and initial event
    DB-->>API: Created application
    API-->>UI: Success response
    UI-->>Candidate: Show application confirmation
  else Duplicate or unavailable
    API-->>UI: Validation/conflict response
    UI-->>Candidate: Explain why application was not created
  end
```

### 6.3 Company schedules an interview and reminder is sent

```mermaid
sequenceDiagram
  actor Recruiter as Company member
  participant UI as Company frontend
  participant API as Company route
  participant DB as Prisma / MariaDB
  participant Job as Background scheduler
  participant Notify as Notification service
  Recruiter->>UI: Schedule interview for application
  UI->>API: POST /api/company/applications/:id/interviews
  API->>API: Check company context and interviews.manage permission
  API->>DB: Verify application belongs to company
  API->>DB: Create scheduled Interview
  DB-->>API: Interview record
  API-->>UI: Created interview
  Note over Job,DB: Scheduler runs every five minutes
  Job->>DB: Find scheduled, unreminded interviews due within reminder horizon
  DB-->>Job: Due interviews and application/job details
  Job->>Notify: Notify candidate with interview details
  Notify->>DB: Apply event rule and create in-app notification
  Job->>DB: Set Interview.reminded = true
```

### 6.4 Admin changes a user status

```mermaid
sequenceDiagram
  actor Admin
  participant UI as Admin frontend
  participant API as Admin route
  participant Auth as Auth / role guard
  participant DB as Prisma / MariaDB
  participant Audit as Audit helper
  Admin->>UI: Choose Suspend or Block
  UI->>API: POST /api/admin/people/:id/:action
  API->>Auth: Validate JWT and Admin role
  Auth-->>API: Authorized Admin
  API->>API: Validate target and safety rules
  API->>DB: Update user status
  DB-->>API: Updated user
  API->>Audit: Record administrative action
  Audit->>DB: Insert AuditLog record
  API-->>UI: Success response
  UI-->>Admin: Refresh user row and status
```

## 7. Class / domain model

The following class diagram focuses on the principal business entities and relationships. The Prisma schema remains authoritative for complete field definitions and cardinalities.

```mermaid
classDiagram
  class User {
    +Int id
    +String name
    +String email
    +String passwordHash
    +Role role
    +UserStatus status
  }
  class Company {
    +Int id
    +String name
    +Verification verification
    +Boolean featured
  }
  class CompanyRole {
    +Int id
    +String name
    +String permissions
    +Boolean isSystem
  }
  class CompanyMember {
    +Int id
    +Boolean isOwner
    +Boolean billingAccess
  }
  class CandidateProfile {
    +Int id
    +String headline
    +Boolean searchable
    +Boolean allowCvUnlock
  }
  class CandidateDocument {
    +Int id
    +String name
    +String path
    +Int size
    +String mime
  }
  class Job {
    +Int id
    +String title
    +JobStatus status
    +DateTime closingDate
  }
  class Application {
    +Int id
    +Stage stage
    +DateTime appliedAt
  }
  class ApplicationEvent {
    +Int id
    +Stage stage
    +DateTime createdAt
  }
  class Interview {
    +Int id
    +DateTime scheduledAt
    +InterviewMode mode
    +InterviewStatus status
    +Boolean reminded
  }
  class Assessment {
    +Int id
    +String groupKey
    +Int version
    +AssessStatus status
  }
  class AssessmentAssignment
  class AssessmentAttempt {
    +Int id
    +AttemptStatus status
    +Int score
  }
  class Notification
  class NotificationRule
  class AuditLog
  User "1" --> "0..1" CandidateProfile
  User "1" --> "0..1" CompanyMember
  Company "1" --> "0..*" CompanyMember
  CompanyRole "1" --> "0..*" CompanyMember
  CandidateProfile "1" --> "0..*" CandidateDocument
  Company "1" --> "0..*" Job
  User "1" --> "0..*" Application : candidate
  Job "1" --> "0..*" Application
  CandidateDocument "0..1" --> "0..*" Application
  Application "1" --> "0..*" ApplicationEvent
  Application "1" --> "0..*" Interview
  Assessment "1" --> "0..*" AssessmentAssignment
  AssessmentAssignment "0..1" --> "0..*" AssessmentAttempt
  User "1" --> "0..*" Notification
  User "0..1" --> "0..*" AuditLog : actorId (logical)
```

## 8. State models

### 8.1 Company verification lifecycle

```mermaid
stateDiagram-v2
  [*] --> PENDING
  PENDING --> VERIFIED: Approve
  PENDING --> REJECTED: Reject
  VERIFIED --> REVOKED: Revoke
  REVOKED --> VERIFIED: Restore
  REJECTED --> PENDING: New review / resubmission (if supported by workflow)
```

### 8.2 Job lifecycle

```mermaid
stateDiagram-v2
  [*] --> DRAFT
  DRAFT --> PENDING_REVIEW: Publish when review is enabled
  DRAFT --> PUBLISHED: Publish when review is not required and checks pass
  PENDING_REVIEW --> PUBLISHED: Admin approves
  PENDING_REVIEW --> REJECTED: Admin rejects
  REJECTED --> DRAFT: Company edits / retries (where supported)
  PUBLISHED --> CLOSED: Company closes or system closes by policy
  PUBLISHED --> CLOSED: Closing-date policy
```

### 8.3 Application pipeline

```mermaid
stateDiagram-v2
  [*] --> APPLIED
  APPLIED --> SHORTLISTED
  SHORTLISTED --> INTERVIEW
  INTERVIEW --> OFFER
  OFFER --> HIRED
  APPLIED --> REJECTED
  SHORTLISTED --> REJECTED
  INTERVIEW --> REJECTED
  OFFER --> REJECTED
  APPLIED --> WITHDRAWN
  SHORTLISTED --> WITHDRAWN
  INTERVIEW --> WITHDRAWN
```

## 9. Data architecture

### 9.1 Main relationship groups

- Identity and access: `User`, `CompanyRole`, `CompanyMember`, `Invitation`.
- Candidate profile: `CandidateProfile`, `CandidateDocument`, `Education`, `Experience`, `Certification`, `CandidateSkill`, `Skill`, `Specialization`.
- Recruitment: `Company`, `Job`, `JobSkill`, `SavedJob`, `Application`, `ApplicationEvent`, `ApplicationNote`, `Interview`, `CvUnlock`.
- Assessment: `Assessment`, `AssessmentQuestion`, `AssessmentAssignment`, `AssessmentAttempt`.
- Platform operations: `Notification`, `NotificationRule`, `EmailLog`, `Setting`, `AuditLog`, `AiTask`, `AiUsage`.
- Commercial: `Plan`, `Subscription`, `Addon`, `TrialOffer`, `Invoice`, `RefundRequest`.

### 9.2 Data integrity controls

- Unique user email.
- Unique company membership per user.
- Unique candidate/job application.
- Composite primary key for saved job and candidate skill links.
- Unique company/candidate-profile CV unlock.
- Unique assessment group/version is not enforced as a composite schema constraint; versioning is handled by application logic.
- Foreign keys use cascade or set-null behaviour as declared in Prisma schema.

## 10. Security design

1. `auth` extracts a Bearer token, verifies JWT signature/expiry, then reloads the user from the database.
2. Suspended and blocked users are denied access by middleware.
3. Route-level role checks protect platform-admin endpoints.
4. Company context loads the authenticated user's membership and role; permission middleware checks the requested company capability.
5. Company data access is scoped by company ID in route logic.
6. CVs are not mounted as public static files; authenticated download routes control access.
7. Passwords are hashed with bcryptjs.
8. Helmet, CORS, and API/login/register rate limits are configured in `app.js`.
9. Frontend output is escaped through shared helpers; API input validation is applied in route handlers.
10. Selected admin actions write audit records using `backend/src/lib/audit.js`.

## 11. Operational design

- Startup validates `JWT_SECRET`, runs base-data bootstrap, starts the scheduler, and listens on `PORT` (default 5000).
- `GET /api/health` checks API process response.
- `GET /api/status` additionally checks database connectivity.
- Scheduler starts shortly after process startup and then runs every five minutes.
- CI workflows install dependencies, generate Prisma Client, prepare a disposable MariaDB database, seed data, and run tests. The candidate workflow also runs a production dependency audit on pushes to `main`.

## 12. Design limitations and future improvements

- Replace in-process scheduling with a distributed/centralized job runner if the API is horizontally scaled.
- Add an outbox or durable queue for notification delivery and retries.
- Add real SMTP, AI, payment, and store integrations only after credentials, privacy, error handling, and operational requirements are approved.
- Add upload malware scanning and content-disarm/reconstruction where appropriate.
- Consider object storage for uploaded documents as scale and retention requirements grow.
- Add explicit API versioning and OpenAPI/Swagger generation.
- Add structured logging, metrics, tracing, alerting, backup automation, and tested restore procedures.
