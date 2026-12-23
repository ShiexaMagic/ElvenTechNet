const { validate } = require('./validate');
const { hit } = require('./rate-limit');
const { verifyCaptcha, sendEmail } = require('./services');

const MAX_BYTES = 32 * 1024;
const REQUIRED_ENV = ['RECAPTCHA_SECRET_KEY', 'EMAILJS_PUBLIC_KEY', 'EMAILJS_PRIVATE_KEY'];

const first = (header) => String(header ?? '').split(',')[0].trim();

function reply(res, status, body, headers = {}) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
  res.end(JSON.stringify(body));
}

const fail = (res, status, error, extra, headers) => reply(res, status, { ok: false, error, ...extra }, headers);

function sameOrigin(req) {
  const { origin } = req.headers;
  if (!origin) return true; // not a cross-site browser request
  try {
    return new URL(origin).host === first(req.headers['x-forwarded-host'] || req.headers.host).toLowerCase();
  } catch {
    return false; // e.g. "null"
  }
}

// Vercel sets both headers itself and overwrites whatever the client sent.
const clientIp = (req) => first(req.headers['x-real-ip']) || first(req.headers['x-forwarded-for']) || req.socket?.remoteAddress || '';

function readBody(req) {
  try {
    const { body } = req; // Vercel parses lazily, and throws here on malformed JSON
    return body && typeof body === 'object' && !Array.isArray(body) && !Buffer.isBuffer(body) ? body : null;
  } catch {
    return null;
  }
}

/** form: { name, fields, templateId(), params(values) } */
const createFormHandler = (form) => async (req, res) => {
  // Reasons only: never log anything the visitor submitted.
  const log = (reason) => console.error(`[${form.name}] ${reason}`);

  if (req.method !== 'POST') return fail(res, 405, 'method', {}, { Allow: 'POST' });
  if (!sameOrigin(req)) return fail(res, 403, 'origin');
  if (!/^application\/json\s*(;|$)/i.test(req.headers['content-type'] ?? '')) return fail(res, 415, 'not_json');
  if (Number(req.headers['content-length']) > MAX_BYTES) return fail(res, 413, 'too_large');

  const body = readBody(req);
  if (!body) return fail(res, 415, 'not_json');
  if (Buffer.byteLength(JSON.stringify(body)) > MAX_BYTES) return fail(res, 413, 'too_large'); // chunked: no length header

  if (body.website) return reply(res, 200, { ok: true }); // honeypot: let the bot think it worked

  const missing = REQUIRED_ENV.filter((name) => !process.env[name]);
  if (missing.length) {
    log(`missing env: ${missing.join(', ')}`);
    return fail(res, 503, 'not_configured');
  }

  const { values, errors } = validate(body, form.fields);
  if (errors) return fail(res, 400, 'validation', { fields: errors });
  if (typeof body.recaptcha !== 'string' || !body.recaptcha.trim()) return fail(res, 400, 'captcha');

  const ip = clientIp(req);
  const retryAfter = hit(ip);
  if (retryAfter) return fail(res, 429, 'rate_limited', {}, { 'Retry-After': String(retryAfter) });

  try {
    const captcha = await verifyCaptcha(body.recaptcha.trim(), ip);
    if (captcha === 'rejected') return fail(res, 400, 'captcha');
    if (captcha === 'misconfigured') {
      log('Google rejected RECAPTCHA_SECRET_KEY');
      return fail(res, 503, 'not_configured');
    }
  } catch (error) {
    log(`captcha check failed: ${reason(error)}`);
    return fail(res, 502, 'delivery', { code: `captcha ${reason(error)}` });
  }

  try {
    await sendEmail(form.templateId(), form.params(values));
  } catch (error) {
    const why = [reason(error), error.hint].filter(Boolean).join(', ');
    log(`EmailJS failed: ${why}`);
    return fail(res, 502, 'delivery', { code: `email ${why}` });
  }
  return reply(res, 200, { ok: true });
};

// Our own "status NNN" messages are safe to log; for anything else keep just the error type.
const reason = (error) => (/^status \d+$/.test(error.message) ? error.message : error.name);

module.exports = { createFormHandler, MAX_BYTES };
