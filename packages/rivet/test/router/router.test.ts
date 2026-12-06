import { describe, expect, it } from 'vitest';
import { Router } from '../../src/router/router.ts';
import type { Handler } from '../../src/types.ts';

const handler: Handler = () => {};

describe('Router.addMiddleware', () => {
  it('adds middleware for every path', () => {
    const router = new Router();
    router.addMiddleware(handler);

    expect(router.layers).toEqual([{ kind: 'middleware', path: '/', handler }]);
  });

  it('adds middleware scoped to a path', () => {
    const router = new Router();
    router.addMiddleware('/admin', handler);

    expect(router.layers).toEqual([{ kind: 'middleware', path: '/admin', handler }]);
  });

  it('throws when a path is given without a handler', () => {
    const router = new Router();
    // @ts-expect-error: not a valid overload, checked at runtime too
    expect(() => router.addMiddleware('/admin')).toThrow("addMiddleware('/admin') needs a handler");
  });
});

describe('Router.addRouter', () => {
  it('mounts a router at a path', () => {
    const router = new Router();
    const admin = new Router();
    router.addRouter('/admin', admin);

    expect(router.layers).toEqual([{ kind: 'router', path: '/admin', router: admin }]);
  });

  it('throws when not given a Router', () => {
    const router = new Router();
    // @ts-expect-error: not a Router, checked at runtime too
    expect(() => router.addRouter('/admin', handler)).toThrow("addRouter('/admin') needs a Router");
  });
});

describe('Router', () => {
  it('keeps layers in registration order', () => {
    const router = new Router();

    router.get('/a', handler);
    router.addRouter('/admin', new Router());
    router.addMiddleware(handler);

    expect(router.layers.map((layer) => layer.kind)).toEqual(['route', 'router', 'middleware']);
  });

  it('rejects invalid paths', () => {
    const router = new Router();

    expect(() => router.addMiddleware('admin', handler)).toThrow('paths must start with "/"');
    expect(() => router.addRouter('/admin//users', new Router())).toThrow(
      'paths cannot contain "//"',
    );
    expect(() => router.get('users', handler)).toThrow('paths must start with "/"');
    expect(() => router.post('', handler)).toThrow('paths must start with "/"');
  });

  it('rejects registrations after it is frozen', () => {
    const router = new Router();
    router.freeze();

    expect(() => router.addRouter('/admin', new Router())).toThrow('after the app has started');
    expect(() => router.addMiddleware('/admin', handler)).toThrow('after the app has started');
    expect(() => router.get('/a', handler)).toThrow('after the app has started');
  });
});
