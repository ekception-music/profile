// GET /api/order?session_id=cs_…   (straight back from Stripe Checkout)
// GET /api/order?token=…           (from an emailed link)
// → { email, orders: [{ id, created, downloadToken, items: [...] }] }
import { entitlements } from './_lib/catalog.mjs';
import { getPaidOrder, listPaidOrdersByEmail } from './_lib/stripe.mjs';
import { signToken, verifyToken } from './_lib/tokens.mjs';
import { json } from './_lib/http.mjs';

const DOWNLOAD_TOKEN_TTL = 60 * 60 * 24; // download buttons on the page work for 24h

export default async (req) => {
  const params = new URL(req.url).searchParams;
  let orders = [];
  let email = null;

  if (params.get('session_id')) {
    const order = await getPaidOrder(params.get('session_id'));
    if (!order) return json({ error: 'not-found-or-unpaid' }, 404);
    orders = [order];
    email = order.email;
  } else if (params.get('token')) {
    const payload = verifyToken(params.get('token'));
    if (!payload) return json({ error: 'link-expired' }, 401);
    if (payload.t === 'order') {
      const order = await getPaidOrder(payload.s);
      if (order) orders = [order];
      email = order?.email ?? null;
    } else if (payload.t === 'email') {
      email = payload.e;
      orders = await listPaidOrdersByEmail(payload.e);
    } else {
      return json({ error: 'link-expired' }, 401);
    }
  } else {
    return json({ error: 'bad-request' }, 400);
  }

  return json({
    email,
    orders: orders.map((o) => ({
      id: o.id,
      created: o.created,
      downloadToken: signToken({ t: 'dl', s: o.id }, DOWNLOAD_TOKEN_TTL),
      items: entitlements(o.keys),
    })),
  });
};

export const config = { path: '/api/order' };
