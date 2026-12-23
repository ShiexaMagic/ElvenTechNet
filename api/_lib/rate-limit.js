// Best effort: state lives in one warm function instance and is lost on cold start (see docs/FORMS.md).
const LIMIT = 5;
const WINDOW_MS = 10 * 60 * 1000;
const MAX_IPS = 5000;
const windows = new Map(); // ip -> { count, resetAt }, oldest window first

/** Counts one attempt. Returns 0 if allowed, otherwise the seconds to wait. */
function hit(ip, now = Date.now()) {
  const current = windows.get(ip);
  if (current && current.resetAt > now) {
    if (current.count >= LIMIT) return Math.ceil((current.resetAt - now) / 1000);
    current.count += 1;
    return 0;
  }
  windows.delete(ip); // re-insert at the end so the map stays ordered by age
  if (windows.size >= MAX_IPS) windows.delete(windows.keys().next().value);
  windows.set(ip, { count: 1, resetAt: now + WINDOW_MS });
  return 0;
}

module.exports = { hit, windows, LIMIT, WINDOW_MS, MAX_IPS };
