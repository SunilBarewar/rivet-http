import type { CompiledRoutes } from './compile.ts';
import type { Handler } from '../types.ts';

/*
  Paths are expected to start with '/'.
  An empty prefix ('') means the root.
*/

export function routeKey(method: string, path: string): string {
  return `${method} ${path}`;
}

export function assertValidPath(path: string) {
  if (!path.startsWith('/')) {
    throw new Error(`Invalid path "${path}": paths must start with "/"`);
  }
  if (path.includes('//')) {
    throw new Error(`Invalid path "${path}": paths cannot contain "//"`);
  }
}

function withoutTrailingSlash(path: string): string {
  return path.endsWith('/') ? path.slice(0, -1) : path;
}

/*
  joinPaths('/admin', '/users')  -> '/admin/users'
  joinPaths('/admin', '/')       -> '/admin'
  joinPaths('/admin', '/users/') -> '/admin/users/'  (trailing slash kept, matching is strict)
*/
export function joinPaths(prefix: string, path: string): string {
  const base = withoutTrailingSlash(prefix);

  if (path === '/') {
    return base === '' ? '/' : base;
  }

  return base + path;
}

/*
  Matches whole segments: '/admin' covers '/admin' and '/admin/users',
  but not '/administrator'.
*/
export function matchesPrefix(prefix: string, path: string): boolean {
  const base = withoutTrailingSlash(prefix);

  if (base === '') return true;

  return path === base || path.startsWith(`${base}/`);
}

export function findChain(
  compiled: CompiledRoutes,
  method: string,
  path: string,
): ReadonlyArray<Handler> {
  return compiled.routes.get(routeKey(method, path)) ?? compiled.unmatched;
}
