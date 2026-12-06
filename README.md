# Rivet

A lightweight Node.js HTTP framework for building APIs, with routing, middleware and custom error handling, built from scratch on `node:http`.

Rivet has no runtime dependencies. It is written in TypeScript and runs directly on Node.js using native type stripping, so there is no build step during development.

## Features

- Routing for `GET`, `POST`, `PUT`, `PATCH` and `DELETE`
- Middleware chain with `next()`
- Query string parsing into `req.query`
- Response helpers: `res.json()`, `res.send()` and chainable `res.status()`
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
import rivet from 'rivet';

const app = rivet();

// Middleware runs before every matched route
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

### Application

| Method                                         | Description                                                                                                                 |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `app.get(path, handler)`                       | Register a `GET` route                                                                                                      |
| `app.post(path, handler)`                      | Register a `POST` route                                                                                                     |
| `app.put(path, handler)`                       | Register a `PUT` route                                                                                                      |
| `app.patch(path, handler)`                     | Register a `PATCH` route                                                                                                    |
| `app.delete(path, handler)`                    | Register a `DELETE` route                                                                                                   |
| `app.addMiddleware((req, res, next) => {})`    | Add a middleware. Middleware runs in the order it was added. Call `next()` to continue to the next middleware or the route. |
| `app.addErrorHandler((error, req, res) => {})` | Replace the default error handler, which responds with `500`                                                                |
| `app.addNotFoundHandler((req, res) => {})`     | Replace the default 404 handler                                                                                             |
| `app.listen(port, callback)`                   | Start the server                                                                                                            |
| `app.close()`                                  | Stop the server                                                                                                             |

### Request

`req` is an instance of Rivet's `Request` class, which extends Node's [`IncomingMessage`](https://nodejs.org/api/http.html#class-httpincomingmessage). Everything on `IncomingMessage` is available, such as `req.method`, `req.url` and `req.headers`, plus these fields:

| Property    | Type                      | Description                                                                                                                  |
| ----------- | ------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `req.query` | `Record<string, unknown>` | Query string parameters. For `/users?page=2` it is `{ page: '2' }`. Values are strings; a repeated key keeps the last value. |
| `req.body`  | `unknown`                 | Reserved for the request body. Not filled in yet (see [Current limitations](#current-limitations)).                          |

```ts
// GET /users?page=2&sort=name
app.get('/users', (req, res) => {
  req.query; // { page: '2', sort: 'name' }
  req.method; // 'GET'
  req.headers['user-agent'];
});
```

### Response

`res` is an instance of Rivet's `Response` class, which extends Node's [`ServerResponse`](https://nodejs.org/api/http.html#class-httpserverresponse). Everything on `ServerResponse` is available, such as `res.statusCode`, `res.setHeader()` and `res.write()`, plus these helpers:

| Method             | Description                                               |
| ------------------ | --------------------------------------------------------- |
| `res.status(code)` | Set the status code. Returns `res`, so it can be chained. |
| `res.json(data)`   | Send `data` as JSON and end the response                  |
| `res.send(text)`   | Send `text` as plain text and end the response            |

`res.json()` and `res.send()` end the response, so call only one of them per request. Calling either after the response has been sent throws `ERR_HTTP_HEADERS_SENT`.

## Current limitations

Rivet is a work in progress. It does not yet support:

- Route parameters (`/users/:id`); paths must match exactly (the query string is ignored when matching)
- Request body parsing (`req.body` is always `undefined`)
- Errors from `async` handlers (only errors thrown synchronously reach the error handler)
- Middleware for unmatched routes (middleware runs only when a route matches)

## Project structure

```
packages/rivet/    The framework
examples/basic/    Example app using Rivet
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
