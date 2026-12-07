import type { Request } from './http/request.ts';
import type { Response } from './http/response.ts';

export type HttpMethod = 'GET' | 'POST' | 'DELETE' | 'PUT' | 'PATCH';

// Call with no argument to continue to the next matching layer.
// Call with an error to stop the walk and hand the error to the error handler.
export type NextFunction = (error?: unknown) => void;

/*
  One shape for both routes and middleware, sync or async. Route handlers can ignore `next`.
  Returns unknown, not void | Promise<void>: the union would reject handlers
  that return a value, like (req, res) => res.end().
*/
export type Handler = (req: Request, res: Response, next: NextFunction) => unknown;

export type ErrorHandler = (error: unknown, req: Request, res: Response) => void;

export type NotFoundHandler = (req: Request, res: Response) => void;
