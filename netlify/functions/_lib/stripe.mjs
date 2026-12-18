import Stripe from 'stripe';
import { keysFromMetadata } from './catalog.mjs';

let stripe;
export function getStripe() {
  if (!stripe) {
    if (!process.env.STRIPE_SECRET_KEY) throw new Error('STRIPE_SECRET_KEY is not set');
    stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
  }
  return stripe;
}

export const isPaid = (session) =>
  session && session.status === 'complete' && ['paid', 'no_payment_required'].includes(session.payment_status);

/** A paid store order, or null. Orders made outside this store (no item keys) are ignored. */
export async function getPaidOrder(sessionId) {
  if (typeof sessionId !== 'string' || !sessionId.startsWith('cs_')) return null;
  let session;
  try {
    session = await getStripe().checkout.sessions.retrieve(sessionId);
  } catch {
    return null;
  }
  return toOrder(session);
}

export async function listPaidOrdersByEmail(email) {
  const orders = [];
  for await (const session of getStripe().checkout.sessions.list({
    customer_details: { email },
    limit: 100,
  })) {
    const order = toOrder(session);
    if (order) orders.push(order);
    if (orders.length >= 200) break;
  }
  return orders;
}

function toOrder(session) {
  if (!isPaid(session)) return null;
  const keys = keysFromMetadata(session.metadata);
  if (!keys.length) return null;
  return {
    id: session.id,
    created: session.created,
    email: session.customer_details?.email || null,
    keys,
  };
}
