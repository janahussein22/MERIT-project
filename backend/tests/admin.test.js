import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import app from '../src/app.js';

const ADMIN_EMAIL = 'admin@hirebridge.local';
const CANDIDATE_EMAIL = 'candidate@hirebridge.local';
const PASSWORD = 'Password123';

let server;
let baseUrl;
let adminToken;
let candidateToken;
let adminId;

async function request(path, { token, method = 'GET', body } = {}) {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await response.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { response, data };
}

async function login(email) {
  const { response, data } = await request('/api/auth/login', {
    method: 'POST',
    body: { email, password: PASSWORD }
  });
  assert.equal(response.status, 200, `Login failed for ${email}: ${JSON.stringify(data)}`);
  assert.ok(data.token, `No token returned for ${email}`);
  return data;
}

before(async () => {
  if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET must be set for tests');
  server = app.listen(0);
  await once(server, 'listening');
  baseUrl = `http://127.0.0.1:${server.address().port}`;

  const admin = await login(ADMIN_EMAIL);
  const candidate = await login(CANDIDATE_EMAIL);
  adminToken = admin.token;
  candidateToken = candidate.token;
  adminId = admin.user.id;
});

after(async () => {
  if (server) await new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
});

test('Admin APIs reject requests without a token', async () => {
  const { response, data } = await request('/api/admin/dashboard');
  assert.equal(response.status, 401);
  assert.match(data.message, /sign in/i);
});

test('Admin APIs reject an invalid token', async () => {
  const { response } = await request('/api/admin/dashboard', { token: 'not-a-valid-jwt' });
  assert.equal(response.status, 401);
});

test('Admin APIs reject an authenticated candidate', async () => {
  const { response, data } = await request('/api/admin/dashboard', { token: candidateToken });
  assert.equal(response.status, 403);
  assert.match(data.message, /not authorized/i);
});

test('Admin can read the dashboard and its statistics', async () => {
  const { response, data } = await request('/api/admin/dashboard', { token: adminToken });
  assert.equal(response.status, 200);
  for (const key of ['people', 'candidates', 'companies', 'pendingCompanies', 'jobs', 'liveJobs', 'pendingJobs', 'applications', 'interviews']) {
    assert.equal(typeof data.stats[key], 'number', `Expected numeric dashboard stat: ${key}`);
  }
});

test('Admin can access the main read-only Admin sections', async () => {
  const paths = [
    ['/api/admin/integrations', 'adapters'],
    ['/api/admin/settings', 'settings'],
    ['/api/admin/plans', 'plans'],
    ['/api/admin/roles', 'roles'],
    ['/api/admin/taxonomies/skills', 'terms'],
    ['/api/admin/taxonomies/specializations', 'terms'],
    ['/api/admin/notifications', 'rules'],
    ['/api/admin/ai', 'tasks'],
    ['/api/admin/companies', 'companies'],
    ['/api/admin/jobs', 'jobs'],
    ['/api/admin/people', 'people'],
    ['/api/admin/audit', 'logs'],
    ['/api/admin/assessments', 'assessments'],
    ['/api/admin/subscriptions', 'subscriptions'],
    ['/api/admin/trials', 'offers'],
    ['/api/admin/addons', 'addons'],
    ['/api/admin/store', 'url']
  ];

  for (const [path, key] of paths) {
    const { response, data } = await request(path, { token: adminToken });
    assert.equal(response.status, 200, `${path} failed: ${JSON.stringify(data)}`);
    assert.ok(data && Object.hasOwn(data, key), `${path} did not return expected property "${key}"`);
  }
});

test('Settings validation rejects a non-boolean value', async () => {
  const { response, data } = await request('/api/admin/settings', {
    token: adminToken,
    method: 'PUT',
    body: { talentSearch: 'yes' }
  });
  assert.equal(response.status, 400);
  assert.match(data.message, /talentSearch/);
});

test('Admin cannot suspend or block their own account', async () => {
  const { response, data } = await request(`/api/admin/people/${adminId}/suspend`, {
    token: adminToken,
    method: 'POST',
    body: {}
  });
  assert.equal(response.status, 400);
  assert.match(data.message, /own account/i);
});

test('Admin cannot reject a company that is already verified', async () => {
  const { response: listResponse, data: listData } = await request('/api/admin/companies?q=TechNova', { token: adminToken });
  assert.equal(listResponse.status, 200);
  const company = listData.companies.find((item) => item.name === 'TechNova');
  assert.ok(company, 'Expected seeded TechNova company fixture');
  assert.equal(company.verification, 'VERIFIED');

  const { response, data } = await request(`/api/admin/companies/${company.id}/reject`, {
    token: adminToken,
    method: 'POST',
    body: { note: 'Test rejection' }
  });
  assert.equal(response.status, 400);
  assert.match(data.message, /revoke a verified company/i);
});

test('Admin cannot grant admin rights to an existing company member', async () => {
  const { response: listResponse, data: listData } = await request('/api/admin/people?q=company%40hirebridge.local', { token: adminToken });
  assert.equal(listResponse.status, 200);
  const companyUser = listData.people.find((person) => person.email === 'company@hirebridge.local');
  assert.ok(companyUser, 'Expected seeded company owner fixture');

  const { response, data } = await request(`/api/admin/people/${companyUser.id}/grant-admin`, {
    token: adminToken,
    method: 'POST',
    body: {}
  });
  assert.equal(response.status, 400);
  assert.match(data.message, /company member cannot become an admin/i);
});

test('Admin cannot change the reserved system Owner role', async () => {
  const { response: listResponse, data: listData } = await request('/api/admin/roles', { token: adminToken });
  assert.equal(listResponse.status, 200);
  const ownerRole = listData.roles.find((role) => role.name === 'Owner');
  assert.ok(ownerRole, 'Expected seeded system Owner role');
  assert.equal(ownerRole.isSystem, true);

  const { response, data } = await request(`/api/admin/roles/${ownerRole.id}`, {
    token: adminToken,
    method: 'PUT',
    body: { name: 'Owner Updated', permissions: [] }
  });
  assert.equal(response.status, 403);
  assert.match(data.message, /system Owner role cannot be changed/i);
});

test('Admin can read their own profile and personal notification preferences', async () => {
  const { response: profileResponse, data: profileData } = await request('/api/admin/profile', { token: adminToken });
  assert.equal(profileResponse.status, 200);
  assert.equal(profileData.profile.id, adminId);
  assert.equal(typeof profileData.profile.name, 'string');
  assert.equal(typeof profileData.profile.email, 'string');
  assert.equal(Object.hasOwn(profileData.profile, 'passwordHash'), false);

  const { response: preferencesResponse, data: preferencesData } = await request('/api/admin/notification-preferences', { token: adminToken });
  assert.equal(preferencesResponse.status, 200);
  assert.equal(typeof preferencesData.preferences.inApp, 'boolean');
  assert.equal(typeof preferencesData.preferences.email, 'boolean');
});

test('Admin notification preferences reject non-boolean values', async () => {
  const { response, data } = await request('/api/admin/notification-preferences', {
    token: adminToken,
    method: 'PUT',
    body: { inApp: 'yes', email: false }
  });
  assert.equal(response.status, 400);
  assert.match(data.message, /inApp/);
});

test('Admin profile rejects invalid email addresses', async () => {
  const { response, data } = await request('/api/admin/profile', {
    token: adminToken,
    method: 'PUT',
    body: { name: 'Test Admin', email: 'not-an-email' }
  });
  assert.equal(response.status, 400);
  assert.match(data.message, /email/i);
});


test('Admin people filters include status and return pagination metadata', async () => {
  const { response, data } = await request('/api/admin/people?status=ACTIVE&limit=1&page=1', { token: adminToken });
  assert.equal(response.status, 200);
  assert.equal(data.people.length <= 1, true);
  assert.ok(data.people.every((person) => person.status === 'ACTIVE'));
  assert.equal(data.pagination.page, 1);
  assert.equal(data.pagination.limit, 1);
  assert.equal(typeof data.pagination.total, 'number');
  assert.equal(typeof data.pagination.totalPages, 'number');
});

test('Admin people rejects an unsupported status filter', async () => {
  const { response, data } = await request('/api/admin/people?status=UNKNOWN', { token: adminToken });
  assert.equal(response.status, 400);
  assert.match(data.message, /status/i);
});

test('Admin audit log supports entity filtering and pagination metadata', async () => {
  const { response, data } = await request('/api/admin/audit?entity=user&limit=5&page=1', { token: adminToken });
  assert.equal(response.status, 200);
  assert.ok(Array.isArray(data.logs));
  assert.equal(data.logs.length <= 5, true);
  assert.equal(data.pagination.page, 1);
  assert.equal(data.pagination.limit, 5);
  assert.equal(typeof data.pagination.total, 'number');
});
