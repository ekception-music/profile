// GET /api/download?t=<downloadToken>&item=r:<releaseId>|t:<trackId>&format=mp3|wav
// Checks the purchase with Stripe, then redirects to a 10-minute signed file link.
import { fileFor } from './_lib/catalog.mjs';
import { getPaidOrder } from './_lib/stripe.mjs';
import { verifyToken } from './_lib/tokens.mjs';
import { signedFileUrl } from './_lib/storage.mjs';

const text = (msg, status) => new Response(msg, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });

export default async (req) => {
  const params = new URL(req.url).searchParams;
  const payload = verifyToken(params.get('t'), 'dl');
  if (!payload) return text('This download link has expired. Open My Orders on the website to get a fresh one.', 401);

  const order = await getPaidOrder(payload.s);
  if (!order) return text('Order not found.', 404);

  const file = fileFor(order.keys, params.get('item') || '', params.get('format') || '');
  if (!file) return text('That file is not part of this order.', 403);

  const url = await signedFileUrl(file.path, { filename: file.name });
  return new Response(null, { status: 302, headers: { Location: url, 'Cache-Control': 'no-store' } });
};

export const config = { path: '/api/download' };
