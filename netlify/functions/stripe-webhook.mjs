// POST /api/stripe-webhook  — Stripe calls this when a payment completes, and we email the buyer
// their download link. (Card payments finish instantly; PromptPay can finish a little later.)
import { getStripe, getPaidOrder } from './_lib/stripe.mjs';
import { signToken } from './_lib/tokens.mjs';
import { sendDownloadEmail } from './_lib/email.mjs';
import { json, siteUrl } from './_lib/http.mjs';

export default async (req) => {
  if (req.method !== 'POST') return json({ error: 'method-not-allowed' }, 405);
  const body = await req.text();
  let event;
  try {
    event = getStripe().webhooks.constructEvent(body, req.headers.get('stripe-signature'), process.env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    console.error('Webhook signature check failed', err.message);
    return json({ error: 'bad-signature' }, 400);
  }

  if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
    const order = await getPaidOrder(event.data.object.id); // re-read from Stripe; only paid store orders pass
    if (order?.email) {
      const token = signToken({ t: 'order', s: order.id }, 60 * 60 * 24 * 30);
      await sendDownloadEmail({
        to: order.email,
        link: `${siteUrl(req)}/orders/?token=${token}`,
        heading: 'Thank you — your music is ready',
        intro: 'Thanks for buying direct from the artist. Your downloads are waiting at the link below, in MP3 and WAV.',
      });
    }
  }
  return json({ received: true });
};

export const config = { path: '/api/stripe-webhook' };
