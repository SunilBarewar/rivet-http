import { describe, expect, it } from 'vitest';
import { compileRoutes } from '../../src/router/compile.ts';
import { assertValidPath, findChain, joinPaths, matchesPrefix } from '../../src/router/match.ts';
import { Router } from '../../src/router/router.ts';
import type { Handler } from '../../src/types.ts';

describe('joinPaths', () => {
  it.each([
    // [prefix, path, expected]
    ['', '/users', '/users'],
    ['/admin', '/users', '/admin/users'],
    ['/admin', '/', '/admin'],
    ['/', '/users', '/users'],
    ['/admin/', '/users', '/admin/users'],
    ['', '/', '/'],
    ['/', '/', '/'],
    ['/admin/users', '/list', '/admin/users/list'],
  ])('joinPaths(%j, %j) is %j', (prefix, path, expected) => {
    expect(joinPaths(prefix, path)).toBe(expected);
  });

  it('keeps a trailing slash on the path, since matching is strict', () => {
    expect(joinPaths('/admin', '/users/')).toBe('/admin/users/');
  });

  it('joins step by step the same way compile will, one router level at a time', () => {
    const admin = joinPaths('', '/admin');
    const users = joinPaths(admin, '/users');
    expect(joinPaths(users, '/list')).toBe('/admin/users/list');
    expect(joinPaths(users, '/')).toBe('/admin/users');
  });
});

describe('matchesPrefix', () => {
  it.each([
    // [prefix, path, expected]
    ['/', '/', true],
    ['/', '/anything/at/all', true],
    ['', '/users', true],
    ['/admin', '/admin', true],
    ['/admin', '/admin/', true],
    ['/admin', '/admin/users', true],
    ['/admin', '/administrator', false],
    ['/admin', '/admi', false],
    ['/admin/users', '/admin', false],
    ['/admin/users', '/admin/users/42', true],
    ['/admin/', '/admin/users', true],
    ['/admin/', '/admin', true],
  ])('matchesPrefix(%j, %j) is %j', (prefix, path, expected) => {
    expect(matchesPrefix(prefix, path)).toBe(expected);
  });
});

describe('assertValidPath', () => {
  it.each(['/', '/users', '/admin/users', '/users/'])('accepts %j', (path) => {
    expect(() => assertValidPath(path)).not.toThrow();
  });

  it.each(['', 'users', 'admin/users'])('rejects %j without a leading slash', (path) => {
    expect(() => assertValidPath(path)).toThrow('paths must start with "/"');
  });

  it.each(['//', '//admin', '/admin//users'])('rejects %j with a double slash', (path) => {
    expect(() => assertValidPath(path)).toThrow('paths cannot contain "//"');
  });
});

const handler = (): Handler => () => {};

function setup() {
  const app = new Router();
  const admin = new Router();
  const [logger, auth, dashboard, timer] = [handler(), handler(), handler(), handler()];

  admin.addMiddleware(auth);
  admin.get('/dashboard', dashboard);

  app.addMiddleware(logger);
  app.addRouter('/admin', admin);
  app.addMiddleware(timer);

  return { compiled: compileRoutes(app), logger, auth, dashboard, timer };
}

describe('findChain', () => {
  it('returns the compiled chain for a matching route', () => {
    const { compiled, logger, auth, dashboard } = setup();

    expect(findChain(compiled, 'GET', '/admin/dashboard').value).toEqual([logger, auth, dashboard]);
  });

  it('runs only middleware for every path when no route matches', () => {
    const { compiled, logger, timer } = setup();

    expect(findChain(compiled, 'GET', '/admin/nope').value).toEqual([logger, timer]);
    expect(findChain(compiled, 'GET', '/blog').value).toEqual([logger, timer]);
  });

  it('treats a known path with the wrong method as unmatched', () => {
    const { compiled, logger, timer } = setup();

    expect(findChain(compiled, 'POST', '/admin/dashboard').value).toEqual([logger, timer]);
  });

  it('counts middleware in a router mounted at / as every-path middleware', () => {
    const app = new Router();
    const shared = new Router();
    const cors = handler();

    shared.addMiddleware(cors);
    app.addRouter('/', shared);

    expect(findChain(compileRoutes(app), 'GET', '/nope').value).toEqual([cors]);
  });

  it('returns the params of a dynamic route', () => {
    const app = new Router();
    const show = handler();
    app.get('/users/:id', show);

    expect(findChain(compileRoutes(app), 'GET', '/users/42')).toEqual({
      value: [show],
      params: { id: '42' },
    });
  });

  it('returns no params when nothing matches', () => {
    const { compiled } = setup();

    expect(findChain(compiled, 'GET', '/nope').params).toEqual({});
  });
});
