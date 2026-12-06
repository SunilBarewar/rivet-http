import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { Request } from '../../src/http/request.ts';
import { Response } from '../../src/http/response.ts';

describe('res.sendFile', () => {
  let dir: string;
  let server: Server<typeof Request, typeof Response>;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'rivet-'));
    await writeFile(join(dir, 'index.html'), '<h1>Hello</h1>');
    await writeFile(join(dir, 'data.bin'), 'raw');
  });

  afterAll(() => rm(dir, { recursive: true, force: true }));

  afterEach(() => new Promise<void>((resolve) => server.close(() => resolve())));

  async function request(handler: (req: Request, res: Response) => void) {
    server = createServer({ IncomingMessage: Request, ServerResponse: Response }, handler);
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const { port } = server.address() as AddressInfo;
    return fetch(`http://localhost:${port}/`);
  }

  it('sends an html file with an html content type', async () => {
    const response = await request((_req, res) => res.sendFile(join(dir, 'index.html')));

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(await response.text()).toBe('<h1>Hello</h1>');
  });

  it('keeps a status set before sending', async () => {
    const response = await request((_req, res) =>
      res.status(201).sendFile(join(dir, 'index.html')),
    );

    expect(response.status).toBe(201);
  });

  it('falls back to octet-stream for unknown extensions', async () => {
    const response = await request((_req, res) => res.sendFile(join(dir, 'data.bin')));

    expect(response.headers.get('content-type')).toBe('application/octet-stream');
  });

  it('responds 404 for a missing file without onError', async () => {
    const response = await request((_req, res) => res.sendFile(join(dir, 'missing.html')));

    expect(response.status).toBe(404);
  });

  it('passes read errors to onError instead of responding', async () => {
    const response = await request((_req, res) =>
      res.sendFile(join(dir, 'missing.html'), (error) => res.status(500).send(error.code ?? '')),
    );

    expect(response.status).toBe(500);
    expect(await response.text()).toBe('ENOENT');
  });
});
