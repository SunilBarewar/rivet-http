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

type ErrorHandler = (error: unknown, req: IncomingMessage, res: Response) => void;

const defaultErrorHandler: ErrorHandler = (error, req, res) => {
  res.status(500).json({
    message: 'Error occurred.Please try again',
  });
};

export class Application {
  private server: Server;
  private routes: Array<Route> = [];
  private middlewares: Array<MiddlewareHandler> = [];
  private errorHandler: ErrorHandler = defaultErrorHandler;

  constructor() {
    this.server = createServer(this.handleRequest.bind(this));
    this.routes = [];
  }

  private handleRequest(req: IncomingMessage, res: ServerResponse) {
    const method = req.method;
    const path = req.url;

    const route = this.routes.find((r) => r.path === path && r.method === method);

    if (!route) {
      res.writeHead(404, 'Route not found');
      res.end();
      return;
    }

    const middlewares = this.middlewares;
    const response = new Response(res);
    let index = 0;

    const handleError = (error: unknown) => {
      this.errorHandler(error, req, response);
    };

    const handleRoute = () => {
      try {
        route.handler(req, response);
      } catch (error) {
        handleError(error);
      }
    };

    const next = () => {
      if (index >= middlewares.length) {
        handleRoute();
        return;
      }

      try {
        const middleware = middlewares[index];
        if (!middleware) throw new Error('Middleware handler is undefined');
        index += 1;
        middleware(req, response, next);
      } catch (error) {
        handleError(error);
      }
    };

    next();
  }

  private registerRoute(route: Route) {
    this.routes.push(route);
  }

  public addErrorHandler(handler: ErrorHandler) {
    this.errorHandler = handler;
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
