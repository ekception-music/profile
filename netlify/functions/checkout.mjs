// POST /api/checkout  { items: [{ kind: "release"|"track"|"bundle", id }] }  →  { url }
// Prices come from the catalog on the server; the browser only says what's in the cart.
import { resolveCart, keysToMetadata, currency, CartError } from './_lib/catalog.mjs';
import { getStripe } from './_lib/stripe.mjs';
import { json, siteUrl, absolute } from './_lib/http.mjs';

export default async (req) => {
  if (req.method !== 'POST') return json({ error: 'method-not-allowed' }, 405);
  let body;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'bad-request' }, 400);
  }

  let cart;
  try {
    cart = resolveCart(body.items);
  } catch (err) {
    if (err instanceof CartError) return json({ error: err.code, detail: err.detail }, 400);
    throw err;
  }

  const site = siteUrl(req);
  try {
    const session = await getStripe().checkout.sessions.create({
      mode: 'payment',
      line_items: cart.lines.map((line) => ({
        quantity: 1,
        price_data: {
          currency,
          unit_amount: line.amount,
          product_data: {
            name: line.name,
            ...(line.image ? { images: [absolute(line.image, site)] } : {}),
          },
        },
      })),
      metadata: keysToMetadata(cart.keys),
      allow_promotion_codes: true,
      success_url: `${site}/orders/?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${site}/store/?checkout=cancelled`,
    });
    return json({ url: session.url });
  } catch (err) {
    console.error('Stripe checkout error', err);
    return json({ error: 'checkout-failed' }, 502);
  }
};

export const config = { path: '/api/checkout' };
