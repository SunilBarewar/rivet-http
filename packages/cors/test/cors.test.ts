import type { AddressInfo } from 'node:net';
import rivet from 'rivet';
import { afterEach, describe, expect, it } from 'vitest';
import { cors, type CorsOptions } from '../src/index.ts';

let app: ReturnType<typeof rivet>;

async function start(options?: CorsOptions) {
  app = rivet();
  app.addMiddleware(cors(options));
  app.get('/items', (_req, res) => {
    res.json({ ok: true });
  });

  await new Promise<void>((resolve) => app.listen(0, resolve));
  const { port } = (app as unknown as { server: { address(): AddressInfo } }).server.address();
  return `http://localhost:${port}/items`;
}

async function request(options: CorsOptions | undefined, init: RequestInit) {
  const res = await fetch(await start(options), init);
  return { status: res.status, headers: res.headers };
}

const get = (options: CorsOptions | undefined, origin?: string) =>
  request(options, { headers: origin ? { origin } : {} });

const preflight = (options: CorsOptions | undefined, headers: Record<string, string> = {}) =>
  request(options, {
    method: 'OPTIONS',
    headers: {
      origin: 'https://a.com',
      'access-control-request-method': 'POST',
      ...headers,
    },
  });

afterEach(() => app.close());

describe('cors', () => {
  it('allows any origin by default', async () => {
    const { status, headers } = await get(undefined, 'https://a.com');
    expect(status).toBe(200);
    expect(headers.get('access-control-allow-origin')).toBe('*');
    expect(headers.get('vary')).toBeNull();
  });

  it('reflects the origin when origin is true', async () => {
    const { headers } = await get({ origin: true }, 'https://a.com');
    expect(headers.get('access-control-allow-origin')).toBe('https://a.com');
    expect(headers.get('vary')).toBe('Origin');
  });

  it.each<[NonNullable<CorsOptions['origin']>, string, string | null]>([
    ['https://a.com', 'https://a.com', 'https://a.com'],
    ['https://a.com', 'https://b.com', null],
    [['https://x.com', /\.a\.com$/], 'https://api.a.com', 'https://api.a.com'],
    [['https://x.com', /\.a\.com$/], 'https://b.com', null],
    [(origin) => origin.endsWith('.dev'), 'http://app.dev', 'http://app.dev'],
    [false, 'https://a.com', null],
  ])('origin %s with request from %s -> %s', async (origin, requestOrigin, expected) => {
    const { status, headers } = await get({ origin }, requestOrigin);
    expect(status).toBe(200);
    expect(headers.get('access-control-allow-origin')).toBe(expected);
  });

  it('sends no origin header for a same-origin request when origin is restricted', async () => {
    const { headers } = await get({ origin: 'https://a.com' });
    expect(headers.get('access-control-allow-origin')).toBeNull();
  });

  it('adds credentials and exposed headers to actual requests', async () => {
    const { headers } = await get(
      { origin: true, credentials: true, exposedHeaders: ['X-Total', 'X-Page'] },
      'https://a.com',
    );
    expect(headers.get('access-control-allow-credentials')).toBe('true');
    expect(headers.get('access-control-expose-headers')).toBe('X-Total, X-Page');
  });

  it('answers a preflight with 204 and the default methods', async () => {
    const { status, headers } = await preflight(undefined);
    expect(status).toBe(204);
    expect(headers.get('access-control-allow-methods')).toBe('GET, HEAD, PUT, PATCH, POST, DELETE');
    expect(headers.get('access-control-max-age')).toBeNull();
  });

  it('reflects requested headers in a preflight', async () => {
    const { headers } = await preflight(undefined, {
      'access-control-request-headers': 'content-type,x-token',
    });
    expect(headers.get('access-control-allow-headers')).toBe('content-type,x-token');
    expect(headers.get('vary')).toBe('Access-Control-Request-Headers');
  });

  it('uses configured methods, headers and maxAge in a preflight', async () => {
    const { headers } = await preflight(
      { methods: ['GET', 'POST'], allowedHeaders: ['Content-Type'], maxAge: 600 },
      { 'access-control-request-headers': 'x-token' },
    );
    expect(headers.get('access-control-allow-methods')).toBe('GET, POST');
    expect(headers.get('access-control-allow-headers')).toBe('Content-Type');
    expect(headers.get('access-control-max-age')).toBe('600');
  });

  it('lets a disallowed preflight fall through to the 404', async () => {
    const { status, headers } = await preflight({ origin: 'https://b.com' });
    expect(status).toBe(404);
    expect(headers.get('access-control-allow-origin')).toBeNull();
  });

  it('treats OPTIONS without access-control-request-method as a normal request', async () => {
    const { status } = await request(undefined, { method: 'OPTIONS' });
    expect(status).toBe(404);
  });
});
