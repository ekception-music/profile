// Optional transactional email through Resend (https://resend.com).
export const emailEnabled = () => Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export async function sendDownloadEmail({ to, link, heading, intro }) {
  if (!emailEnabled()) return false;
  const html = `<!doctype html><html><body style="margin:0;background:#FAFAF8;font-family:Helvetica,Arial,sans-serif;color:#1C1A18">
  <div style="max-width:520px;margin:0 auto;padding:40px 24px">
    <p style="font-size:12px;letter-spacing:4px;text-transform:uppercase;color:#C4975A;margin:0 0 12px">Ekception</p>
    <h1 style="font-family:Georgia,serif;font-weight:400;font-size:28px;margin:0 0 16px">${esc(heading)}</h1>
    <p style="font-size:15px;line-height:1.6;margin:0 0 28px">${esc(intro)}</p>
    <a href="${esc(link)}" style="display:inline-block;background:#1C1A18;color:#fff;text-decoration:none;padding:14px 32px;font-size:12px;letter-spacing:3px;text-transform:uppercase">Get your downloads</a>
    <p style="font-size:12px;line-height:1.6;color:#7A7267;margin:28px 0 0">This link works for 30 days. You can request a new one any time from “My Orders” on the website.</p>
  </div></body></html>`;
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [to], subject: heading, html }),
  });
  if (!res.ok) console.error('Resend error', res.status, await res.text());
  return res.ok;
}
