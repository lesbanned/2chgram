const HOSTS = ['2ch.org', '2ch.su', '2ch.hk', '2ch.life'];
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
  'Access-Control-Allow-Headers': 'Range',
  'Access-Control-Expose-Headers': 'Content-Range, Content-Length, Accept-Ranges',
};
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const fail = (s) => new Response(String(s), { status: s, headers: cors });

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (req.method !== 'GET' && req.method !== 'HEAD') return fail(405);
    const url = new URL(req.url);
    let target, ttl;
    if (url.pathname.startsWith('/api/')) {
      const path = url.pathname.slice(4);
      if (!/^\/[a-z0-9]+\/(catalog|res\/\d+)\.json$/i.test(path)) return fail(404);
      target = new URL(path, env.UPSTREAM);
      ttl = path.endsWith('catalog.json') ? 300 : 600;
    } else if (url.pathname === '/media/') {
      try { target = new URL(url.searchParams.get('u')); } catch { return fail(400); }
      if (target.protocol !== 'https:' || !HOSTS.includes(target.hostname) || !/\.(webm|mp4|jpe?g|png|gif|webp)$/i.test(target.pathname)) return fail(403);
      ttl = 86400;
    } else return fail(404);

    const headers = new Headers({ 'User-Agent': UA, Accept: '*/*', Referer: env.UPSTREAM + '/' });
    if (req.headers.has('Range')) headers.set('Range', req.headers.get('Range'));
    const res = await fetch(target, {
      method: req.method, headers,
      cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': ttl, '300-599': 0 } },
    });
    const out = new Headers(res.headers);
    out.delete('Set-Cookie');
    for (const [k, v] of Object.entries(cors)) out.set(k, v);
    if (res.ok) out.set('Cache-Control', `public, max-age=${ttl}`);
    return new Response(res.body, { status: res.status, headers: out });
  },
};
