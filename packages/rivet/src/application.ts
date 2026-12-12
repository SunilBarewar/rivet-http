import { createServer, Server } from 'node:http';
import { runChain } from './router/chain.ts';
import { compileRoutes, type CompiledRoutes } from './router/compile.ts';
import { findChain } from './router/match.ts';
import { Request } from './http/request.ts';
import { Response } from './http/response.ts';
import { Router } from './router/router.ts';
import type { ErrorHandler, Handler, NotFoundHandler } from './types.ts';

const defaultErrorHandler: ErrorHandler = (error, req, res) => {
  res.status(500).json({
    message: 'Error occurred.Please try again',
  });
};

const defaultNotFoundHandler: NotFoundHandler = (req, res) => {
  res.status(404).json({
    message: `Path ${req.url} not found`,
  });
};

// Throws a URIError on a malformed escape like '%E0'.
function decodeParams(params: Record<string, string>): Record<string, string> {
  const decoded: Record<string, string> = {};
  for (const [name, raw] of Object.entries(params)) {
    decoded[name] = decodeURIComponent(raw);
  }
  return decoded;
}

export class Application {
  private server: Server<typeof Request, typeof Response>;
  private router: Router = new Router();
  private errorHandler: ErrorHandler = defaultErrorHandler;
  private notFoundHandler: NotFoundHandler = defaultNotFoundHandler;
  private compiled: CompiledRoutes | undefined;

  constructor() {
    this.server = createServer(
      { IncomingMessage: Request, ServerResponse: Response },
      this.handleRequest.bind(this),
    );
  }

  private handleRequest(req: Request, res: Response) {
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);

    req.path = url.pathname;
    req.query = Object.fromEntries(url.searchParams);

    const { value: chain, params } = findChain(this.compile(), req.method ?? '', req.path);

    try {
      req.params = decodeParams(params);
    } catch (error) {
      this.errorHandler(error, req, res);
      return;
    }

    // If the chain runs out, nobody handled the request (404). If a handler
    // passed an error, use the error handler.
    runChain(chain, req, res, (error) => {
      if (error !== undefined) {
        this.errorHandler(error, req, res);
        return;
      }

      this.notFoundHandler(req, res);
    });
  }

  // Compiles the routes before starting server
  private compile(): CompiledRoutes {
    if (!this.compiled) {
      this.compiled = compileRoutes(this.router);
    }
    return this.compiled;
  }

  public addErrorHandler(handler: ErrorHandler) {
    this.errorHandler = handler;
  }

  public addMiddleware(handler: Handler): void;
  public addMiddleware(path: string, handler: Handler): void;
  public addMiddleware(pathOrHandler: string | Handler, handler?: Handler) {
    if (typeof pathOrHandler === 'function') {
      this.router.addMiddleware(pathOrHandler);
      return;
    }
    this.router.addMiddleware(pathOrHandler, handler as Handler);
  }

  public addRouter(path: string, router: Router) {
    this.router.addRouter(path, router);
  }

  public addNotFoundHandler(handler: NotFoundHandler) {
    this.notFoundHandler = handler;
  }

  public get(path: string, ...handlers: Array<Handler>) {
    this.router.get(path, ...handlers);
  }

  public post(path: string, ...handlers: Array<Handler>) {
    this.router.post(path, ...handlers);
  }

  public put(path: string, ...handlers: Array<Handler>) {
    this.router.put(path, ...handlers);
  }

  public patch(path: string, ...handlers: Array<Handler>) {
    this.router.patch(path, ...handlers);
  }

  public delete(path: string, ...handlers: Array<Handler>) {
    this.router.delete(path, ...handlers);
  }

  public listen(port: number, cb: () => void) {
    // Compiling rotues before calling listen
    this.compile();
    this.server.listen(port, cb);
  }

  public close() {
    this.server.close();
  }
}
