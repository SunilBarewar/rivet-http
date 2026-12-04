import { createServer, IncomingMessage, Server, ServerResponse } from 'node:http';

type RouteHander = (req: IncomingMessage, res: ServerResponse) => void;

type HttpMethod = 'GET' | 'POST' | 'DELETE' | 'PUT' | 'PATCH';

type Route = {
  method: HttpMethod;
  path: string;
  handler: RouteHander;
};

export class Application {
  private server: Server;
  private routes: Array<Route> = [];

  constructor() {
    this.server = createServer(this.handleRequest.bind(this));
    this.routes = [];
  }

  private handleRequest(req: IncomingMessage, res: ServerResponse) {
    const method = req.method;
    const path = req.url;

    const route = this.routes.find((r) => r.path === path && r.method === method);

    res.writeHead(200, {
      'content-type': 'application/json',
    });

    if (route) {
      return route.handler(req, res);
    }

    res.write('Route Not Found');

    return res.end();
  }

  private registerRoute(route: Route) {
    this.routes.push(route);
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
