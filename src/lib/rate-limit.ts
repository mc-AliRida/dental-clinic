// In-memory limiter. Known limits: it resets on restart and is not shared between server
// instances. Move it to Redis or the database if the app runs on more than one instance.

export interface Limit {
  max: number;
  windowMs: number;
}

const WINDOW_MS = 15 * 60 * 1000;
export const IP_LIMIT: Limit = { max: 5, windowMs: WINDOW_MS };
// Higher than the IP limit: it can also lock the real dentist out of their own account
// (an attacker can burn it on purpose), so it is the looser of the two.
export const EMAIL_LIMIT: Limit = { max: 10, windowMs: WINDOW_MS };

interface Entry {
  count: number;
  resetAt: number;
}

const MAX_KEYS = 10_000;
const SWEEP_EVERY_MS = 60_000;
const entries = new Map<string, Entry>();
let lastSweep = 0;

/** Delete expired entries so the map cannot grow forever. */
function sweep(now: number) {
  if (now - lastSweep < SWEEP_EVERY_MS) return;
  lastSweep = now;
  for (const [key, entry] of entries) {
    if (entry.resetAt <= now) entries.delete(key);
  }
}

/** Keys to check and record for one login attempt. The IP key exists only for a trusted IP. */
export function loginKeys(ip: string | null, email: string) {
  return [
    ...(ip ? [{ key: `login:ip:${ip}`, limit: IP_LIMIT }] : []),
    { key: `login:email:${email}`, limit: EMAIL_LIMIT },
  ];
}

/** Seconds to wait before trying again, or 0 if the attempt is allowed. */
export function retryAfterSeconds(key: string, limit: Limit, now = Date.now()) {
  sweep(now);
  const entry = entries.get(key);
  if (!entry || entry.resetAt <= now || entry.count < limit.max) return 0;
  return Math.ceil((entry.resetAt - now) / 1000);
}

export function recordFailure(key: string, limit: Limit, now = Date.now()) {
  sweep(now);
  const entry = entries.get(key);
  if (entry && entry.resetAt > now) {
    entry.count += 1;
    return;
  }
  entries.delete(key);
  if (entries.size >= MAX_KEYS) {
    // Hard cap: drop the oldest key if someone sprays unique emails.
    const oldest = entries.keys().next().value;
    if (oldest !== undefined) entries.delete(oldest);
  }
  entries.set(key, { count: 1, resetAt: now + limit.windowMs });
}

export function clearFailures(key: string) {
  entries.delete(key);
}

/** For tests. */
export function resetRateLimits() {
  entries.clear();
  lastSweep = 0;
}