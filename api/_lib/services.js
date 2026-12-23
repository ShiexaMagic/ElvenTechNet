const VERIFY_URL = 'https://www.google.com/recaptcha/api/siteverify';
const EMAILJS_URL = 'https://api.emailjs.com/api/v1.0/email/send';

/** Returns 'ok', 'rejected', or 'misconfigured' (our secret is wrong). Throws if Google is unreachable. */
async function verifyCaptcha(token, ip) {
  const form = new URLSearchParams({ secret: process.env.RECAPTCHA_SECRET_KEY, response: token });
  if (ip) form.set('remoteip', ip);
  const response = await fetch(VERIFY_URL, { method: 'POST', body: form, signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error(`status ${response.status}`);
  const result = await response.json();
  if (result.success === true) return 'ok';
  const codes = result['error-codes'] ?? [];
  return codes.some((code) => String(code).endsWith('-input-secret')) ? 'misconfigured' : 'rejected';
}

const HINTS = ['non-browser', 'private key', 'public key', 'user id', 'template id', 'service id', 'captcha', 'gmail', 'recipient', 'quota', 'limit'];

/** Throws unless EmailJS accepted the message. */
async function sendEmail(templateId, templateParams) {
  const response = await fetch(EMAILJS_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      service_id: process.env.EMAILJS_SERVICE_ID || 'service_anf05h6',
      template_id: templateId,
      user_id: process.env.EMAILJS_PUBLIC_KEY,
      accessToken: process.env.EMAILJS_PRIVATE_KEY,
      template_params: templateParams,
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) {
    const error = new Error(`status ${response.status}`);
    // The reply may echo submitted data, so keep only a known keyword from it.
    const text = (await response.text().catch(() => '')).toLowerCase();
    error.hint = HINTS.find((hint) => text.includes(hint));
    throw error;
  }
}

module.exports = { verifyCaptcha, sendEmail };
