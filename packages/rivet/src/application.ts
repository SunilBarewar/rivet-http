import { createServer, IncomingMessage, Server, ServerResponse } from 'node:http';
import { Response } from './response.ts';
import type { HttpMethod } from './types.ts';

type RouteHander = (req: IncomingMessage, res: Response) => void;

type Route = {
  method: HttpMethod;
  path: string;
  handler: RouteHander;
};

type NextFunction = () => void;

type MiddlewareHandler = (req: IncomingMessage, res: Response, next: NextFunction) => void;

export class Application {
  private server: Server;
  private routes: Array<Route> = [];
  private middlewares: Array<MiddlewareHandler> = [];

  constructor() {
    this.server = createServer(this.handleRequest.bind(this));
    this.routes = [];
  }

  private handleRequest(req: IncomingMessage, res: ServerResponse) {
    const method = req.method;
    const path = req.url;

    const route = this.routes.find((r) => r.path === path && r.method === method);

    const middlewares = this.middlewares;
    const response = new Response(res);

    /** TO-DO: Need to refactor this, using loop is not right approach. if we forget to call the next function the loop will run infinitely */
    for (let i = 0; i < middlewares.length;) {
      const fn = middlewares[i];

      if (!fn) continue;

      fn(req, response, () => (i += 1));
    }

    if (route) {
      return route.handler(req, response);
    }

    res.write('Route Not Found');

    return res.end();
  }

  private registerRoute(route: Route) {
    this.routes.push(route);
  }

  public addMiddleware(handler: MiddlewareHandler) {
    this.middlewares.push(handler);
  }

  public get(path: string, handler: RouteHander) {
    this.registerRoute({
      path,
      handler,
      method: 'GET',
    });
  }

  public post(path: string, handler: RouteHander) {
    this.registerRoute({
      path,
      handler,
      method: 'POST',
    });
  }

  public put(path: string, handler: RouteHander) {
    this.registerRoute({
      path,
      handler,
      method: 'PUT',
    });
  }

  public patch(path: string, handler: RouteHander) {
    this.registerRoute({
      path,
      handler,
      method: 'PATCH',
    });
  }

  public delete(path: string, handler: RouteHander) {
    this.registerRoute({
      path,
      handler,
      method: 'DELETE',
    });
  }

  public listen(port: number, cb: () => void) {
    this.server.listen(port, cb);
  }

  public close() {
    this.server.close();
  }
}
