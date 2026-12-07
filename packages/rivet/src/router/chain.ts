import type { Request } from '../http/request.ts';
import type { Response } from '../http/response.ts';
import type { Handler, NextFunction } from '../types.ts';

/*
  Runs a list of handlers in order. 
  Each handler continues the chain by calling next(). 
  No matching happens here: the compiler already decided 
  which handlers belong in the chain. 
*/
export function runChain(
  chain: ReadonlyArray<Handler>,
  req: Request,
  res: Response,
  done: NextFunction,
) {
  let index = 0;

  const fail = (error: unknown) => done(error ?? new Error('Handler failed without an error'));

  const next = (error?: unknown) => {
    if (error !== undefined) {
      done(error);
      return;
    }

    const handler = chain[index];
    index += 1;

    if (!handler) {
      done();
      return;
    }

    try {
      const result = handler(req, res, next);
      if (result instanceof Promise) {
        result.catch(fail);
      }
    } catch (thrown) {
      fail(thrown);
    }
  };

  next();
}
