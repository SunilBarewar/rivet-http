import type { Layer } from './layer.ts';
import { assertValidPath } from './match.ts';
import type { Handler, HttpMethod } from '../types.ts';

export class Router {
  private stack: Array<Layer> = [];
  private frozen = false;

  public get layers(): ReadonlyArray<Layer> {
    return this.stack;
  }

  // Called once the router has been compiled. Later registrations would never
  // reach the lookup table, so they throw instead of being silently ignored.
  public freeze() {
    this.frozen = true;
  }

  private addLayer(layer: Layer) {
    if (this.frozen) {
      throw new Error('Cannot register routes or middleware after the app has started');
    }
    this.stack.push(layer);
  }

  /*
    addMiddleware(handler)          runs for every path
    addMiddleware('/admin', handler) runs for '/admin' and below
  */
  public addMiddleware(handler: Handler): void;
  public addMiddleware(path: string, handler: Handler): void;
  public addMiddleware(pathOrHandler: string | Handler, handler?: Handler) {
    if (typeof pathOrHandler === 'function') {
      this.addLayer({ kind: 'middleware', path: '/', handler: pathOrHandler });
      return;
    }

    assertValidPath(pathOrHandler);
    if (typeof handler !== 'function') {
      throw new TypeError(`addMiddleware('${pathOrHandler}') needs a handler`);
    }
    this.addLayer({ kind: 'middleware', path: pathOrHandler, handler });
  }

  public addRouter(path: string, router: Router) {
    assertValidPath(path);
    if (!(router instanceof Router)) {
      throw new TypeError(`addRouter('${path}') needs a Router`);
    }
    this.addLayer({ kind: 'router', path, router });
  }

  /*
    get('/users', listUsers)
    get('/users', authenticate, validate, listUsers)   run in order, each calls next()
  */
  private addRoute(method: HttpMethod, path: string, handlers: Array<Handler>) {
    assertValidPath(path);
    if (handlers.length === 0) {
      throw new TypeError(`${method} ${path} needs at least one handler`);
    }
    if (handlers.some((handler) => typeof handler !== 'function')) {
      throw new TypeError(`${method} ${path}: every handler must be a function`);
    }
    this.addLayer({ kind: 'route', method, path, handlers });
  }

  public get(path: string, ...handlers: Array<Handler>) {
    this.addRoute('GET', path, handlers);
  }

  public post(path: string, ...handlers: Array<Handler>) {
    this.addRoute('POST', path, handlers);
  }

  public put(path: string, ...handlers: Array<Handler>) {
    this.addRoute('PUT', path, handlers);
  }

  public patch(path: string, ...handlers: Array<Handler>) {
    this.addRoute('PATCH', path, handlers);
  }

  public delete(path: string, ...handlers: Array<Handler>) {
    this.addRoute('DELETE', path, handlers);
  }
}
