/*
  Pancake search worker (Cloudflare Workers, free plan is enough).

  Why it exists: Brave Search's own website can't be shown inside other sites,
  so Pancake uses the official Brave Search API instead. The API needs a secret key,
  and a key can't be put in a public website, so this small worker keeps the key
  hidden and returns only the search results.

  It has two jobs:
    /search?q=...&offset=0   -> Brave Search API results (web + videos), trimmed down
    /frame?url=...           -> says whether a page allows being shown inside other sites.
                                It only reads the page's security headers and never
                                sends the page itself back, so it isn't a proxy.

  Settings (Worker -> Settings -> Variables and secrets):
    BRAVE_API_KEY    (secret)  your key from api-dashboard.search.brave.com
    ALLOWED_ORIGINS  (text)    your site, e.g. https://averytiredpancake.github.io
    SAFESEARCH       (text)    optional: strict (default), moderate or off
*/
export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const origins = String(env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim().replace(/\/+$/, '')).filter(Boolean);
    const origin = req.headers.get('Origin') || '';
    const allowed = origins.includes(origin);
    const cors = { 'Access-Control-Allow-Origin': allowed ? origin : (origins[0] || ''), 'Access-Control-Allow-Methods': 'GET, OPTIONS', 'Access-Control-Allow-Headers': 'Accept', 'Vary': 'Origin' };
    const json = (data, status = 200, extra = {}) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...cors, ...extra } });

    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (req.method !== 'GET') return json({ error: 'Only GET requests are allowed.' }, 405);
    if (!allowed) return json({ error: 'This website is not allowed to use this search. Add it to ALLOWED_ORIGINS.' }, 403);

    if (url.pathname === '/search') {
      const q = (url.searchParams.get('q') || '').trim().slice(0, 300);
      const offset = Math.max(0, Math.min(9, parseInt(url.searchParams.get('offset') || '0', 10) || 0));
      if (!q) return json({ error: 'Type something to search for.' }, 400);
      if (!env.BRAVE_API_KEY) return json({ error: 'The Brave Search API key is missing from the worker settings.' }, 500);
      const safe = ['strict', 'moderate', 'off'].includes(env.SAFESEARCH) ? env.SAFESEARCH : 'strict';

      // Cache identical searches for 10 minutes so they don't use up your Brave credits.
      const cacheKey = new Request('https://pancake-search.cache/search?q=' + encodeURIComponent(q.toLowerCase()) + '&o=' + offset + '&s=' + safe);
      const cached = await caches.default.match(cacheKey);
      if (cached) return json(await cached.json());

      const api = new URL('https://api.search.brave.com/res/v1/web/search');
      api.searchParams.set('q', q);
      api.searchParams.set('count', '20');
      api.searchParams.set('offset', String(offset));
      api.searchParams.set('safesearch', safe);
      const r = await fetch(api, { headers: { 'Accept': 'application/json', 'X-Subscription-Token': env.BRAVE_API_KEY } });
      if (r.status === 429) return json({ error: 'Too many searches right now. Try again in a moment.' }, 429);
      if (r.status === 401 || r.status === 403) return json({ error: 'The Brave Search API key was not accepted. Check it in the worker settings.' }, 502);
      if (!r.ok) return json({ error: 'Brave Search returned an error (' + r.status + ').' }, 502);
      const d = await r.json();
      const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
      const ok = u => /^https?:\/\//.test(u || '');
      const out = {
        query: (d.query && d.query.altered) || q,
        more: !!(d.query && d.query.more_results_available),
        web: ((d.web && d.web.results) || []).filter(x => ok(x.url)).map(x => ({
          title: x.title || '', url: x.url, description: x.description || '', host: host(x.url),
          favicon: (x.meta_url && x.meta_url.favicon) || (x.profile && x.profile.img) || '', age: x.age || ''
        })),
        videos: ((d.videos && d.videos.results) || []).filter(x => ok(x.url)).slice(0, 8).map(x => ({
          title: x.title || '', url: x.url, host: host(x.url),
          thumbnail: (x.thumbnail && x.thumbnail.src) || '', duration: (x.video && x.video.duration) || '', creator: (x.video && x.video.creator) || ''
        }))
      };
      ctx.waitUntil(caches.default.put(cacheKey, new Response(JSON.stringify(out), { headers: { 'Cache-Control': 'max-age=600' } })));
      return json(out);
    }

    if (url.pathname === '/frame') {
      let target;
      try { target = new URL(url.searchParams.get('url') || ''); } catch { return json({ error: 'That address is not valid.' }, 400); }
      if (!/^https?:$/.test(target.protocol)) return json({ error: 'Only web addresses can be checked.' }, 400);
      try {
        const r = await fetch(target.toString(), { method: 'GET', redirect: 'follow', headers: { 'User-Agent': 'Mozilla/5.0 (compatible; PancakeFrameCheck/1.0)' }, cf: { cacheTtl: 3600 } });
        if (r.body) ctx.waitUntil(r.body.cancel());
        const xfo = (r.headers.get('x-frame-options') || '').toLowerCase();
        const csp = (r.headers.get('content-security-policy') || '').toLowerCase();
        const fa = /frame-ancestors([^;]*)/.exec(csp);
        let embeddable = !(xfo.includes('deny') || xfo.includes('sameorigin'));
        if (fa) {
          const tokens = fa[1].trim().split(/\s+/).filter(Boolean);
          const oh = origin ? new URL(origin).host : '';
          embeddable = tokens.includes('*') || tokens.includes('https:') || tokens.includes(origin) || tokens.includes(oh) ||
            tokens.some(t => t.startsWith('https://*.') && oh.endsWith(t.slice(9))) || tokens.some(t => t.startsWith('*.') && oh.endsWith(t.slice(1)));
          if (tokens.includes("'none'")) embeddable = false;
        }
        return json({ embeddable, status: r.status }, 200, { 'Cache-Control': 'max-age=3600' });
      } catch {
        return json({ embeddable: null });
      }
    }

    return json({ error: 'Not found.' }, 404);
  }
};
