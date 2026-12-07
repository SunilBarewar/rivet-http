import { describe, expect, it } from 'vitest';
import { runChain } from '../../src/router/chain.ts';
import type { Request } from '../../src/http/request.ts';
import type { Response } from '../../src/http/response.ts';
import type { Handler } from '../../src/types.ts';

const req = {} as Request;
const res = {} as Response;

// Run a chain and report how it ended. A handler that responds never calls
// done, so resolve on the next tick in that case.
function run(chain: Handler[]) {
  return new Promise<{ error?: unknown; reachedEnd: boolean }>((resolve) => {
    runChain(chain, req, res, (error) => resolve({ error, reachedEnd: true }));
    setImmediate(() => resolve({ reachedEnd: false }));
  });
}

describe('runChain', () => {
  it('runs handlers in order while each calls next', async () => {
    const calls: string[] = [];
    const result = await run([
      (_req, _res, next) => {
        calls.push('first');
        next();
      },
      () => calls.push('route'),
      () => calls.push('never'),
    ]);

    expect(calls).toEqual(['first', 'route']);
    expect(result.reachedEnd).toBe(false);
  });

  it('calls done with no error when the chain runs out', async () => {
    expect(await run([(_req, _res, next) => next()])).toEqual({
      error: undefined,
      reachedEnd: true,
    });
    expect(await run([])).toEqual({ error: undefined, reachedEnd: true });
  });

  it('passes thrown errors and next(error) to done and stops the chain', async () => {
    const boom = new Error('boom');
    const calls: string[] = [];

    const thrown = await run([
      () => {
        throw boom;
      },
      () => calls.push('after throw'),
    ]);
    const passed = await run([(_req, _res, next) => next(boom), () => calls.push('after next')]);

    expect(thrown.error).toBe(boom);
    expect(passed.error).toBe(boom);
    expect(calls).toEqual([]);
  });

  it('passes a rejected async handler to done and stops the chain', async () => {
    const boom = new Error('boom');
    const calls: string[] = [];

    const result = await run([
      async () => {
        await Promise.resolve();
        throw boom;
      },
      () => calls.push('after reject'),
    ]);

    expect(result.error).toBe(boom);
    expect(calls).toEqual([]);
  });

  it('continues when an async handler calls next after awaiting', async () => {
    const calls: string[] = [];

    await run([
      async (_req, _res, next) => {
        await Promise.resolve();
        next();
      },
      () => calls.push('route'),
    ]);

    expect(calls).toEqual(['route']);
  });

  it('turns an undefined throw or rejection into an error', async () => {
    const thrown = await run([
      () => {
        throw undefined;
      },
    ]);
    const rejected = await run([() => Promise.reject(undefined)]);

    expect(thrown.error).toBeInstanceOf(Error);
    expect(rejected.error).toBeInstanceOf(Error);
  });
});
