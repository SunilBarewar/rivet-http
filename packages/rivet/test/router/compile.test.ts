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

  it('collects middleware for every path for unmatched requests', () => {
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

  it('applies scoped middleware only to routes under its path', () => {
    const router = new Router();
    const auth = handler();
    const dashboard = handler();
    const blog = handler();
    const administrator = handler();

    router.addMiddleware('/admin', auth);
    router.get('/admin/dashboard', dashboard);
    router.get('/blog', blog);
    router.get('/administrator', administrator);

    const { routes, unmatched } = compileRoutes(router);

    expect(routes.get('GET /admin/dashboard')).toEqual([auth, dashboard]);
    expect(routes.get('GET /blog')).toEqual([blog]);
    expect(routes.get('GET /administrator')).toEqual([administrator]);
    expect(unmatched).toEqual([]);
  });

  it('puts every route handler after the middleware, in order', () => {
    const router = new Router();
    const logger = handler();
    const authenticate = handler();
    const validate = handler();
    const create = handler();

    router.addMiddleware(logger);
    router.post('/users', authenticate, validate, create);

    expect(compileRoutes(router).routes.get('POST /users')).toEqual([
      logger,
      authenticate,
      validate,
      create,
    ]);
  });
});

describe('compileRoutes with nested routers', () => {
  it('builds full paths and chains through every level', () => {
    const app = new Router();
    const admin = new Router();
    const users = new Router();
    const [logger, auth, health, dashboard, list] = [
      handler(),
      handler(),
      handler(),
      handler(),
      handler(),
    ];

    users.get('/list', list);

    admin.addMiddleware(auth);
    admin.get('/dashboard', dashboard);
    admin.addRouter('/users', users);

    app.addMiddleware(logger);
    app.addRouter('/admin', admin);
    app.get('/health', health);

    const { routes, unmatched } = compileRoutes(app);

    expect(routes).toEqual(
      new Map([
        ['GET /admin/dashboard', [logger, auth, dashboard]],
        ['GET /admin/users/list', [logger, auth, list]],
        ['GET /health', [logger, health]],
      ]),
    );
    expect(unmatched).toEqual([logger]);
  });

  it("doesn't leak a child router's middleware to the parent", () => {
    const app = new Router();
    const admin = new Router();
    const auth = handler();
    const health = handler();

    admin.addMiddleware(auth);
    admin.get('/dashboard', handler());
    app.addRouter('/admin', admin);
    app.get('/health', health);

    expect(compileRoutes(app).routes.get('GET /health')).toEqual([health]);
  });

  it("doesn't apply parent middleware registered after the mount", () => {
    const app = new Router();
    const admin = new Router();
    const timer = handler();
    const dashboard = handler();

    admin.get('/dashboard', dashboard);
    app.addRouter('/admin', admin);
    app.addMiddleware(timer);

    expect(compileRoutes(app).routes.get('GET /admin/dashboard')).toEqual([dashboard]);
  });

  it('keeps registration order inside a child router', () => {
    const app = new Router();
    const admin = new Router();
    const auth = handler();
    const a = handler();
    const b = handler();

    admin.get('/a', a);
    admin.addMiddleware(auth);
    admin.get('/b', b);
    app.addRouter('/admin', admin);

    const { routes } = compileRoutes(app);

    expect(routes.get('GET /admin/a')).toEqual([a]);
    expect(routes.get('GET /admin/b')).toEqual([auth, b]);
  });

  it('gives a router mounted twice the middleware of each parent', () => {
    const app = new Router();
    const admin = new Router();
    const staff = new Router();
    const users = new Router();
    const [adminAuth, staffAuth, list] = [handler(), handler(), handler()];

    users.get('/list', list);
    admin.addMiddleware(adminAuth);
    admin.addRouter('/users', users);
    staff.addMiddleware(staffAuth);
    staff.addRouter('/', users);
    app.addRouter('/admin', admin);
    app.addRouter('/staff', staff);

    const { routes } = compileRoutes(app);

    expect(routes.get('GET /admin/users/list')).toEqual([adminAuth, list]);
    expect(routes.get('GET /staff/list')).toEqual([staffAuth, list]);
  });

  it("maps a child's '/' route to the mount path", () => {
    const app = new Router();
    const admin = new Router();
    const index = handler();

    admin.get('/', index);
    app.addRouter('/admin', admin);

    expect([...compileRoutes(app).routes.keys()]).toEqual(['GET /admin']);
  });

  it('includes routes added to a child after it was mounted', () => {
    const app = new Router();
    const admin = new Router();
    const late = handler();

    app.addRouter('/admin', admin);
    admin.get('/late', late);

    expect(compileRoutes(app).routes.get('GET /admin/late')).toEqual([late]);
  });

  it('throws on a duplicate route across routers', () => {
    const app = new Router();
    const admin = new Router();

    admin.get('/users', handler());
    app.addRouter('/admin', admin);
    app.get('/admin/users', handler());

    expect(() => compileRoutes(app)).toThrow('Route GET /admin/users is registered more than once');
  });

  it('throws when a router is mounted inside itself', () => {
    const direct = new Router();
    direct.addRouter('/self', direct);

    const outer = new Router();
    const inner = new Router();
    outer.addRouter('/inner', inner);
    inner.addRouter('/outer', outer);

    expect(() => compileRoutes(direct)).toThrow("Router at '/self' is mounted inside itself");
    expect(() => compileRoutes(outer)).toThrow("Router at '/inner/outer' is mounted inside itself");
  });

  it('freezes every router it compiles', () => {
    const app = new Router();
    const admin = new Router();
    app.addRouter('/admin', admin);

    compileRoutes(app);

    expect(() => app.get('/late', handler())).toThrow('after the app has started');
    expect(() => admin.get('/late', handler())).toThrow('after the app has started');
  });
});
