import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const core = readFileSync(
  new URL('../../frontend/js/core.js', import.meta.url), 'utf8'
);
const publicCode = readFileSync(
  new URL('../../frontend/js/public.js', import.meta.url), 'utf8'
);

const company = {
  id: 10,
  name: 'TechNova',
  location: 'Cairo',
  description: 'Technology company'
};

const job = {
  id: 1,
  title: 'Junior Full Stack Developer',
  company,
  location: 'Cairo',
  type: 'FULL_TIME',
  workMode: 'HYBRID',
  specialization: 'Software Engineering',
  description: 'Build web applications',
  requirements: 'JavaScript knowledge',
  salaryMin: 12000,
  salaryMax: 18000,
  skills: [{ skill: { name: 'JavaScript' } }]
};

const secondJob = {
  ...job,
  id: 2,
  title: 'QC Analyst',
  location: 'Giza',
  workMode: 'ONSITE',
  specialization: 'Quality Control'
};

function setup(respond = () => {
  throw new Error('Unexpected API call');
}) {
  const requests = [], store = new Map(), listeners = {};
  const app = { innerHTML: '' };

  const location = {
    protocol: 'http:',
    hostname: 'localhost',
    hash: '#/'
  };

  const document = {
    getElementById: () => app,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: (name, fn) => {
      (listeners[name] ??= []).push(fn);
    }
  };

  const ctx = vm.createContext({
    document,
    location,
    window: { scrollTo() {} },
    URL,
    URLSearchParams,
    clearInterval,
    setTimeout,
    console,

    localStorage: {
      getItem: k => store.get(k) ?? null,
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: k => store.delete(k)
    },

    fetch: async (url, options = {}) => {
      const parsed = new URL(url);

      const request = {
        path: parsed.pathname,
        query: Object.fromEntries(parsed.searchParams),
        method: options.method || 'GET',
        body: options.body
          ? JSON.parse(options.body)
          : undefined
      };

      requests.push(request);

      const result = await respond(request);

      return {
        status: result.status ?? 200,
        ok: (result.status ?? 200) < 400,
        json: async () => result.data
      };
    }
  });

  vm.runInContext(core, ctx, { filename: 'core.js' });
  vm.runInContext(publicCode, ctx, { filename: 'public.js' });

  const run = expression => vm.runInContext(expression, ctx);

  return {
    requests, location, app, store, run, listeners,

    async render(hash) {
      location.hash = hash;
      await run('router()');
      return app.innerHTML;
    },

    async submit(name, data, form = { dataset: {} }) {
      return run('submits')[name](data, form);
    },

    async action(name, el = {}) {
      return run('actions')[name](el);
    }
  };
}

function jobsAPI({ path, query }) {
  if (path === '/api/public/taxonomies') {
    return {
      data: {
        specializations: [
          'Software Engineering',
          'Quality Control'
        ],
        skills: ['JavaScript']
      }
    };
  }

  if (path === '/api/public/jobs') {
    const jobs = [job, secondJob].filter(j =>
      (!query.search ||
        j.title.toLowerCase().includes(query.search.toLowerCase())) &&
      (!query.location ||
        j.location.toLowerCase().includes(query.location.toLowerCase())) &&
      (!query.type || j.type === query.type) &&
      (!query.workMode || j.workMode === query.workMode) &&
      (!query.specialization ||
        j.specialization === query.specialization)
    );

    return { data: { jobs } };
  }

  if (path === '/api/public/jobs/1') {
    return { data: { job } };
  }

  if (path === '/api/public/companies/10') {
    return {
      data: { company, jobs: [job, secondJob] }
    };
  }

  throw new Error('Unexpected API call: ' + path);
}

// TEST 01 - Home Page

test('Home page displays jobs and navigation', async () => {
  const h = setup(jobsAPI);
  const html = await h.render('#/');

  assert.match(html, /Explore jobs/);
  assert.match(html, /Create account/);
  assert.match(html, /Junior Full Stack Developer/);

  assert.ok(
    h.requests.some(r => r.path === '/api/public/jobs')
  );
});

// TEST 02 - Home API Failure

test('Home page loads when jobs API fails', async () => {
  const h = setup(() => {
    throw new Error('Offline');
  });

  const html = await h.render('#/');

  assert.match(html, /Explore jobs/);
  assert.match(html, /Jobs will appear here/);
});

// TEST 03 - Browse Jobs

test('Browse jobs displays available jobs', async () => {
  const h = setup(jobsAPI);
  const html = await h.render('#/jobs');

  assert.match(html, /Junior Full Stack Developer/);
  assert.match(html, /QC Analyst/);
  assert.match(html, /#\/job\/1/);
});

// TEST 04 - Job Details

test('Job details displays correct information', async () => {
  const h = setup(jobsAPI);
  const html = await h.render('#/job/1');

  for (const text of [
    'Build web applications',
    'JavaScript knowledge',
    'JavaScript',
    'Log in to apply'
  ]) {
    assert.ok(html.includes(text), text);
  }
});

// TEST 05 - Search and Filters

test('Search and filters return matching mocked jobs', async () => {
  const h = setup(jobsAPI);

  const filters = {
    search: 'Developer',
    location: 'Cairo',
    specialization: 'Software Engineering',
    type: 'FULL_TIME',
    workMode: 'HYBRID'
  };

  await h.submit('jobFilters', filters);

  const html = await h.render(h.location.hash);

  const req = h.requests.find(
    r => r.path === '/api/public/jobs'
  );

  assert.deepEqual(req.query, filters);
  assert.match(html, /Junior Full Stack Developer/);
  assert.doesNotMatch(html, /QC Analyst/);
});

// TEST 06 - No Results

test('Search handles no matching jobs', async () => {
  const h = setup(jobsAPI);
  const html = await h.render(
    '#/jobs?search=zzzz-no-match'
  );

  assert.match(html, /No jobs match your search/);
});

// TEST 07 - Company Profile

test('Company profile displays details and jobs', async () => {
  const h = setup(jobsAPI);
  const html = await h.render('#/companies/10');

  for (const text of [
    'TechNova',
    'Technology company',
    'Open jobs',
    'Junior Full Stack Developer'
  ]) {
    assert.ok(html.includes(text), text);
  }
});

// TEST 08 - Login Page

test('Login form has required fields', async () => {
  const h = setup();
  const html = await h.render('#/login');

  assert.match(html, /data-submit="login"/);
  assert.match(html, /type="email" name="email"/);
  assert.match(html, /type="password" name="password"/);
});

// TEST 09 - Login Submission

test('Login sends credentials and stores session', async () => {
  const user = {
    id: 8,
    role: 'CANDIDATE',
    name: 'Test User'
  };

  const h = setup(() => ({
    data: { token: 'mock-token', user }
  }));

  const credentials = {
    email: 'test@example.test',
    password: 'FakePassword123'
  };

  await h.submit('login', credentials, {
    dataset: { next: '/job/1' }
  });

  assert.deepEqual(h.requests[0], {
    path: '/api/auth/login',
    query: {},
    method: 'POST',
    body: credentials
  });

  assert.equal(h.store.get('hb_token'), 'mock-token');
  assert.equal(h.location.hash, '#/job/1');
});

// TEST 10 - Register Page

test('Register form supports candidate and company', async () => {
  const h = setup();
  const html = await h.render('#/register');

  assert.match(html, /data-submit="register"/);
  assert.match(html, /value="CANDIDATE"/);
  assert.match(html, /value="COMPANY"/);
  assert.match(html, /name="companyName"/);
});

// TEST 11 - Register Submission

test('Register sends data and redirects', async () => {
  const user = {
    id: 9,
    role: 'CANDIDATE',
    name: 'Test User'
  };

  const h = setup(() => ({
    data: { token: 'mock-token', user }
  }));

  const data = {
    name: 'Test User',
    email: 'new@example.test',
    password: 'FakePassword123',
    role: 'CANDIDATE'
  };

  await h.submit('register', data);

  assert.deepEqual(h.requests[0], {
    path: '/api/auth/register',
    query: {},
    method: 'POST',
    body: data
  });

  assert.equal(h.store.get('hb_token'), 'mock-token');
  assert.equal(h.location.hash, '#/candidate');
});

// TEST 12 - Clear Filters

test('Clear Filters restores all jobs', async () => {
  const h = setup(jobsAPI);

  await h.render('#/jobs?location=Cairo');
  await h.action('clearJobFilters');

  assert.equal(h.location.hash, '#/jobs');

  const html = await h.render(h.location.hash);

  assert.match(html, /QC Analyst/);
  assert.match(html, /Junior Full Stack Developer/);

  assert.deepEqual(
    h.requests
      .filter(r => r.path === '/api/public/jobs')
      .at(-1).query,
    {}
  );
});

// TEST 13 - Quick Job Search

test('Quick Job Search sends correct parameters', async () => {
  const h = setup(jobsAPI);
  const html = await h.render('#/');

  assert.match(html, /data-submit="publicQuickSearch"/);

  await h.submit('publicQuickSearch', {
    search: '  Developer & JS  ',
    location: ' Cairo '
  });

  assert.equal(
    h.location.hash,
    '#/jobs?search=Developer+%26+JS&location=Cairo'
  );
});

// TEST 14 - Empty Quick Search

test('Empty Quick Search opens all jobs', async () => {
  const h = setup();

  await h.submit('publicQuickSearch', {
    search: '  ',
    location: ''
  });

  assert.equal(h.location.hash, '#/jobs');
});

// TEST 15 - Password Toggle Button

test('Login and Register contain password toggle', async () => {
  const h = setup();

  for (const page of ['#/login', '#/register']) {
    const html = await h.render(page);

    assert.match(
      html,
      /type="button" data-act="publicTogglePassword"/
    );
  }
});

// TEST 16 - Show and Hide Password

test('Show and Hide Password preserves its value', async () => {
  const h = setup();

  const input = {
    type: 'password',
    value: 'FakePassword123'
  };

  const attrs = {};

  const button = {
    closest: () => ({
      querySelector: () => input
    }),
    setAttribute: (k, v) => {
      attrs[k] = v;
    }
  };

  await h.action('publicTogglePassword', button);

  assert.equal(input.type, 'text');
  assert.equal(button.textContent, 'Hide password');
  assert.equal(attrs['aria-pressed'], 'true');

  await h.action('publicTogglePassword', button);

  assert.equal(input.type, 'password');
  assert.equal(button.textContent, 'Show password');
  assert.equal(attrs['aria-pressed'], 'false');
  assert.equal(input.value, 'FakePassword123');
});