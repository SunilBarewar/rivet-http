# Rivet

A lightweight Node.js HTTP framework for building APIs, with routing, middleware and custom error handling, built from scratch on `node:http`.

Rivet has no runtime dependencies. It is written in TypeScript and runs directly on Node.js using native type stripping, so there is no build step during development.

## Features

- Routing for `GET`, `POST`, `PUT`, `PATCH` and `DELETE`
- Route params (`/users/:id`) and wildcards (`/files/*path`) in `req.params`
- Middleware chain with `next()`, global or scoped to a path
- Nested routers mounted at a path
- Query string parsing into `req.query`
- Request body parsing into `req.body` with the `@rivet/body-parser` middleware
- CORS headers and preflight handling with the `@rivet/cors` middleware
- Response helpers: `res.json()`, `res.send()`, `res.sendFile()` and chainable `res.status()`
- Custom error handler for errors thrown in routes or middleware
- Custom 404 handler

## Requirements

- Node.js 24 or later
- pnpm

## Getting started

Rivet is not published to npm yet. Clone the repo and run the example app:

```bash
git clone https://github.com/SunilBarewar/rivet-http.git
cd rivet-http
pnpm install
pnpm dev
```

The example server starts on `http://localhost:8001`. Try it:

```bash
curl http://localhost:8001/users
```

## Usage

```ts
import rivet, { Router } from 'rivet';

const app = rivet();

// Middleware runs for routes registered after it
app.addMiddleware((req, res, next) => {
  console.log(`${req.method} ${req.url}`);
  next();
});

// Routes
app.get('/users', (req, res) => {
  res.json({ users: [] });
});

app.post('/users', (req, res) => {
  res.status(201).json({ message: 'User created' });
});

app.delete('/users', (req, res) => {
  res.send('Deleted');
});

// Route params
app.get('/users/:id', (req, res) => {
  res.json({ id: req.params.id }); // GET /users/42 -> { id: '42' }
});

// Nested router, mounted at /admin
const admin = new Router();

admin.addMiddleware((req, res, next) => {
  // runs only for /admin routes
  next();
});

admin.get('/dashboard', (req, res) => {
  res.json({ page: 'dashboard' }); // GET /admin/dashboard
});

app.addRouter('/admin', admin);

// Called when a route or middleware throws
app.addErrorHandler((error, req, res) => {
  console.error(error);
  res.status(500).json({ message: 'Something went wrong' });
});

// Called when no route matches
app.addNotFoundHandler((req, res) => {
  res.status(404).json({ message: `Cannot ${req.method} ${req.url}` });
});

app.listen(8001, () => {
  console.log('Listening on port 8001');
});
```

## API

### `rivet()`

Creates and returns a new application.

The package also exports the `Router` class and these types for writing handlers in other files: `Handler`, `NextFunction`, `ErrorHandler`, `NotFoundHandler`, `Request`, `Response` and `Application`.

### Application

| Method                                         | Description                                                                                              |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `app.get(path, ...handlers)`                   | Register a `GET` route                                                                                   |
| `app.post(path, ...handlers)`                  | Register a `POST` route                                                                                  |
| `app.put(path, ...handlers)`                   | Register a `PUT` route                                                                                   |
| `app.patch(path, ...handlers)`                 | Register a `PATCH` route                                                                                 |
| `app.delete(path, ...handlers)`                | Register a `DELETE` route                                                                                |
| `app.addMiddleware(handler)`                   | Add middleware for every path                                                                            |
| `app.addMiddleware(path, handler)`             | Add middleware for `path` and everything below it (`/admin` covers `/admin/users`, not `/administrator`) |
| `app.addRouter(path, router)`                  | Mount a router at `path`                                                                                 |
| `app.addErrorHandler((error, req, res) => {})` | Replace the default error handler, which responds with `500`                                             |
| `app.addNotFoundHandler((req, res) => {})`     | Replace the default 404 handler                                                                          |
| `app.listen(port, callback)`                   | Start the server                                                                                         |
| `app.close()`                                  | Stop the server                                                                                          |

Handlers can be `async`: an error thrown after an `await` (a rejected promise) reaches the error handler just like a synchronous throw.

A route takes one or more handlers. They run in order after any middleware, and each one calls `next()` to pass to the next, so `app.post('/users', authenticate, validate, createUser)` works like route-specific middleware.

Paths must start with `/`. Middleware and routes run in the order they were registered: a middleware applies only to routes registered after it. When no route matches, only middleware for every path runs (so loggers see 404s), then the 404 handler; scoped middleware does not run.

Routes are built once when `listen()` is called. Registering a route, middleware or router after that throws, and so does registering the same method and path twice.

### Route paths

| Syntax  | Example        | Matches                                     | `req.params`               |
| ------- | -------------- | ------------------------------------------- | -------------------------- |
| Static  | `/users/new`   | Exactly that path                           | `{}`                       |
| `:name` | `/users/:id`   | One non-empty segment: `/users/42`          | `{ id: '42' }`             |
| `*name` | `/files/*path` | The rest of the path: `/files/css/site.css` | `{ path: 'css/site.css' }` |

- A `:` or `*` must start a segment, and a wildcard must be the last segment. Names use letters, digits and `_`, and can't be used twice in one path.
- When more than one route could match, a static segment wins over a param, and a param wins over a wildcard, whatever the registration order. `/users/new` and `/users/:id` can both be registered, and `GET /users/new` runs the first.
- Two params at the same position must have the same name: `/users/:id` together with `/users/:userId/posts` throws at startup.
- Matching is strict about slashes: `/users/` doesn't match `/users`, and `/files/` doesn't match `/files/*path`.

### Router

`new Router()` creates a router with the same methods as the app for routes and middleware: `get`, `post`, `put`, `patch`, `delete` (each taking one or more handlers), `addMiddleware` and `addRouter`. Paths inside a router are relative to where it is mounted, so a router can be mounted inside another router, or at more than one path.

### Request

`req` is an instance of Rivet's `Request` class, which extends Node's [`IncomingMessage`](https://nodejs.org/api/http.html#class-httpincomingmessage). Everything on `IncomingMessage` is available, such as `req.method`, `req.url` and `req.headers`, plus these fields:

| Property     | Type                      | Description                                                                                                                                                |
| ------------ | ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `req.params` | `Record<string, string>`  | Route params, decoded. For `/users/:id` and `/users/hello%20world` it is `{ id: 'hello world' }`. A malformed escape like `%E0` goes to the error handler. |
| `req.query`  | `Record<string, unknown>` | Query string parameters. For `/users?page=2` it is `{ page: '2' }`. Values are strings; a repeated key keeps the last value.                               |
| `req.body`   | `unknown`                 | The request body, filled in by the [body parser](#body-parser) middleware. `undefined` without it.                                                         |

```ts
// GET /users/42?page=2&sort=name
app.get('/users/:id', (req, res) => {
  req.params; // { id: '42' }
  req.query; // { page: '2', sort: 'name' }
  req.method; // 'GET'
  req.headers['user-agent'];
});
```

### Response

`res` is an instance of Rivet's `Response` class, which extends Node's [`ServerResponse`](https://nodejs.org/api/http.html#class-httpserverresponse). Everything on `ServerResponse` is available, such as `res.statusCode`, `res.setHeader()` and `res.write()`, plus these helpers:

| Method                         | Description                                               |
| ------------------------------ | --------------------------------------------------------- |
| `res.status(code)`             | Set the status code. Returns `res`, so it can be chained. |
| `res.json(data)`               | Send `data` as JSON and end the response                  |
| `res.send(text)`               | Send `text` as plain text and end the response            |
| `res.sendFile(path, onError?)` | Send a file, such as an HTML page, and end the response   |

`res.sendFile()` sets `content-type` from the file extension (`.html` is sent as `text/html`) and keeps any status set with `res.status()`. If the file can't be read, it calls `onError` with the error. Pass `next` as `onError` to send the error to the error handler. Without `onError`, a missing file gets a `404` and any other read error gets a `500`. Use a fixed path: passing a path built from request input could let a client read any file on the server.

```ts
import { join } from 'node:path';

app.get('/', (req, res, next) => {
  res.sendFile(join(import.meta.dirname, 'views', 'index.html'), next);
});
```

`res.json()`, `res.send()` and `res.sendFile()` end the response, so call only one of them per request. Calling either after the response has been sent throws `ERR_HTTP_HEADERS_SENT`.

## Body parser

`@rivet/body-parser` is a separate package in this repo. Add it as middleware for every path so `req.body` is filled in before your routes run:

```ts
import rivet from 'rivet';
import { bodyParser } from '@rivet/body-parser';

const app = rivet();

app.addMiddleware(bodyParser());

app.post('/users', (req, res) => {
  res.status(201).json({ created: req.body });
});
```

| `content-type`                                                 | `req.body`                                                 |
| -------------------------------------------------------------- | ---------------------------------------------------------- |
| `application/json` (any case, with or without `; charset=...`) | The parsed JSON. Invalid JSON goes to the error handler.   |
| Anything else                                                  | The raw body as a string (`''` for a request with no body) |

The whole body is read into memory before the next handler runs, and there is no size limit yet.

## CORS

`@rivet/cors` is a separate package in this repo. Add it as middleware for every path, before your routes:

```ts
import rivet from 'rivet';
import { cors } from '@rivet/cors';

const app = rivet();

app.addMiddleware(
  cors({ origin: ['https://app.example.com', /\.example\.com$/], credentials: true }),
);
```

| Option           | Default                                             | Meaning                                                                                                                                      |
| ---------------- | --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `origin`         | `'*'`                                               | `'*'` for any origin, `true` to echo the request's origin, `false` for none, a string, a RegExp, an array of those, or `(origin) => boolean` |
| `methods`        | `['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE']` | Sent in `access-control-allow-methods` on preflights                                                                                         |
| `allowedHeaders` | The preflight's `access-control-request-headers`    | Sent in `access-control-allow-headers` on preflights                                                                                         |
| `exposedHeaders` | `[]`                                                | Response headers the browser may read, sent in `access-control-expose-headers`                                                               |
| `credentials`    | `false`                                             | Sends `access-control-allow-credentials: true`. Browsers reject credentials with `origin: '*'`, so pair it with a specific origin.           |
| `maxAge`         | not sent                                            | Seconds the browser may cache a preflight, sent in `access-control-max-age`                                                                  |

A preflight (an `OPTIONS` request with `access-control-request-method`) is answered with `204` and does not reach your routes. When the origin is not allowed, no CORS headers are set and the request carries on as usual, so the browser blocks the response.

Rivet has no `OPTIONS` routes, so preflights only reach middleware added for every path. `addMiddleware('/api', cors())` adds the headers to `/api` responses but won't answer their preflights.

## Project structure

```
packages/rivet/        The framework
packages/body-parser/  Body parser middleware
packages/cors/         CORS middleware
examples/basic/        Example app using Rivet
```

## Scripts

| Command          | Description                       |
| ---------------- | --------------------------------- |
| `pnpm dev`       | Run the example app in watch mode |
| `pnpm start`     | Run the example app               |
| `pnpm typecheck` | Type-check all packages           |
| `pnpm lint`      | Lint with oxlint                  |
| `pnpm fmt`       | Format with oxfmt                 |
| `pnpm test`      | Run tests with Vitest             |
