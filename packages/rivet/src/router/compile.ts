import { joinPaths, matchesPrefix, routeKey } from './match.ts';
import type { Router } from './router.ts';
import type { Handler } from '../types.ts';

export type CompiledRoutes = {
  // Route key -> every handler to run for it, in order (middleware, then route).
  routes: Map<string, Array<Handler>>;
  // Middleware for every path ('/'), run before the 404 when no route matches.
  unmatched: Array<Handler>;
};

type ScopedMiddleware = {
  prefix: string;
  handler: Handler;
};

export function compileRoutes(root: Router): CompiledRoutes {
  const routes = new Map<string, Array<Handler>>();
  const unmatched: Array<Handler> = [];

  /*
    Walks one router with the prefix it is mounted at, the middleware
    registered before it, and the routers above it (to catch cycles).
  */
  const walk = (
    router: Router,
    prefix: string,
    inherited: ReadonlyArray<ScopedMiddleware>,
    ancestors: ReadonlyArray<Router>,
  ) => {
    if (ancestors.includes(router)) {
      throw new Error(`Router at '${prefix}' is mounted inside itself`);
    }
    router.freeze();

    // A copy, so middleware added here doesn't leak back to the parent.
    const middlewares = [...inherited];
    const path = [...ancestors, router];

    for (const layer of router.layers) {
      if (layer.kind === 'middleware') {
        const scoped = { prefix: joinPaths(prefix, layer.path), handler: layer.handler };
        middlewares.push(scoped);
        if (scoped.prefix === '/') unmatched.push(layer.handler);
        continue;
      }

      if (layer.kind === 'router') {
        walk(layer.router, joinPaths(prefix, layer.path), middlewares, path);
        continue;
      }

      const fullPath = joinPaths(prefix, layer.path);
      const key = routeKey(layer.method, fullPath);
      if (routes.has(key)) {
        throw new Error(`Route ${key} is registered more than once`);
      }

      const chain = middlewares
        .filter((middleware) => matchesPrefix(middleware.prefix, fullPath))
        .map((middleware) => middleware.handler);

      routes.set(key, [...chain, ...layer.handlers]);
    }
  };

  walk(root, '', [], []);

  return { routes, unmatched };
}
