# Router internals

How Rivet turns registered routes and middleware into a lookup table, and how a request runs through it. This document describes the algorithms; the code is in `packages/rivet/src/`, mostly under `router/`. File paths below are relative to `src/`.

| Section                                                | Covers                                    |
| ------------------------------------------------------ | ----------------------------------------- |
| [1. Overview](#1-overview)                             | The two phases and the files involved     |
| [2. Data structures](#2-data-structures)               | `Layer`, `Router`, `CompiledRoutes`       |
| [3. Registration](#3-registration)                     | Recording layers and freezing             |
| [4. Compile](#4-compile)                               | Building the lookup table                 |
| [5. Lookup](#5-lookup)                                 | Finding the chain for a request           |
| [6. Chain runner and `next`](#6-chain-runner-and-next) | Running handlers in order                 |
| [7. Request lifecycle](#7-request-lifecycle)           | One request, end to end                   |
| [8. Design decisions](#8-design-decisions)             | Trade-offs and why                        |
| [9. Planned](#9-planned)                               | Nested routers, scoped middleware, params |

## 1. Overview

Rivet splits routing into two phases that never overlap:

| Phase       | When                                | What happens                                                                                      |
| ----------- | ----------------------------------- | ------------------------------------------------------------------------------------------------- |
| **Build**   | Once, when `app.listen()` is called | Registrations are compiled into a table that maps each route to the full list of handlers it runs |
| **Request** | Every request                       | One table lookup, then the handlers in that list run in order                                     |

Routers only record registrations. They never see a request. All the work of deciding which handlers apply to which route happens once, in the build phase.

| File                | Role                                                                       |
| ------------------- | -------------------------------------------------------------------------- |
| `router/layer.ts`   | Shape of one registration                                                  |
| `router/router.ts`  | Records registrations in order; can be frozen                              |
| `router/compile.ts` | `compileRoutes` turns a router's registrations into `CompiledRoutes`       |
| `router/match.ts`   | The only place that defines what a match is (`routeKey`)                   |
| `router/chain.ts`   | `runChain` runs a list of handlers with `next`                             |
| `application.ts`    | Compiles on startup, looks up and runs a chain per request                 |
| `http/request.ts`   | `Request` class: adds `path`, `query`, `body` to Node's `IncomingMessage`  |
| `http/response.ts`  | `Response` class: adds `status`, `json`, `send` to Node's `ServerResponse` |

## 2. Data structures

### Layer

A layer is a plain record of one registration. It has no behavior.

| Kind         | Fields                      | Created by                                                                   |
| ------------ | --------------------------- | ---------------------------------------------------------------------------- |
| `middleware` | `path`, `handler`           | `router.addMiddleware(handler)` or `router.addMiddleware(path, handler)`     |
| `route`      | `method`, `path`, `handler` | `router.get/post/put/patch/delete(path, handler)`                            |
| `router`     | `path`, `router`            | `router.addRouter(path, router)` (not compiled until nested routing is done) |

### Router

- `stack`: the layers, in registration order. Exposed read-only as `layers`.
- `frozen`: set once the router has been compiled.

### Handler

Routes and middleware share one signature: `(req, res, next)`. A route handler usually responds and ignores `next`; a middleware usually does its work and calls `next()`.

### CompiledRoutes

The output of the build phase.

| Field       | Type                       | Meaning                                                                                         |
| ----------- | -------------------------- | ----------------------------------------------------------------------------------------------- |
| `routes`    | `Map<routeKey, Handler[]>` | For each route, every handler to run: the middleware that applies to it, then the route handler |
| `unmatched` | `Handler[]`                | The handlers to run when no route matches: all middleware, in order                             |

## 3. Registration

1. Each call to `addMiddleware`, `addRouter`, `get`, `post`, etc. builds a layer and appends it to the router's stack.
2. If the router is frozen, the call throws `Cannot register routes or middleware after the app has started`.

**Why freeze:** the table is built once. A route registered after that would never be in the table and would silently return 404. Throwing makes the mistake visible.

## 4. Compile

**Function:** `compileRoutes(router)`. **Input:** a router. **Output:** `CompiledRoutes`.

### Algorithm

```
routes = empty map
middlewares = empty list       // middleware registered so far

for each layer in router.layers, in order:
    if layer is middleware:
        append layer.handler to middlewares

    if layer is route:
        key = routeKey(layer.method, layer.path)
        if key is already in routes:
            throw "Route <key> is registered more than once"
        routes[key] = copy of middlewares, followed by layer.handler

return { routes, unmatched: middlewares }
```

### Invariants

- **A route gets only the middleware registered before it.** `middlewares` only grows as the walk moves forward, and each route takes a snapshot of it at its own position.
- **The snapshot is a copy.** Middleware appended to `middlewares` later must not appear in an earlier route's list.
- **Order is preserved.** Middleware appears in each list in registration order, and the route handler is always last.
- **Keys are unique.** A duplicate route fails the build instead of being shadowed.

### Example

Registrations, in order:

```
get('/a', a)
get('/b', b)
addMiddleware(logger)
get('/c', c)
addMiddleware(timer)
```

Walk:

| Step | Layer               | `middlewares` after | Table entry added        |
| ---- | ------------------- | ------------------- | ------------------------ |
| 1    | route `GET /a`      | `[]`                | `GET /a` → `[a]`         |
| 2    | route `GET /b`      | `[]`                | `GET /b` → `[b]`         |
| 3    | middleware `logger` | `[logger]`          |                          |
| 4    | route `GET /c`      | `[logger]`          | `GET /c` → `[logger, c]` |
| 5    | middleware `timer`  | `[logger, timer]`   |                          |

Result:

- `routes`: `GET /a` → `[a]`, `GET /b` → `[b]`, `GET /c` → `[logger, c]`
- `unmatched`: `[logger, timer]`

`timer` is in no route's list, because no route was registered after it. It still runs for unmatched requests.

### When it runs

`Application.compile()` builds the table the first time it is needed and freezes the router. `listen()` calls it before the server starts, so build errors (such as a duplicate route) happen at startup, not on the first request.

## 5. Lookup

Matching is strict: a route matches only when the method and the path are exactly equal.

1. `routeKey(method, path)` builds the key, currently `"<METHOD> <path>"`, for example `GET /users`.
2. The compile step uses `routeKey` to store routes, and the application uses it to look them up, so both sides always agree on what a match is.
3. The application looks up `routeKey(req.method, req.path)`. If there is no entry, it uses `unmatched`.

`req.path` is the URL path without the query string. `/users?page=2` looks up `GET /users`. A trailing slash is significant: `/users/` does not match `/users`.

## 6. Chain runner and `next`

`runChain(chain, req, res, done)` runs a list of handlers in order. It does no matching; the list was prepared by the compile step.

### Algorithm

```
index = 0

next(error?):
    if error is given:
        done(error)
        return
    handler = chain[index]
    index = index + 1
    if there is no handler:
        done()                     // chain ran out
        return
    try:
        handler(req, res, next)
    catch thrown:
        next(thrown)

next()                             // start the chain
```

### How `next` behaves

| What a handler does                       | Result                                                   |
| ----------------------------------------- | -------------------------------------------------------- |
| Calls `next()`                            | The next handler in the list runs                        |
| Responds and does not call `next`         | The chain stops. `done` is never called.                 |
| Calls `next()` and it is the last handler | `done()` is called with no error                         |
| Calls `next(error)`                       | The rest of the list is skipped; `done(error)` is called |
| Throws synchronously                      | Caught and treated as `next(thrown)`                     |

### What `done` means

`runChain` does not know about 404s or error responses. It reports back through `done`, and the caller decides:

| `done` called with | The application runs        |
| ------------------ | --------------------------- |
| No error           | The not-found handler (404) |
| An error           | The error handler           |

### Known edge cases

- **Errors in async handlers are not caught.** Only synchronous throws reach the `catch`. A rejected promise never calls `next`.
- **Throwing `undefined` is treated as "continue".** The check is `error !== undefined`, so `throw undefined` or `next(undefined)` moves to the next handler instead of reporting an error.
- **Calling `next` twice** is not guarded against. `index` moves forward on every call, so the second call runs the handler after the one the first call ran. Both run, and the chain skips ahead.

## 7. Request lifecycle

```
request arrives
  → Node creates Request and Response (custom classes passed to createServer)
  → parse URL: set req.path and req.query
  → compile() returns the table (already built at startup)
  → chain = routes[routeKey(method, path)], or unmatched if no entry
  → runChain(chain, req, res, done)
      → handlers run in order through next
      → a handler responds          → finished
      → chain runs out              → done()      → not-found handler
      → next(error) or a throw      → done(error) → error handler
```

## 8. Design decisions

| Decision                                            | Why                                                                              | Trade-off                                   |
| --------------------------------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------- |
| Compile once instead of walking routers per request | One lookup per request; routing logic is easy to test without HTTP               | Routes can't be added after startup         |
| Middleware order decided at build time (snapshots)  | Registration order becomes execution order, with no per-request checks           | A route's list is fixed once built          |
| Unmatched requests run all middleware               | Loggers and similar middleware see every request, including 404s                 |                                             |
| A route calling `next()` leads to a 404             | One entry per key, so there is no other route to fall through to                 | No Express-style fallthrough between routes |
| Duplicate routes throw                              | With one entry per key, the second one could never run                           |                                             |
| Freeze after compile                                | A late registration would silently never be reachable                            |                                             |
| Matching lives only in `router/match.ts`            | Matching can change (params, a tree) without touching compile or the application |                                             |

## 9. Planned

Not implemented yet. This section records the intended design so the current structure stays compatible with it.

### Nested routers and scoped middleware

- New layer kind `router`: `{ path, router }`, created by `addRouter(path, router)`.
- `addMiddleware(path, handler)`: middleware scoped to a path prefix.
- Compile becomes recursive and carries two values down the tree:
  - **prefix:** the mount paths joined so far, starting empty at the root.
  - **middlewares:** the middleware so far, each stored with its full prefix.
- On a `router` layer, recurse with `prefix + layer.path` and a **copy** of `middlewares`, so middleware registered inside a child router does not leak back to the parent.
- On a route, include only the middleware in `middlewares` whose prefix matches the route's full path.
- Prefix matching works on whole path segments: `/admin` covers `/admin` and `/admin/users`, but not `/administrator`.
- A router mounted at two paths is walked twice and produces entries under both prefixes.
- Unmatched requests run the middleware whose prefix matches the request path.

### Route params

A map only handles exact keys. Params such as `/users/:id` need a lookup by path segment (a radix tree). Only `router/match.ts` and the lookup change; compile still produces one entry per route.
