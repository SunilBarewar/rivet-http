import type { Handler, Response } from 'rivet';

type StaticOrigin = boolean | string | RegExp | Array<string | RegExp>;

export type CorsOptions = {
  /*
    '*'                          any origin (default)
    true                         reflect the request's origin
    false                        no CORS headers at all
    'https://a.com'              only that origin
    ['https://a.com', /\.b\.com$/]  any listed origin
    (origin) => boolean          decide per request
  */
  origin?: StaticOrigin | ((origin: string) => boolean);
  methods?: Array<string>;
  // Defaults to whatever the preflight asks for in access-control-request-headers.
  allowedHeaders?: Array<string>;
  exposedHeaders?: Array<string>;
  credentials?: boolean;
  // Seconds the browser may cache a preflight response.
  maxAge?: number;
};

const defaultMethods = ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE'];

function isAllowed(origin: string, allowed: StaticOrigin | ((origin: string) => boolean)): boolean {
  if (typeof allowed === 'function') return allowed(origin);
  if (typeof allowed === 'boolean') return allowed;
  if (typeof allowed === 'string') return allowed === origin;
  if (allowed instanceof RegExp) return allowed.test(origin);
  return allowed.some((entry) => isAllowed(origin, entry));
}

function vary(res: Response, field: string) {
  const current = String(res.getHeader('vary') ?? '');
  const fields = current.split(',').map((f) => f.trim().toLowerCase());
  if (fields.includes('*') || fields.includes(field.toLowerCase())) return;
  res.setHeader('vary', current ? `${current}, ${field}` : field);
}

export const cors = (options: CorsOptions = {}): Handler => {
  const {
    origin: allowedOrigin = '*',
    methods = defaultMethods,
    allowedHeaders,
    exposedHeaders = [],
    credentials = false,
    maxAge,
  } = options;

  return (req, res, next) => {
    const origin = req.headers.origin;

    if (allowedOrigin === '*') {
      res.setHeader('access-control-allow-origin', '*');
    } else {
      vary(res, 'Origin');
      if (origin === undefined || !isAllowed(origin, allowedOrigin)) return next();
      res.setHeader('access-control-allow-origin', origin);
    }

    if (credentials) res.setHeader('access-control-allow-credentials', 'true');

    const isPreflight =
      req.method === 'OPTIONS' && req.headers['access-control-request-method'] !== undefined;

    if (!isPreflight) {
      if (exposedHeaders.length > 0) {
        res.setHeader('access-control-expose-headers', exposedHeaders.join(', '));
      }
      return next();
    }

    res.setHeader('access-control-allow-methods', methods.join(', '));

    if (allowedHeaders) {
      res.setHeader('access-control-allow-headers', allowedHeaders.join(', '));
    } else {
      vary(res, 'Access-Control-Request-Headers');
      const requested = req.headers['access-control-request-headers'];
      if (requested) res.setHeader('access-control-allow-headers', requested);
    }

    if (maxAge !== undefined) res.setHeader('access-control-max-age', String(maxAge));

    res.setHeader('content-length', '0');
    res.status(204).end();
  };
};
