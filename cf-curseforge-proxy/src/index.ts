export interface Env {
  CURSEFORGE_API_KEY?: string;
}

const UPSTREAM_ORIGIN = 'https://api.curseforge.com';
const MAX_POST_BYTES = 64 * 1024;

const ALLOWED_GET_PATTERNS: RegExp[] = [
  /^\/v1\/categories$/,
  /^\/v1\/mods\/search$/,
  /^\/v1\/mods\/\d+$/,
  /^\/v1\/mods\/\d+\/description$/,
  /^\/v1\/mods\/\d+\/files$/,
  /^\/v1\/mods\/\d+\/files\/\d+$/,
];

const ALLOWED_POST_PATHS = new Set<string>(['/v1/mods', '/v1/mods/files']);

export function isAllowedCurseForgeRoute(method: string, pathname: string): boolean {
  const m = method.toUpperCase();
  if (m === 'GET') {
    return ALLOWED_GET_PATTERNS.some((re) => re.test(pathname));
  }
  if (m === 'POST') {
    return ALLOWED_POST_PATHS.has(pathname);
  }
  return false;
}

function jsonResponse(body: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const method = request.method.toUpperCase();

    if (method === 'GET' && url.pathname === '/health') {
      return jsonResponse({ ok: true }, 200);
    }

    if (method !== 'GET' && method !== 'POST') {
      return jsonResponse({ error: 'Method not allowed' }, 405);
    }

    if (!isAllowedCurseForgeRoute(method, url.pathname)) {
      return jsonResponse({ error: 'Route not allowed' }, 404);
    }

    const apiKey = env.CURSEFORGE_API_KEY?.trim();
    if (!apiKey) {
      return jsonResponse(
        { error: 'Proxy secret CURSEFORGE_API_KEY is not configured' },
        503,
      );
    }

    let body: ArrayBuffer | undefined;
    if (method === 'POST') {
      const contentLength = Number(request.headers.get('content-length') ?? '0');
      if (Number.isFinite(contentLength) && contentLength > MAX_POST_BYTES) {
        return jsonResponse({ error: 'Request body too large (max 64 KB)' }, 413);
      }
      const raw = await request.arrayBuffer();
      if (raw.byteLength > MAX_POST_BYTES) {
        return jsonResponse({ error: 'Request body too large (max 64 KB)' }, 413);
      }
      body = raw;
    }

    const upstreamUrl = new URL(`${url.pathname}${url.search}`, UPSTREAM_ORIGIN);
    const headers = new Headers();
    headers.set('Accept', 'application/json');
    headers.set('x-api-key', apiKey);
    headers.set('User-Agent', 'Aetherium-CurseForge-Proxy/1.0');
    if (method === 'POST') {
      headers.set('Content-Type', request.headers.get('content-type') || 'application/json');
    }

    const cacheTtl =
      method === 'GET'
        ? url.pathname === '/v1/categories'
          ? 3600
          : 300
        : 0;

    const init: RequestInit & { cf?: { cacheTtl?: number; cacheEverything?: boolean } } = {
      method,
      headers,
      body,
      redirect: 'manual',
    };
    if (cacheTtl > 0) {
      init.cf = { cacheTtl, cacheEverything: true };
    }

    const upstreamResp = await fetch(upstreamUrl.toString(), init);
    const respHeaders = new Headers();
    const ct = upstreamResp.headers.get('content-type');
    if (ct) respHeaders.set('content-type', ct);
    respHeaders.set('cache-control', cacheTtl > 0 ? `public, max-age=${cacheTtl}` : 'no-store');
    respHeaders.set('x-content-type-options', 'nosniff');

    return new Response(upstreamResp.body, {
      status: upstreamResp.status,
      headers: respHeaders,
    });
  },
};
