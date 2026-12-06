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
  handler: Handler;
};

export type Layer = MiddlewareLayer | RouteLayer;
