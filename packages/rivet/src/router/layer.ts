import type { Router } from './router.ts';
import type { Handler, HttpMethod } from '../types.ts';

export type MiddlewareLayer = {
  kind: 'middleware';
  path: string;
  handler: Handler;
};

export type RouteLayer = {
  kind: 'route';
  method: HttpMethod;
  path: string;
  handlers: Array<Handler>;
};

export type RouterLayer = {
  kind: 'router';
  path: string;
  router: Router;
};

export type Layer = MiddlewareLayer | RouteLayer | RouterLayer;
