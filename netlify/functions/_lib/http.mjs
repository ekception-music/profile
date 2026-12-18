export const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers },
  });

export const siteUrl = (req) => (process.env.URL || new URL(req.url).origin).replace(/\/$/, '');

export const absolute = (url, base) => (!url ? undefined : /^https?:\/\//.test(url) ? url : `${base}/${url.replace(/^\//, '')}`);
