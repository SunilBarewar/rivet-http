import { Application } from './application.ts';

function createApp() {
  return new Application();
}

export default createApp;

export { Router } from './router/router.ts';
export type { Application } from './application.ts';
export type { Request } from './http/request.ts';
export type { Response } from './http/response.ts';
export type { ErrorHandler, Handler, NextFunction, NotFoundHandler } from './types.ts';
