import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let BASE = 'http://127.0.0.1:5000/api';

let token;
let passed = 0;
let failed = 0;
let skipped = 0;

async function api(path, method = 'GET', body, expected = 200) {
    const res = await fetch(BASE + path, {
        method,
        headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(10000)
    });

    assert.equal(res.status, expected,
        `${path}: HTTP ${res.status}, expected ${expected}`);

    return res.json();
}

async function test(name, fn) {
    try {
        await fn();
        console.log(`PASS: ${name}`);
        passed++;
    } catch (error) {
        console.log(`FAIL: ${name} - ${error.message}`);
        failed++;
    }
}

function skip(name) {
    console.log(`SKIP: ${name}`);
    skipped++;
}

async function run() {
    console.log('\n===== MERIT COMPANY PANEL TESTS =====\n');

    const status = await api('/status');
    assert.equal(status.database, 'ok');

    const login = await api('/auth/login', 'POST', {
        email: 'company@hirebridge.local',
        password: 'Password123'
    });

    assert.equal(login.user.role, 'COMPANY');
    assert.ok(login.token);
    token = login.token;

    console.log('\n1. COMPANY DASHBOARD');

    await test('Dashboard statistics', async () => {
        const d = await api('/company/dashboard');
        assert.ok(d.jobs);
        assert.ok(d.plan);
    });

    console.log('\n2. MY JOBS');

    await test('Get all jobs', async () => {
        const d = await api('/company/jobs');
        assert.ok(Array.isArray(d.jobs));
    });

    await test('Search jobs', async () => {
        const d = await api('/company/jobs?q=QA-NOMATCH-' + Date.now());
        assert.equal(d.jobs.length, 0);
    });

    await test('Filter published jobs', async () => {
        const d = await api('/company/jobs?status=PUBLISHED');
        assert.ok(d.jobs.every(j => j.status === 'PUBLISHED'));
    });

    await test('Filter jobs by type and work mode', async () => {
        const { jobs } = await api('/company/jobs');
        const { jobs: filtered } = await api('/company/jobs?type=FULL_TIME&workMode=HYBRID');
        assert.deepEqual(
            filtered.map(j => j.id).sort((a, b) => a - b),
            jobs.filter(j => j.type === 'FULL_TIME' && j.workMode === 'HYBRID').map(j => j.id).sort((a, b) => a - b)
        );
    });

    await test('Sort jobs by applicant count', async () => {
        const { jobs } = await api('/company/jobs?sort=applicants');
        for (let i = 1; i < jobs.length; i++) {
            assert.ok(jobs[i - 1]._count.applications >= jobs[i]._count.applications);
        }
    });

    await test('Sort job deadlines with missing dates last', async () => {
        const { jobs } = await api('/company/jobs?sort=deadline');
        const keys = jobs.map(j => j.closingDate ? Date.parse(j.closingDate) : Infinity);
        for (let i = 1; i < keys.length; i++) assert.ok(keys[i - 1] <= keys[i]);
    });

    await test('Filter jobs without a deadline', async () => {
        const { jobs } = await api('/company/jobs');
        const { jobs: filtered } = await api('/company/jobs?deadline=none');
        assert.deepEqual(filtered.map(j => j.id).sort((a, b) => a - b),
            jobs.filter(j => !j.closingDate).map(j => j.id).sort((a, b) => a - b));
    });

    await test('Closing-soon filter never includes drafts', async () => {
        const { jobs } = await api('/company/jobs?deadline=soon&status=DRAFT');
        assert.equal(jobs.length, 0);
    });

    await test('Invalid job filters are rejected', async () => {
        for (const query of ['type=INVALID', 'workMode=INVALID', 'deadline=INVALID', 'sort=INVALID']) {
            await api('/company/jobs?' + query, 'GET', undefined, 400);
        }
    });

    const ids = [];
    let jobId;

    const draft = {
        title: 'QA Test ' + Date.now(),
        description: 'Temporary automated test job.',
        type: 'FULL_TIME',
        workMode: 'HYBRID',
        salaryMin: 10000,
        salaryMax: 20000,
        skills: []
    };

    if (process.argv.includes('--write-drafts')) {
        try {
            await test('Create job', async () => {
                const d = await api('/company/jobs', 'POST', draft, 201);
                jobId = d.job.id;
                ids.push(jobId);
                assert.equal(d.job.status, 'DRAFT');
            });

            if (jobId) {
                await test('Edit job', async () => {
                    await api('/company/jobs/' + jobId, 'PUT', {
                        ...draft,
                        salaryMax: 25000
                    });
                    const d = await api('/company/jobs/' + jobId);
                    assert.equal(d.job.salaryMax, 25000);
                });

                await test('Salary validation', async () => {
                    await api('/company/jobs/' + jobId, 'PUT', {
                        ...draft,
                        salaryMin: 30000
                    }, 400);
                });

                await test('Duplicate job', async () => {
                    const d = await api(
                        `/company/jobs/${jobId}/duplicate`,
                        'POST', undefined, 201
                    );
                    ids.push(d.job.id);
                    assert.notEqual(d.job.id, jobId);
                    assert.equal(d.job.status, 'DRAFT');
                });
            } else {
                skip('Edit, salary validation and duplicate');
            }
        } finally {
            for (const id of ids.reverse()) {
                await test('Delete test draft ' + id, async () => {
                    const d = await api('/company/jobs/' + id, 'DELETE');
                    assert.equal(d.ok, true);
                });
            }
        }
    } else {
        skip('Job CRUD - requires --write-drafts');
    }

    console.log('\n3. APPLICANTS MANAGEMENT');

    let applicants = [];

    await test('Get applicants', async () => {
        const d = await api('/company/applications');
        assert.ok(Array.isArray(d.applications));
        applicants = d.applications;
    });

    await test('Applicant search', async () => {
        const d = await api(
            '/company/applications?q=QA-NOMATCH-' + Date.now()
        );
        assert.equal(d.applications.length, 0);
    });

    await test('Skill match filter', async () => {
        const d = await api('/company/applications?minMatch=50&sort=match');
        assert.ok(d.applications.every(a => a.aiAnalysis?.score >= 50));
    });

    await test('Compare validation', async () => {
        await api('/company/applications/compare?ids=1',
            'GET', undefined, 400);
    });

    if (applicants.length >= 2) {
        await test('Compare applicants', async () => {
            const ids = applicants.slice(0, 2).map(a => a.id);
            const d = await api(
                '/company/applications/compare?ids=' + ids.join(',')
            );
            assert.deepEqual(
                new Set(d.applicants.map(a => a.id)),
                new Set(ids)
            );
        });
    } else {
        skip('Comparison requires two applicants');
    }

    console.log('\n4. APPLICATION PIPELINE');

    await test('Filter application stages', async () => {
        const d = await api('/company/applications?stage=APPLIED');
        assert.ok(d.applications.every(a => a.stage === 'APPLIED'));
    });

    console.log('\n5. INTERVIEW SCHEDULING');

    await test('Interview filters', async () => {
        const d = await api(
            '/company/interviews?period=upcoming&status=SCHEDULED&mode=ONLINE'
        );
        assert.ok(d.interviews.every(i =>
            i.status === 'SCHEDULED' && i.mode === 'ONLINE'
        ));
    });

    await test('Invalid interview mode', async () => {
        await api('/company/interviews?mode=INVALID',
            'GET', undefined, 400);
    });

    console.log('\n6. COMPANY ANALYTICS');

    await test('Analytics statistics', async () => {
        const d = await api('/company/analytics');

        assert.equal(
            Object.values(d.byStage).reduce((a, b) => a + b, 0),
            d.applications
        );
    });

    // The activity charts should account for every application and interview.
    await test('Analytics trend counts match summary totals', async () => {
        const d = await api('/company/analytics');
        assert.ok(Array.isArray(d.trend) && d.trend.length > 0);
        assert.ok(Number.isInteger(d.bucketDays) && d.bucketDays >= 1);
        assert.equal(d.trend.reduce((n, row) => n + row.applications, 0), d.applications);
        assert.equal(d.trend.reduce((n, row) => n + row.interviews, 0), d.interviews);
        assert.ok(d.trend.every(row => Number.isInteger(row.applications) && row.applications >= 0 &&
            Number.isInteger(row.interviews) && row.interviews >= 0));
    });

    await test('Analytics trend covers long date ranges with bounded buckets', async () => {
        const from = '2026-01-01', to = '2026-12-31';
        const d = await api('/company/analytics?from=' + from + '&to=' + to);
        assert.ok(d.trend.length > 0 && d.trend.length <= 30);
        assert.equal(d.trend[0].start, from);
        assert.equal(d.trend.at(-1).end, to);
        for (let i = 1; i < d.trend.length; i++) {
            assert.equal(Date.parse(d.trend[i].start) - Date.parse(d.trend[i - 1].end), 86400000);
        }
        assert.equal(d.trend.reduce((n, row) => n + row.applications, 0), d.applications);
        assert.equal(d.trend.reduce((n, row) => n + row.interviews, 0), d.interviews);
    });

    await test('Analytics chart includes a zero-count bucket for an empty date range', async () => {
        // Creation timestamps are generated by the application, not user input.
        const future = '2099-01-01';
        const d = await api('/company/analytics?from=' + future + '&to=' + future);
        assert.deepEqual(d.trend, [{ start: future, end: future, applications: 0, interviews: 0 }]);
        assert.equal(d.bucketDays, 1);
    });

    await test('Invalid date range', async () => {
        await api('/company/analytics?from=2026-12-31&to=2026-12-01',
            'GET', undefined, 400);
    });

    console.log('\n7. COMPANY PROFILE & SETTINGS');

    await test('Company profile', async () => {
        const d = await api('/company/profile');
        assert.ok(d.company.name);
    });

    await test('Company permissions', async () => {
        const d = await api('/company/profile');
        assert.ok(Array.isArray(d.member.permissions));
    });

    console.log('\n8. SECURITY');

    token = undefined;

    await test('Unauthorized access rejected', async () => {
        await api('/company/dashboard', 'GET', undefined, 401);
    });

    await test('Unauthorized visual analytics access rejected', async () => {
        await api('/company/analytics', 'GET', undefined, 401);
    });

    console.log('\n==============================');
    console.log(`PASSED:  ${passed}`);
    console.log(`FAILED:  ${failed}`);
    console.log(`SKIPPED: ${skipped}`);
    console.log('==============================');

    process.exitCode = failed ? 1 : 0;
}

// In GitHub Actions the database is seeded by the workflow, but no
// backend process is listening on port 5000. Start an isolated test server.
async function main() {
    if (process.env.GITHUB_ACTIONS !== 'true') {
        // Preserve the original local/manual mode (a running local backend).
        return run();
    }

    // Fail closed if the workflow is not using the disposable test database.
    assert.equal(process.env.NODE_ENV, 'test');
    assert.equal(
        process.env.DATABASE_URL,
        'mysql://root:root@127.0.0.1:3306/merit_test',
        'Company CI must use the disposable merit_test database'
    );

    const uploads = await mkdtemp(join(tmpdir(), 'merit-company-ci-'));
    process.env.UPLOAD_DIR = uploads;
    let server;
    let prisma;
    try {
        ({ default: prisma } = await import('../src/lib/prisma.js'));
        const { default: app } = await import('../src/app.js');
        server = app.listen(0, '127.0.0.1');
        await once(server, 'listening');
        BASE = `http://127.0.0.1:${server.address().port}/api`;
        await run();
    } finally {
        try {
            if (server?.listening) {
                await new Promise((resolve, reject) => {
                    server.close(error => error ? reject(error) : resolve());
                });
            }
        } finally {
            try {
                if (prisma) await prisma.$disconnect();
            } finally {
                await rm(uploads, { recursive: true, force: true });
            }
        }
    }
}

main().catch(error => {
    console.error('BLOCKED:', error);
    process.exitCode = 1;
});
