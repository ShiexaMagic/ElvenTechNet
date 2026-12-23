const { test, describe, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { windows, hit, LIMIT, WINDOW_MS, MAX_IPS } = require('../api/_lib/rate-limit');
const { MAX_BYTES } = require('../api/_lib/form-handler');

const forms = {
  contact: {
    handler: require('../api/contact'),
    valid: { name: 'Ada', email: 'ada@example.com', message: 'Hello\r\nthere', recaptcha: 'tok', website: '' },
    template: 'template_contact_form',
  },
  sample: {
    handler: require('../api/sample'),
    valid: {
      name: 'Ada', email: 'ada@example.com', sample_type: 'fireguard-basic', application: 'aerospace',
      address: '1 Main St\nTbilisi', recaptcha: 'tok', website: '',
    },
    template: 'template_sample_request',
  },
};
const OPTIONAL_ENV = ['EMAILJS_SERVICE_ID', 'EMAILJS_CONTACT_TEMPLATE', 'EMAILJS_SAMPLE_TEMPLATE'];

const original = { fetch: global.fetch, error: console.error, env: { ...process.env } };
let calls, logs, google, emailjs;

const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
const mails = () => calls.filter((c) => c.url.includes('emailjs'));

beforeEach(() => {
  windows.clear();
  calls = [];
  logs = [];
  google = () => json({ success: true });
  emailjs = () => new Response('OK');
  Object.assign(process.env, { RECAPTCHA_SECRET_KEY: 'rs', EMAILJS_PUBLIC_KEY: 'pub', EMAILJS_PRIVATE_KEY: 'priv' });
  for (const name of OPTIONAL_ENV) delete process.env[name];
  console.error = (...args) => logs.push(args.join(' '));
  global.fetch = async (url, options) => {
    calls.push({ url, ...options });
    if (url === 'https://www.google.com/recaptcha/api/siteverify') return google();
    if (url === 'https://api.emailjs.com/api/v1.0/email/send') return emailjs();
    throw new Error(`unexpected request to ${url}`);
  };
});

afterEach(() => {
  global.fetch = original.fetch;
  console.error = original.error;
  process.env = { ...original.env };
});

async function call(handler, body, { method = 'POST', headers = {}, req = {} } = {}) {
  const request = Object.defineProperties(
    { method, headers: { host: 'elventech.net', 'content-type': 'application/json', 'x-real-ip': '203.0.113.7', ...headers }, body },
    Object.getOwnPropertyDescriptors(req),
  );
  const out = { headers: {} };
  const res = {
    setHeader: (name, value) => { out.headers[name.toLowerCase()] = value; },
    end: (text) => { out.body = JSON.parse(text); },
  };
  await handler(request, res);
  assert.equal(out.headers['cache-control'], 'no-store');
  return { status: res.statusCode, ...out };
}

for (const [name, { handler, valid, template }] of Object.entries(forms)) {
  describe(`/api/${name}`, () => {
    test('200: verifies the captcha, then sends', async () => {
      const r = await call(handler, valid, { headers: { origin: 'https://elventech.net' } });
      assert.equal(r.status, 200);
      assert.deepEqual(r.body, { ok: true });
      assert.equal(calls.length, 2);
      assert.deepEqual(Object.fromEntries(calls[0].body), { secret: 'rs', response: 'tok', remoteip: '203.0.113.7' });
      assert.ok(calls.every((c) => c.signal instanceof AbortSignal));
      const mail = JSON.parse(calls[1].body);
      assert.equal(mail.service_id, 'service_anf05h6');
      assert.equal(mail.template_id, template);
      assert.equal(mail.user_id, 'pub');
      assert.equal(mail.accessToken, 'priv');
    });

    test('200 honeypot: nothing is verified or sent', async () => {
      const r = await call(handler, { ...valid, website: 'http://spam.example' });
      assert.deepEqual([r.status, r.body], [200, { ok: true }]);
      assert.equal(calls.length, 0);
    });

    test('400 validation: reports every bad field', async () => {
      const r = await call(handler, { recaptcha: 'tok', email: 'nope', name: 42, company: 'x'.repeat(151) });
      assert.equal(r.status, 400);
      assert.equal(r.body.error, 'validation');
      const required = name === 'contact' ? ['message'] : ['address', 'application', 'sample_type'];
      assert.deepEqual(Object.keys(r.body.fields).sort(), ['company', 'email', 'name', ...required].sort());
      assert.equal(calls.length, 0);
    });

    test('400 captcha: missing token never reaches Google or EmailJS', async () => {
      for (const recaptcha of [undefined, '', ' ', 5]) {
        const r = await call(handler, { ...valid, recaptcha });
        assert.deepEqual([r.status, r.body], [400, { ok: false, error: 'captcha' }]);
      }
      assert.equal(calls.length, 0);
    });

    test('400 captcha: rejected token sends no mail', async () => {
      google = () => json({ success: false, 'error-codes': ['timeout-or-duplicate'] });
      const r = await call(handler, valid);
      assert.deepEqual([r.status, r.body], [400, { ok: false, error: 'captcha' }]);
      assert.equal(mails().length, 0);
    });

    test('502 when Google is unreachable, erroring or not returning JSON; no mail', async () => {
      const failures = [() => { throw new TypeError('fetch failed'); }, () => json({}, 500), () => new Response('<html>')];
      for (google of failures) {
        const r = await call(handler, valid);
        assert.deepEqual([r.status, r.body.error], [502, 'delivery']);
      }
      assert.equal(mails().length, 0);
    });

    test('502 when EmailJS fails, without logging personal data', async () => {
      const failures = [() => new Response(`bad ${valid.email}`, { status: 403 }), () => { throw new Error(valid.email); }];
      for (emailjs of failures) {
        const r = await call(handler, valid);
        assert.deepEqual([r.status, r.body.error], [502, 'delivery']);
      }
      assert.match(logs[0], /status 403/);
      assert.doesNotMatch(logs.join('\n'), /ada/i);
    });

    test('503 when required env is missing or the captcha secret is refused; no mail', async () => {
      google = () => json({ success: false, 'error-codes': ['invalid-input-secret'] });
      assert.equal((await call(handler, valid)).status, 503);
      for (const key of ['RECAPTCHA_SECRET_KEY', 'EMAILJS_PUBLIC_KEY', 'EMAILJS_PRIVATE_KEY']) {
        const saved = process.env[key];
        delete process.env[key];
        const r = await call(handler, valid);
        assert.deepEqual([r.status, r.body.error], [503, 'not_configured']);
        process.env[key] = saved;
      }
      assert.equal(mails().length, 0);
    });

    test('403 for a foreign or opaque origin', async () => {
      for (const origin of ['https://evil.example', 'null', 'https://elventech.net.evil.example']) {
        const r = await call(handler, valid, { headers: { origin } });
        assert.deepEqual([r.status, r.body.error], [403, 'origin']);
      }
      assert.equal(calls.length, 0);
    });

    test('preview deployments pass the origin check via x-forwarded-host', async () => {
      const headers = { origin: 'https://pr-1.vercel.app', 'x-forwarded-host': 'pr-1.vercel.app', host: 'internal' };
      assert.equal((await call(handler, valid, { headers })).status, 200);
    });

    test('405 with Allow', async () => {
      for (const method of ['GET', 'OPTIONS', 'PUT']) {
        const r = await call(handler, undefined, { method });
        assert.equal(r.status, 405);
        assert.equal(r.headers.allow, 'POST');
      }
    });

    test('413 with and without Content-Length', async () => {
      const declared = await call(handler, valid, { headers: { 'content-length': String(MAX_BYTES + 1) } });
      const chunked = await call(handler, { ...valid, message: 'x'.repeat(MAX_BYTES) });
      assert.deepEqual([declared.status, chunked.status], [413, 413]);
    });

    test('415 for other content types and bodies that are not a JSON object', async () => {
      const form = await call(handler, valid, { headers: { 'content-type': 'application/x-www-form-urlencoded' } });
      assert.equal(form.status, 415);
      for (const body of [undefined, 'text', []]) assert.equal((await call(handler, body)).status, 415);
      const malformed = { get body() { throw new Error('Invalid JSON'); } }; // what Vercel does
      assert.equal((await call(handler, undefined, { req: malformed })).status, 415);
    });

    test('429 with Retry-After, before the captcha call, per IP', async () => {
      for (let i = 0; i < LIMIT; i++) assert.equal((await call(handler, valid)).status, 200);
      calls = [];
      const r = await call(handler, valid);
      assert.deepEqual([r.status, r.body.error], [429, 'rate_limited']);
      assert.ok(Number(r.headers['retry-after']) > 0 && Number(r.headers['retry-after']) <= WINDOW_MS / 1000);
      assert.equal(calls.length, 0);
      const other = { headers: { 'x-real-ip': '', 'x-forwarded-for': '198.51.100.1, 10.0.0.1' } };
      assert.equal((await call(handler, valid, other)).status, 200);
      assert.ok(windows.has('198.51.100.1'));
    });
  });
}

test('contact template params', async () => {
  await call(forms.contact.handler, { ...forms.contact.valid, name: ' Ada\r\nBcc: x@y.zz ', company: 'ACME', phone: '+995 1', interest: 'custom' });
  assert.deepEqual(JSON.parse(mails()[0].body).template_params, {
    from_name: 'Ada Bcc: x@y.zz', from_email: 'website@elventech.net', company: 'ACME', reply_to: 'ada@example.com',
    phone: '+995 1', interest: 'custom', message: 'Hello\nthere', to_name: 'Elven Team', to_email: 'info@elventech.net',
  });
});

test('sample template params', async () => {
  await call(forms.sample.handler, forms.sample.valid);
  assert.deepEqual(JSON.parse(mails()[0].body).template_params, {
    from_name: 'Ada', company: '', reply_to: 'ada@example.com', phone: '', sample_type: 'fireguard-basic',
    application: 'aerospace', shipping_address: '1 Main St\nTbilisi', message: '', to_name: 'Elven Team', to_email: 'info@elventech.net',
  });
});

test('options outside the lists and multi-address emails are rejected', async () => {
  const contact = await call(forms.contact.handler, { ...forms.contact.valid, interest: 'x', email: 'a@b.com,c@d.com' });
  assert.deepEqual(Object.keys(contact.body.fields).sort(), ['email', 'interest']);
  const sample = await call(forms.sample.handler, { ...forms.sample.valid, sample_type: 'x', application: 'x' });
  assert.deepEqual(Object.keys(sample.body.fields).sort(), ['application', 'sample_type']);
});

test('env overrides service and templates', async () => {
  Object.assign(process.env, { EMAILJS_SERVICE_ID: 's', EMAILJS_CONTACT_TEMPLATE: 'c', EMAILJS_SAMPLE_TEMPLATE: 'm' });
  for (const { handler, valid } of Object.values(forms)) await call(handler, valid);
  assert.deepEqual(mails().map((m) => JSON.parse(m.body)).map((m) => [m.service_id, m.template_id]), [['s', 'c'], ['s', 'm']]);
});

test('rate limiter: window expires and the map stays bounded', () => {
  for (let i = 0; i < LIMIT; i++) assert.equal(hit('a', 0), 0);
  assert.equal(hit('a', 0), WINDOW_MS / 1000);
  assert.equal(hit('a', WINDOW_MS), 0);
  for (let i = 0; i < MAX_IPS + 10; i++) hit(`ip${i}`, WINDOW_MS);
  assert.equal(windows.size, MAX_IPS);
});
