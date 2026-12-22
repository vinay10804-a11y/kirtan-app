// Slows down guessing the two Lectures passwords (audit, 22 Dec 2026: each wrong try waited 0.7 s, but
// there was no limit on how many could be sent). After 30 wrong tries from one internet address
// in 15 minutes it has to wait. That's generous on purpose: a whole temple or retreat can share one address.
// Kept in the accounts database's login_attempts table, under a scrambled form of the address
// (HMAC with the section's password), so no address is stored. tidyUp() (every 6 hours) clears old ones.
// If the database can't be reached, the password is simply checked as before.

const MAX_WRONG = 30;
const WINDOW_MS = 15 * 60 * 1000;

// `sign(label)` → hex HMAC; `section` is "lectures" or "dm".
export async function guessKey(request, section, sign) {
  const ip = request.headers.get('CF-Connecting-IP') || '';
  const place = ip.includes(':') ? ip.split(':').slice(0, 4).join(':') : ip; // one home's IPv6 addresses share these
  return `guess:${section}:${(await sign(`guess ${place}`)).slice(0, 32)}`;
}
export async function tooManyGuesses(env, key) {
  const row = await env.DB?.prepare('SELECT failures, first_at FROM login_attempts WHERE email = ?').bind(key).first().catch(() => null);
  return !!row && row.failures >= MAX_WRONG && Date.now() - row.first_at < WINDOW_MS;
}
export async function wrongGuess(env, key) {
  const now = Date.now();
  await env.DB?.prepare(`INSERT INTO login_attempts (email, failures, first_at) VALUES (?1, 1, ?2)
    ON CONFLICT(email) DO UPDATE SET
      failures = CASE WHEN ?2 - first_at >= ${WINDOW_MS} THEN 1 ELSE failures + 1 END,
      first_at = CASE WHEN ?2 - first_at >= ${WINDOW_MS} THEN ?2 ELSE first_at END`).bind(key, now).run().catch(() => {});
}
export const TOO_MANY = 'Too many wrong passwords. Please wait 15 minutes and try again.';

// Wrong-password counts older than a day and sign-ins that have run out are no use to anyone.
export async function tidyUp(env) {
  if (!env.DB) return;
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM login_attempts WHERE first_at < ?').bind(now - 864e5),
    env.DB.prepare('DELETE FROM sessions WHERE expires < ?').bind(now),
  ]);
}
