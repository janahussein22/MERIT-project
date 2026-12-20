# Admin User Management and Audit Log Update

## Included changes

- Restored the **Audit Log** item in the Admin sidebar. The existing `/admin/audit` page and backend route are retained; no audit database model or existing audit-writing behavior was removed.
- Moved User Management status filtering (`ACTIVE`, `SUSPENDED`, `BLOCKED`) to the backend so the database applies the filter before returning results.
- Added backend pagination to User Management with a default page size of 50 and a maximum of 100 records per request.
- Added Previous/Next navigation and result counts to the User Management page while preserving search and role/status filters.
- Added entity filtering and pagination to the Audit Log endpoint and page, and made the table columns clearer (date/time, actor, action, record, details).
- Added Admin API tests for status filtering, invalid status values, and Audit Log pagination/entity filtering.

## Existing behavior preserved

- Company Verification routes and actions were not changed.
- Existing User Management actions and permission checks were not changed.
- Existing AuditLog schema and audit-writing calls were not changed.
- Candidate and Company panel source files were not changed.
- No Prisma schema or database migration is required.

## Validation

- `node --check frontend/js/admin.js` — passed.
- `node --check backend/src/routes/admin.js` — passed.
- `node --check backend/tests/admin.test.js` — passed.
- Full backend integration tests were not run in this workspace because dependencies/database environment were not available. Run `npm test` in the backend CI environment before merging.
