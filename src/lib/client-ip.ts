/**
 * Client IP for rate limiting.
 * x-forwarded-for is controlled by the client unless a proxy of ours sets it, so it is only
 * used when TRUSTED_PROXY_HOPS says how many of our own proxies are in front of the app
 * (Vercel: 1). Each trusted proxy appends the address that connected to it, so the real
 * client is the entry `hops` from the end. Everything before that is client-supplied: ignored.
 * With the default (0), the header is not trusted and this returns null.
 */
export function getClientIp(headers: Headers): string | null {
  const hops = Number(process.env.TRUSTED_PROXY_HOPS ?? 0);
  if (!Number.isInteger(hops) || hops < 1) return null;
  const parts = (headers.get("x-forwarded-for") ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  return parts[parts.length - hops] ?? null;
}