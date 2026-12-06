import { describe, expect, it } from 'vitest';
import { assertValidPath, joinPaths, matchesPrefix, routeKey } from '../../src/router/match.ts';

describe('routeKey', () => {
  it('combines method and path', () => {
    expect(routeKey('GET', '/users')).toBe('GET /users');
  });
});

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
