import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';

// Example of the pattern for testing rivet: start a server on a random port
// (port 0), send real requests with fetch, and close it after each test.
// Swap the inline createServer for rivet's app once it exports one.
describe('http server', () => {
  let server: Server;

  afterEach(() => new Promise<void>((resolve) => server.close(() => resolve())));

  it('responds to a request', async () => {
    server = createServer((_req, res) => res.end('Hellow'));
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const { port } = server.address() as AddressInfo;

    const res = await fetch(`http://localhost:${port}/health`);

    expect(res.status).toBe(200);
    expect(await res.text()).toBe('Hellow');
  });
});
