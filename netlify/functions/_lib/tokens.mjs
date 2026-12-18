// Signed, expiring tokens for download and order links (HMAC-SHA256, no database needed).
import { createHmac, timingSafeEqual } from 'node:crypto';

function secret() {
  const s = process.env.DOWNLOAD_SECRET;
  if (!s || s.length < 16) throw new Error('DOWNLOAD_SECRET is missing or too short');
  return s;
}

const b64 = (buf) => Buffer.from(buf).toString('base64url');
const mac = (data) => createHmac('sha256', secret()).update(data).digest();

export function signToken(payload, ttlSeconds) {
  const body = b64(JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + ttlSeconds }));
  return `${body}.${b64(mac(body))}`;
}

/** Returns the payload, or null if the token is forged, malformed or expired. */
export function verifyToken(token, expectedType) {
  if (typeof token !== 'string' || !token.includes('.')) return null;
  const [body, sig] = token.split('.');
  const expected = mac(body);
  const given = Buffer.from(sig || '', 'base64url');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  let payload;
  try {
    payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (!payload.exp || payload.exp < Date.now() / 1000) return null;
  if (expectedType && payload.t !== expectedType) return null;
  return payload;
}
