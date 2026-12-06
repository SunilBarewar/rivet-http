import { describe, expect, it } from 'vitest';
import { compileRoutes } from '../../src/router/compile.ts';
import { Router } from '../../src/router/router.ts';
import type { Handler } from '../../src/types.ts';

const handler = (): Handler => () => {};

describe('compileRoutes', () => {
  it('gives a route only the middleware registered before it', () => {
    const router = new Router();
    const a = handler();
    const b = handler();
    const logger = handler();
    const c = handler();

    router.get('/a', a);
    router.get('/b', b);
    router.addMiddleware(logger);
    router.get('/c', c);

    const { routes } = compileRoutes(router);

    expect(routes.get('GET /a')).toEqual([a]);
    expect(routes.get('GET /b')).toEqual([b]);
    expect(routes.get('GET /c')).toEqual([logger, c]);
  });

  it('keeps middleware in registration order', () => {
    const router = new Router();
    const first = handler();
    const second = handler();
    const route = handler();

    router.addMiddleware(first);
    router.addMiddleware(second);
    router.get('/x', route);

    expect(compileRoutes(router).routes.get('GET /x')).toEqual([first, second, route]);
  });

  it('keys routes by method and exact path', () => {
    const router = new Router();
    router.get('/users', handler());
    router.post('/users', handler());

    const { routes } = compileRoutes(router);

    expect([...routes.keys()]).toEqual(['GET /users', 'POST /users']);
    expect(routes.get('GET /users/')).toBeUndefined();
  });

  it('collects all middleware for unmatched requests', () => {
    const router = new Router();
    const early = handler();
    const late = handler();

    router.addMiddleware(early);
    router.get('/a', handler());
    router.addMiddleware(late);

    expect(compileRoutes(router).unmatched).toEqual([early, late]);
  });

  it('throws on a duplicate route', () => {
    const router = new Router();
    router.get('/a', handler());
    router.get('/a', handler());

    expect(() => compileRoutes(router)).toThrow('Route GET /a is registered more than once');
  });

  it('rejects registrations after the router is frozen', () => {
    const router = new Router();
    router.freeze();

    expect(() => router.get('/late', handler())).toThrow('after the app has started');
    expect(() => router.addMiddleware(handler())).toThrow('after the app has started');
  });

  it('throws for nested routers and scoped middleware', () => {
    const mounted = new Router();
    mounted.addRouter('/admin', new Router());
    const scoped = new Router();
    scoped.addMiddleware('/admin', handler());

    expect(() => compileRoutes(mounted)).toThrow("Mounting at '/admin' is not supported yet");
    expect(() => compileRoutes(scoped)).toThrow("Mounting at '/admin' is not supported yet");
  });
});
