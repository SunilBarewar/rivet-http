import type { AddressInfo } from 'node:net';
import rivet from 'rivet';
import { afterEach, describe, expect, it } from 'vitest';
import { bodyParser } from '../src/index.ts';

let app: ReturnType<typeof rivet>;

async function start() {
  app = rivet();
  app.addMiddleware(bodyParser());
  app.post('/echo', (req, res) => {
    res.json({ body: req.body as Record<string, unknown> });
  });
  app.addErrorHandler((error, _req, res) => {
    res.status(400).json({ error: error instanceof Error ? error.message : 'unknown' });
  });

  await new Promise<void>((resolve) => app.listen(0, resolve));
  // The Application doesn't expose its server, so read the port off it for tests.
  const { port } = (app as unknown as { server: { address(): AddressInfo } }).server.address();
  return `http://localhost:${port}/echo`;
}

async function post(contentType: string | undefined, body: string) {
  const url = await start();
  const headers: Record<string, string> = contentType ? { 'content-type': contentType } : {};
  const res = await fetch(url, { method: 'POST', headers, body });
  return { status: res.status, json: (await res.json()) as Record<string, unknown> };
}

afterEach(() => app.close());

describe('bodyParser', () => {
  it.each([
    'application/json',
    'application/json; charset=utf-8',
    'Application/JSON ; charset=UTF-8',
  ])('parses JSON for %j', async (contentType) => {
    expect(await post(contentType, '{"name":"ada"}')).toEqual({
      status: 200,
      json: { body: { name: 'ada' } },
    });
  });

  it('sends invalid JSON to the error handler', async () => {
    expect(await post('application/json; charset=utf-8', '{nope')).toEqual({
      status: 400,
      json: { error: 'Invalid JSON body' },
    });
  });

  it.each(['text/plain', 'application/jsonx', undefined])(
    'keeps the raw string for %j',
    async (contentType) => {
      expect(await post(contentType, '{"name":"ada"}')).toEqual({
        status: 200,
        json: { body: '{"name":"ada"}' },
      });
    },
  );
});
