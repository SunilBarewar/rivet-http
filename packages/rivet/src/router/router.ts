import type { Layer } from './layer.ts';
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

  public register(handler: Handler) {
    this.addLayer({ kind: 'middleware', path: '/', handler });
  }

  private addRoute(method: HttpMethod, path: string, handler: Handler) {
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
