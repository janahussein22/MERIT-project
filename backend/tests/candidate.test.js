import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Match MERIT CI's disposable database. Never run against a live DB.
assert.equal(process.env.GITHUB_ACTIONS, 'true', 'Run on GitHub Actions only');
assert.equal(process.env.NODE_ENV, 'test');
assert.equal(process.env.DATABASE_URL, 'mysql://root:root@127.0.0.1:3306/merit_test');
const uploads = await mkdtemp(join(tmpdir(), 'merit-candidate-ci-'));
process.env.UPLOAD_DIR = uploads;
const { default: app } = await import('../src/app.js');
const { default: prisma } = await import('../src/lib/prisma.js');
let server, base, candidate, other, admin, job;
const password = 'Candidate-CI-Only123!';
async function api(method, path, status, token, body) {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  const form = body instanceof FormData;
  if (body !== undefined && !form) headers['content-type'] = 'application/json';
  const response = await fetch(base + path, { method, headers,
    body: body === undefined ? undefined : form ? body : JSON.stringify(body),
    signal: AbortSignal.timeout(15000) });
  const text = await response.text();
  assert.equal(response.status, status, `${method} ${path}: ${text}`);
  return response.headers.get('content-type')?.includes('application/json') ? JSON.parse(text) : text;
}
const c = (method, path, status = 200, body, token = candidate.token) => api(method, '/api/candidate' + path, status, token, body);
async function register() {
  return api('POST', '/api/auth/register', 201, null, { name: 'Candidate CI', email: `candidate-${randomUUID()}@example.com`, password, role: 'CANDIDATE' });
}
before(async () => {
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = `http://127.0.0.1:${server.address().port}`;
  candidate = await register();
  other = await register();
  admin = await api('POST', '/api/auth/login', 200, null, { email: 'admin@hirebridge.local', password: 'Password123' });
  job = await prisma.job.findFirstOrThrow({ where: { title: 'Junior Full Stack Developer', status: 'PUBLISHED', company: { verification: 'VERIFIED' } } });
});
after(async () => {
  try { if (server) await new Promise(resolve => server.close(resolve)); }
  finally { await prisma.$disconnect(); await rm(uploads, { recursive: true, force: true }); }
});
test('Candidate 01: register, login and invalid password', async () => {
  assert.equal(candidate.user.role, 'CANDIDATE');
  assert.ok(candidate.token);
  const login = await api('POST', '/api/auth/login', 200, null, { email: candidate.user.email, password });
  assert.equal(login.user.id, candidate.user.id);
  await api('POST', '/api/auth/login', 401, null, { email: candidate.user.email, password: 'incorrect' });
});
test('Candidate 02: authentication and role restrictions', async () => {
  await c('GET', '/profile', 401, undefined, null);
  await c('GET', '/profile', 401, undefined, 'invalid');
  await c('GET', '/profile', 403, undefined, admin.token);
});
test('Candidate 03: dashboard contract', async () => {
  const d = await c('GET', '/dashboard');
  assert.ok(d.completeness >= 0 && d.completeness <= 100);
  for (const key of ['profileChecklist','recommended','recent','interviews']) assert.ok(Array.isArray(d[key]), key);
});
test('Candidate 04: update profile and persistence', async () => {
  await c('PUT', '/profile', 200, { headline: 'CI Software Engineer', location: 'Cairo', specialization: 'Software Engineering' });
  const { profile } = await c('GET', '/profile');
  assert.equal(profile.headline, 'CI Software Engineer');
  assert.equal(profile.location, 'Cairo');
});
test('Candidate 05: skills deduplication', async () => {
  const { skills } = await c('PUT', '/skills', 200, { skills: ['JavaScript','javascript','SQL'] });
  assert.deepEqual(skills.map(x => x.toLowerCase()).sort(), ['javascript','sql']);
  const { profile } = await c('GET', '/profile');
  assert.equal(profile.skills.length, 2);
});
const education = { institution: 'CI University', degree: 'Bachelor', field: 'CS', startYear: 2022, endYear: 2026 };
const experience = { company: 'CI Company', title: 'Intern', startYear: 2024, endYear: 2025 };
for (const [label, route, payload, field, value] of [
  ['06','educations',education,'field','Software Engineering'],
  ['08','experiences',experience,'title','Developer'],
  ['10','certifications',{ name:'CI Certificate', issuer:'CI Academy', year:2025 },'name','Updated Certificate']
]) {
  test(`Candidate ${label}: ${route} create, edit, ownership, delete`, async () => {
    const { item } = await c('POST', `/${route}`, 201, payload);
    const path = `/${route}/${item.id}`;
    const changed = { ...payload, [field]: value };
    assert.equal((await c('PUT', path, 200, changed)).item[field], value);
    await c('PUT', path, 404, changed, other.token);
    await c('DELETE', path, 200, undefined, other.token);
    assert.ok((await c('GET', '/profile')).profile[route].some(x => x.id === item.id));
    await c('DELETE', path);
    assert.ok(!(await c('GET', '/profile')).profile[route].some(x => x.id === item.id));
  });
}
for (const [label, route, payload] of [['07','educations',education],['09','experiences',experience]]) {
  test(`Candidate ${label}: ${route} rejects reversed years on create and edit`, async () => {
    const invalid = { ...payload, startYear:2026, endYear:2022 };
    await c('POST', `/${route}`, 400, invalid);
    const { item } = await c('POST', `/${route}`, 201, payload);
    await c('PUT', `/${route}/${item.id}`, 400, invalid);
    await c('DELETE', `/${route}/${item.id}`);
  });
}
test('Candidate 11: privacy settings and type validation', async () => {
  const data = await c('PUT', '/privacy', 200, { searchable:false, allowCvUnlock:false });
  assert.equal(data.searchable, false);
  assert.equal(data.allowCvUnlock, false);
  await c('PUT', '/privacy', 400, { searchable:'yes', allowCvUnlock:false });
  assert.equal((await c('GET','/profile')).profile.searchable, false);
});
test('Candidate 12: CV generation, rename, preview, owner-only access and deletion', async () => {
  const { document } = await c('POST','/cv/build',201,{});
  const path = `/documents/${document.id}`;
  assert.equal((await c('PUT',path,200,{ name:'CI CV' })).document.name,'CI CV.html');
  await c('PUT',path,400,{ name:'../invalid' });
  assert.match(await c('GET',path+'/preview'), /Candidate CI/);
  await c('GET',path+'/preview',404,undefined,other.token);
  await c('DELETE',path,404,undefined,other.token);
  await c('DELETE',path);
  assert.ok(!(await c('GET','/documents')).documents.some(x=>x.id===document.id));
});
test('Candidate 13: CV upload and false PDF rejection', async () => {
  const fake = new FormData();
  fake.append('file', new Blob(['not a PDF'],{type:'application/pdf'}),'fake.pdf');
  await c('POST','/documents',400,fake);
  const pdf = new FormData();
  pdf.append('file', new Blob(['%PDF-1.4\nCI signature fixture\n%%EOF'],{type:'application/pdf'}),'ci.pdf');
  const { document } = await c('POST','/documents',201,pdf);
  assert.equal(document.name,'ci.pdf');
  const list = await c('GET','/documents');
  const row = list.documents.find(x=>x.id===document.id);
  assert.ok(row.previewable);
  assert.ok(!Object.hasOwn(row,'path'));
  await c('DELETE',`/documents/${document.id}`);
});
test('Candidate 14: saved jobs are idempotent and removable', async () => {
  await c('POST',`/saved/${job.id}`);
  await c('POST',`/saved/${job.id}`);
  const saved = await c('GET','/saved');
  assert.equal(saved.ids.filter(x=>x===job.id).length,1);
  assert.ok(saved.jobs.some(x=>x.id===job.id && x.open));
  await c('DELETE',`/saved/${job.id}`);
  assert.ok(!(await c('GET','/saved')).ids.includes(job.id));
});
test('Candidate 15: apply, prevent duplicate, timeline, ownership and withdrawal', async () => {
  const { application, match } = await c('POST',`/jobs/${job.id}/apply`,201,{coverNote:'CI application'});
  const path = `/applications/${application.id}`;
  assert.equal(application.stage,'APPLIED');
  assert.equal(typeof match.score,'number');
  await c('POST',`/jobs/${job.id}/apply`,409,{});
  assert.ok((await c('GET','/applications')).applications.some(x=>x.id===application.id));
  assert.ok((await c('GET',path)).application.events.some(x=>x.stage==='APPLIED'));
  await c('GET',path,404,undefined,other.token);
  await c('POST',path+'/withdraw');
  const withdrawn = (await c('GET',path)).application;
  assert.equal(withdrawn.stage,'WITHDRAWN');
  assert.ok(withdrawn.events.some(x=>x.stage==='WITHDRAWN'));
  await c('POST',path+'/withdraw',400);
});
test('Candidate 16: assessment access, answers, grading and ownership', async () => {
  await c('PUT','/profile',200,{specialization:'Software Engineering'});
  const a = await prisma.assessment.findFirstOrThrow({where:{title:'JavaScript Basics',status:'PUBLISHED'},include:{questions:true}});
  assert.ok((await c('GET','/assessments')).assessments.some(x=>x.id===a.id));
  const started = await c('POST',`/assessments/${a.id}/start`,201,{});
  assert.equal(started.attempt.status,'IN_PROGRESS');
  assert.ok(started.questions.length>0);
  assert.ok(started.questions.every(q=>!Object.hasOwn(q,'correctIndex')));
  const path = `/attempts/${started.attempt.id}`;
  await c('GET',path,404,undefined,other.token);
  await c('PUT',path+'/answers',200,{answers:Object.fromEntries(a.questions.map(q=>[q.id,q.correctIndex]))});
  const {result} = await c('POST',path+'/submit');
  assert.equal(result.score,100);
  assert.equal(result.passed,true);
  assert.equal(result.status,'SUBMITTED');
});
