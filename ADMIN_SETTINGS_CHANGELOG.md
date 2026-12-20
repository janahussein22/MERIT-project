# Admin Settings development package

## Included changes

- Simplified Platform Settings UI to retain Talent Search, CV Unlock, Job Review, Auto-hide Jobs after closing date, and Interview Reminder.
- Removed Company Trials, Admin Trial Grants, Free Live Jobs, and Free Seats from the Settings UI only. Their backend settings, database values, and existing routes are intentionally retained for compatibility.
- Added Admin Profile read/update endpoints with validation, duplicate-email handling, and audit logging.
- Added Change Password endpoint with current-password verification, bcrypt hashing, and audit logging.
- Added per-admin notification preferences persisted in the existing Setting table, without a schema migration. Personal Admin preferences override global notification rules for Admin recipients only.
- Email preferences currently use the project's existing captured-email mechanism. Actual SMTP delivery is not configured in this project.
- Added Admin API tests for profile/preferences reads and input validation.

## Files changed

- `frontend/js/admin.js`
- `backend/src/routes/admin.js`
- `backend/src/lib/notify.js`
- `backend/tests/admin.test.js`

## Local validation

Syntax checks passed with Node.js:

```bash
node --check backend/src/routes/admin.js
node --check backend/src/lib/notify.js
node --check backend/tests/admin.test.js
node --check frontend/js/admin.js
```

The full test suite was not run in the packaging environment because dependencies were not installed (`backend/node_modules` was absent). Run `npm ci` and `npm test` from `backend/` before opening the PR.

## Deployment safety

No Prisma schema migration is required. Do not deploy directly from this ZIP. Review the changes on a feature branch, run the full test suite, open the normal PR, and let the existing CI/CD process deploy an approved `main` commit.
