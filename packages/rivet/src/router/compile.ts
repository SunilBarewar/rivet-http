import { joinPaths, matchesPrefix } from './match.ts';
import { RouteTree } from './route-tree.ts';
import type { Router } from './router.ts';
import type { Handler } from '../types.ts';

export type CompiledRoutes = {
  // Method -> tree whose values are every handler to run, in order (middleware, then route).
  trees: Map<string, RouteTree<Array<Handler>>>;
  // Middleware for every path ('/'), run before the 404 when no route matches.
  unmatched: Array<Handler>;
};

type ScopedMiddleware = {
  prefix: string;
  handler: Handler;
};

export function compileRoutes(root: Router): CompiledRoutes {
  const trees = new Map<string, RouteTree<Array<Handler>>>();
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
      const chain = middlewares
        .filter((middleware) => matchesPrefix(middleware.prefix, fullPath))
        .map((middleware) => middleware.handler);

      let tree = trees.get(layer.method);
      if (!tree) {
        tree = new RouteTree(layer.method);
        trees.set(layer.method, tree);
      }
      tree.insert(fullPath, [...chain, ...layer.handlers]);
    }
  };

  walk(root, '', [], []);

  return { trees, unmatched };
}
