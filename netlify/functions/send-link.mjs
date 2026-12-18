// POST /api/orders/send-link { email }  →  emails a link to every past order for that address.
// Always answers the same way, so it can't be used to find out who bought what.
import { listPaidOrdersByEmail } from './_lib/stripe.mjs';
import { signToken } from './_lib/tokens.mjs';
import { sendDownloadEmail, emailEnabled } from './_lib/email.mjs';
import { json, siteUrl } from './_lib/http.mjs';

export default async (req) => {
  if (req.method !== 'POST') return json({ error: 'method-not-allowed' }, 405);
  if (!emailEnabled()) return json({ error: 'email-disabled' }, 501);

  let email;
  try {
    email = String((await req.json()).email || '').trim().toLowerCase();
  } catch {
    return json({ error: 'bad-request' }, 400);
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return json({ error: 'bad-email' }, 400);

  const orders = await listPaidOrdersByEmail(email);
  if (orders.length) {
    const token = signToken({ t: 'email', e: email }, 60 * 60 * 24 * 30);
    await sendDownloadEmail({
      to: email,
      link: `${siteUrl(req)}/orders/?token=${token}`,
      heading: 'Your Ekception downloads',
      intro: `Here's the link to everything you've bought from the Ekception store (${orders.length} order${orders.length > 1 ? 's' : ''}).`,
    });
  }
  return json({ ok: true });
};

export const config = { path: '/api/orders/send-link' };
