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

  private addRoute(method: HttpMethod, path: string, handler: Handler) {
    assertValidPath(path);
    this.addLayer({ kind: 'route', method, path, handler });
  }

  public get(path: string, handler: Handler) {
    this.addRoute('GET', path, handler);
  }

  public post(path: string, handler: Handler) {
    this.addRoute('POST', path, handler);
  }

  public put(path: string, handler: Handler) {
    this.addRoute('PUT', path, handler);
  }

  public patch(path: string, handler: Handler) {
    this.addRoute('PATCH', path, handler);
  }

  public delete(path: string, handler: Handler) {
    this.addRoute('DELETE', path, handler);
  }
}
