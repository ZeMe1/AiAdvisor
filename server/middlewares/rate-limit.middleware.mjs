export const MAX_AUTH_REQUESTS_PER_MIN = 10;
export const AUTH_RATE_WINDOW_MS = 60_000;

const authHits = new Map();

export function extractClientIp(req) {
  const xff = req?.headers?.['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim();
  }
  if (Array.isArray(xff) && xff.length > 0) {
    return String(xff[0] || '').split(',')[0].trim();
  }
  return String(req?.ip || req?.socket?.remoteAddress || 'default-ip').trim() || 'default-ip';
}

export function resetAuthRateLimiter() {
  authHits.clear();
}

/**
 * Brute-force rate limiter on authentication endpoints (US34):
 * Maximum 10 requests per minute per client IP.
 */
export function authRateLimit(req, res, next) {
  const ip = extractClientIp(req);
  const now = Date.now();

  if (authHits.size > 2000) {
    for (const [key, timestamps] of authHits.entries()) {
      const active = timestamps.filter((t) => now - t < AUTH_RATE_WINDOW_MS);
      if (active.length === 0) authHits.delete(key);
      else authHits.set(key, active);
    }
  }

  const window = (authHits.get(ip) || []).filter((t) => now - t < AUTH_RATE_WINDOW_MS);
  res.setHeader('X-RateLimit-Limit', String(MAX_AUTH_REQUESTS_PER_MIN));

  if (window.length >= MAX_AUTH_REQUESTS_PER_MIN) {
    const oldest = window[0] || now;
    const retryAfterSec = Math.max(1, Math.ceil((AUTH_RATE_WINDOW_MS - (now - oldest)) / 1000));
    res.setHeader('X-RateLimit-Remaining', '0');
    res.setHeader('Retry-After', String(retryAfterSec));
    return res.status(429).json({
      error: 'Too many authentication attempts. Please try again in 1 minute.',
    });
  }

  window.push(now);
  authHits.set(ip, window);
  res.setHeader(
    'X-RateLimit-Remaining',
    String(Math.max(0, MAX_AUTH_REQUESTS_PER_MIN - window.length))
  );
  next();
}
