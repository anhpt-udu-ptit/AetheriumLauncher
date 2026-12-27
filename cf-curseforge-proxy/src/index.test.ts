import { afterEach, describe, expect, it, vi } from 'vitest';
import worker, { isAllowedCurseForgeRoute } from './index';

describe('aetherium-curseforge-proxy', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('allows only expected CurseForge read/batch endpoints', () => {
    expect(isAllowedCurseForgeRoute('GET', '/v1/categories')).toBe(true);
    expect(isAllowedCurseForgeRoute('GET', '/v1/mods/search')).toBe(true);
    expect(isAllowedCurseForgeRoute('GET', '/v1/mods/238222')).toBe(true);
    expect(isAllowedCurseForgeRoute('GET', '/v1/mods/238222/description')).toBe(true);
    expect(isAllowedCurseForgeRoute('GET', '/v1/mods/238222/files')).toBe(true);
    expect(isAllowedCurseForgeRoute('GET', '/v1/mods/238222/files/123456')).toBe(true);
    expect(isAllowedCurseForgeRoute('POST', '/v1/mods')).toBe(true);
    expect(isAllowedCurseForgeRoute('POST', '/v1/mods/files')).toBe(true);

    expect(isAllowedCurseForgeRoute('GET', '/v1/mods/not-a-number')).toBe(false);
    expect(isAllowedCurseForgeRoute('GET', '/v1/games')).toBe(false);
    expect(isAllowedCurseForgeRoute('DELETE', '/v1/mods/123')).toBe(false);
    expect(isAllowedCurseForgeRoute('POST', '/v1/mods/search')).toBe(false);
  });

  it('returns 503 when CURSEFORGE_API_KEY secret is missing', async () => {
    const req = new Request('https://proxy.example/v1/categories');
    const resp = await worker.fetch(req, {});
    expect(resp.status).toBe(503);
  });

  it('returns 404 on disallowed routes and 405 on disallowed methods', async () => {
    const env = { CURSEFORGE_API_KEY: 'test-secret' };
    expect((await worker.fetch(new Request('https://proxy.example/v1/admin'), env)).status).toBe(404);
    expect(
      (await worker.fetch(new Request('https://proxy.example/v1/categories', { method: 'DELETE' }), env))
        .status,
    ).toBe(405);
  });

  it('returns 413 when POST body exceeds 64 KB', async () => {
    const bigBody = new Uint8Array(64 * 1024 + 1);
    const req = new Request('https://proxy.example/v1/mods', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: bigBody,
    });
    const resp = await worker.fetch(req, { CURSEFORGE_API_KEY: 'test-secret' });
    expect(resp.status).toBe(413);
  });

  it('forwards allowed requests with x-api-key and strips client Cookie/Authorization', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: [] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      );

    const req = new Request('https://proxy.example/v1/categories?gameId=432', {
      headers: {
        cookie: 'session=secret',
        authorization: 'Bearer leak',
      },
    });
    const resp = await worker.fetch(req, { CURSEFORGE_API_KEY: 'server-cf-key' });
    expect(resp.status).toBe(200);
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    const [targetUrl, init] = fetchSpy.mock.calls[0];
    expect(targetUrl).toBe('https://api.curseforge.com/v1/categories?gameId=432');
    const forwardedHeaders = new Headers((init as RequestInit).headers);
    expect(forwardedHeaders.get('x-api-key')).toBe('server-cf-key');
    expect(forwardedHeaders.get('cookie')).toBeNull();
    expect(forwardedHeaders.get('authorization')).toBeNull();
  });
});
