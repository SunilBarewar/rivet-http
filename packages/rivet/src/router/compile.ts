import { routeKey } from './match.ts';
import type { Router } from './router.ts';
import type { Handler } from '../types.ts';

export type CompiledRoutes = {
  // Route key -> every handler to run for it, in order (middleware, then route).
  routes: Map<string, Array<Handler>>;
  unmatched: Array<Handler>;
};

export function compileRoutes(router: Router): CompiledRoutes {
  const routes = new Map<string, Array<Handler>>();

  const middlewares: Array<Handler> = [];

  for (const layer of router.layers) {
    // Temporary until compile walks nested routers and scoped middleware.
    if (layer.kind === 'router' || (layer.kind === 'middleware' && layer.path !== '/')) {
      throw new Error(`Mounting at '${layer.path}' is not supported yet`);
    }

    if (layer.kind === 'middleware') {
      middlewares.push(layer.handler);
      continue;
    }

    const key = routeKey(layer.method, layer.path);
    if (routes.has(key)) {
      throw new Error(`Route ${key} is registered more than once`);
    }

    // Copy `middlewares`, so middleware registered later doesn't end up here.
    routes.set(key, [...middlewares, layer.handler]);
  }

  return { routes, unmatched: middlewares };
}
