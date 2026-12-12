import { describe, expect, it } from 'vitest';
import { RouteTree, tokenize } from '../../src/router/route-tree.ts';

function treeOf(...patterns: Array<string>) {
  const tree = new RouteTree<string>('GET');
  for (const pattern of patterns) tree.insert(pattern, pattern);
  return tree;
}

describe('tokenize', () => {
  it.each([
    ['/', [{ kind: 'static', text: '/' }]],
    ['/users/', [{ kind: 'static', text: '/users/' }]],
    [
      '/users/:id/posts',
      [
        { kind: 'static', text: '/users/' },
        { kind: 'param', name: 'id' },
        { kind: 'static', text: '/posts' },
      ],
    ],
    [
      '/static/*path',
      [
        { kind: 'static', text: '/static/' },
        { kind: 'wildcard', name: 'path' },
      ],
    ],
  ])('tokenize(%j)', (pattern, expected) => {
    expect(tokenize(pattern)).toEqual(expected);
  });

  it.each([
    ['/users/user-:id', 'must start a segment'],
    ['/users/:', 'bad name'],
    ['/users/:1d', 'bad name'],
    ['/:id/x/:id', 'used twice'],
    ['/files/*path/meta', 'wildcard must be the last segment'],
  ])('rejects %j', (pattern, message) => {
    expect(() => tokenize(pattern)).toThrow(message);
  });
});

describe('RouteTree static routes', () => {
  const tree = treeOf('/', '/users', '/users/new', '/user', '/u');

  it.each(['/', '/users', '/users/new', '/user', '/u'])('finds %j', (path) => {
    expect(tree.search(path)).toEqual({ value: path, params: {} });
  });

  it.each(['', '/use', '/users/', '/users/ne', '/users/newer', '/x'])('misses %j', (path) => {
    expect(tree.search(path)).toBeUndefined();
  });

  it('finds routes regardless of insert order', () => {
    const reversed = treeOf('/users/new', '/users', '/u', '/user', '/');

    expect(reversed.search('/users')?.value).toBe('/users');
    expect(reversed.search('/u')?.value).toBe('/u');
    expect(reversed.search('/')?.value).toBe('/');
  });

  it('throws on a duplicate', () => {
    expect(() => treeOf('/users', '/users')).toThrow(
      'Route GET /users is registered more than once',
    );
  });
});

describe('RouteTree params', () => {
  const tree = treeOf(
    '/users',
    '/users/new',
    '/users/:id',
    '/users/:id/posts',
    '/users/:id/posts/:postId',
  );

  it('captures a param', () => {
    expect(tree.search('/users/42')).toEqual({ value: '/users/:id', params: { id: '42' } });
  });

  it('captures several params', () => {
    expect(tree.search('/users/42/posts/7')).toEqual({
      value: '/users/:id/posts/:postId',
      params: { id: '42', postId: '7' },
    });
  });

  it('prefers a static segment over a param', () => {
    expect(tree.search('/users/new')).toEqual({ value: '/users/new', params: {} });
  });

  it('backtracks into the param when the static branch dead-ends', () => {
    expect(tree.search('/users/new/posts')).toEqual({
      value: '/users/:id/posts',
      params: { id: 'new' },
    });
  });

  it('drops params from a failed branch', () => {
    expect(tree.search('/users/42/comments')).toBeUndefined();
  });

  it.each(['/users/', '/users//posts', '/users/42/'])(
    'does not match an empty or extra segment: %j',
    (path) => {
      expect(tree.search(path)).toBeUndefined();
    },
  );

  it('shares a param node between routes with the same name', () => {
    expect(() => treeOf('/a/:id', '/a/:id/b')).not.toThrow();
  });

  it('throws when two params at the same position have different names', () => {
    expect(() => treeOf('/users/:id', '/users/:userId/posts')).toThrow(
      'Route GET /users/:userId/posts: ":userId" conflicts with ":id"',
    );
  });

  it('throws on the same param route twice', () => {
    expect(() => treeOf('/users/:id', '/users/:id')).toThrow('registered more than once');
  });
});

describe('RouteTree wildcards', () => {
  const tree = treeOf('/static/*path', '/static/index.html', '/static/:file/raw');

  it('takes the rest of the path', () => {
    expect(tree.search('/static/css/site.css')).toEqual({
      value: '/static/*path',
      params: { path: 'css/site.css' },
    });
  });

  it('comes after static and param routes', () => {
    expect(tree.search('/static/index.html')?.value).toBe('/static/index.html');
    expect(tree.search('/static/logo.png/raw')).toEqual({
      value: '/static/:file/raw',
      params: { file: 'logo.png' },
    });
  });

  it('falls back to the wildcard when a param branch dead-ends', () => {
    expect(tree.search('/static/logo.png/other')).toEqual({
      value: '/static/*path',
      params: { path: 'logo.png/other' },
    });
  });

  it('does not match an empty rest', () => {
    expect(tree.search('/static/')).toBeUndefined();
  });
});
