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

| File                | Role                                                                         |
| ------------------- | ---------------------------------------------------------------------------- |
| `router/layer.ts`   | Shape of one registration                                                    |
| `router/router.ts`  | Records registrations in order; can be frozen                                |
| `router/compile.ts` | `compileRoutes` turns a router's registrations into `CompiledRoutes`         |
| `router/match.ts`   | Path rules, route keys, and `findChain`, which picks the chain for a request |
| `router/chain.ts`   | `runChain` runs a list of handlers with `next`                               |
| `application.ts`    | Compiles on startup, looks up and runs a chain per request                   |
| `http/request.ts`   | `Request` class: adds `path`, `query`, `body` to Node's `IncomingMessage`    |
| `http/response.ts`  | `Response` class: adds `status`, `json`, `send` to Node's `ServerResponse`   |

## 2. Data structures

### Layer

A layer is a plain record of one registration. It has no behavior.

| Kind         | Fields                      | Created by                                                               |
| ------------ | --------------------------- | ------------------------------------------------------------------------ |
| `middleware` | `path`, `handler`           | `router.addMiddleware(handler)` or `router.addMiddleware(path, handler)` |
| `route`      | `method`, `path`, `handler` | `router.get/post/put/patch/delete(path, handler)`                        |
| `router`     | `path`, `router`            | `router.addRouter(path, router)`                                         |

### Router

- `stack`: the layers, in registration order. Exposed read-only as `layers`.
- `frozen`: set once the router has been compiled.

### Handler

Routes and middleware share one signature: `(req, res, next)`. A route handler usually responds and ignores `next`; a middleware usually does its work and calls `next()`.

### CompiledRoutes

The output of the build phase.

| Field       | Type                       | Meaning                                                                                               |
| ----------- | -------------------------- | ----------------------------------------------------------------------------------------------------- |
| `routes`    | `Map<routeKey, Handler[]>` | For each route, every handler to run: the middleware that applies to it, then the route handler       |
| `unmatched` | `Handler[]`                | Middleware for every path (full prefix `/`), in walk order. Runs before the 404 when no route matches |

## 3. Registration

1. Each call to `addMiddleware`, `addRouter`, `get`, `post`, etc. builds a layer and appends it to the router's stack.
2. If the router is frozen, the call throws `Cannot register routes or middleware after the app has started`.

**Why freeze:** the table is built once. A route registered after that would never be in the table and would silently return 404. Throwing makes the mistake visible.

## 4. Compile

**Function:** `compileRoutes(root)`. **Input:** the root router. **Output:** `CompiledRoutes`.

### Algorithm

The walk is recursive: a mounted router is compiled where its mount layer sits. Every level writes into one shared `routes` map, so duplicates are caught across routers.

```
routes = empty map
unmatched = empty list

walk(router, prefix, inherited, ancestors):
    if router is in ancestors:
        throw "Router at <prefix> is mounted inside itself"
    freeze router
    middlewares = copy of inherited          // { prefix, handler } entries

    for each layer in router.layers, in order:
        if layer is middleware:
            full = joinPaths(prefix, layer.path)
            append { full, handler } to middlewares
            if full is '/': append handler to unmatched

        if layer is router:
            walk(layer.router, joinPaths(prefix, layer.path), middlewares, ancestors + router)

        if layer is route:
            fullPath = joinPaths(prefix, layer.path)
            key = routeKey(layer.method, fullPath)
            if key is already in routes:
                throw "Route <key> is registered more than once"
            chain = handlers of middlewares whose prefix matches fullPath, in order
            routes[key] = chain, followed by layer.handler

walk(root, '', [], [])
return { routes, unmatched }
```

### Invariants

- **A route gets only the middleware registered before it.** `middlewares` only grows as the walk moves forward, and each route takes a snapshot of it at its own position.
- **The snapshot is a copy.** Middleware appended to `middlewares` later must not appear in an earlier route's list.
- **Order is preserved.** Middleware appears in each list in registration order, and the route handler is always last.
- **Keys are unique.** A duplicate route fails the build instead of being shadowed, including across routers (`/admin` + `/users` clashes with a root `/admin/users`).
- **Scoped middleware applies by whole segments.** `/admin` middleware reaches `/admin/dashboard`, not `/administrator` (see `matchesPrefix`).
- **Child middleware doesn't leak out.** Each `walk` copies `inherited`, so middleware added inside a child router never reaches the parent's later routes.
- **Parent middleware after a mount doesn't leak in.** The walk reaches the mount layer before any later parent middleware, the same ordering rule as within one router.
- **Every compiled router is frozen**, including mounted ones.
- **No cycles.** `ancestors` holds only the routers on the current path down the tree, so mounting one router in two places is allowed but mounting a router inside itself throws.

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

### Nested example

```
users:  get('/list', list)
admin:  addMiddleware(auth), get('/dashboard', dashboard), addRouter('/users', users)
app:    addMiddleware(logger), addRouter('/admin', admin), get('/health', health)
```

| Key                     | Chain                       |
| ----------------------- | --------------------------- |
| `GET /admin/dashboard`  | `[logger, auth, dashboard]` |
| `GET /admin/users/list` | `[logger, auth, list]`      |
| `GET /health`           | `[logger, health]`          |

`auth` is stored with prefix `/admin`, so it is not in `/health`'s chain. `unmatched` is `[logger]`: `auth` applies only under `/admin`, so it never runs for a 404.

Mounting records where a router sits, not what is in it: routes added to a child after `addRouter` still compile, because nothing is read until `listen()`.

### When it runs

`Application.compile()` builds the table the first time it is needed. `compileRoutes` freezes every router it walks. `listen()` calls it before the server starts, so build errors (such as a duplicate route) happen at startup, not on the first request.

## 5. Lookup

**Function:** `findChain(compiled, method, path)` in `router/match.ts`. The application calls only this; it knows nothing about keys or prefixes.

1. Look up `routeKey(method, path)` in `routes`. Matching is strict: the method and the full path must be exactly equal. If there is an entry, return its chain.
2. Otherwise, return `unmatched`: only middleware for every path. The chain ends without a route, so the not-found handler runs after it.

| Request (for the nested example in section 4) | Chain                                           |
| --------------------------------------------- | ----------------------------------------------- |
| `GET /admin/dashboard`                        | `[logger, auth, dashboard]` (from `routes`)     |
| `GET /admin/nope`                             | `[logger]`, then 404                            |
| `GET /blog`                                   | `[logger]`, then 404                            |
| `POST /admin/dashboard`                       | `[logger]`, then 404 (known path, wrong method) |

Middleware registered after every route (like `timer` in the first example) is in `unmatched`, so it still runs for 404s.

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
  → chain = findChain(compiled, method, path)
  → runChain(chain, req, res, done)
      → handlers run in order through next
      → a handler responds          → finished
      → chain runs out              → done()      → not-found handler
      → next(error) or a throw      → done(error) → error handler
```

## 8. Design decisions

| Decision                                              | Why                                                                                                                                             | Trade-off                                   |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| Compile once instead of walking routers per request   | One lookup per request; routing logic is easy to test without HTTP                                                                              | Routes can't be added after startup         |
| Middleware order decided at build time (snapshots)    | Registration order becomes execution order, with no per-request checks                                                                          | A route's list is fixed once built          |
| Unmatched requests run only middleware for every path | Loggers and CORS still see 404s; scoped middleware (auth, validation) never runs for a path with no route, so `/admin/nope` is a 404, not a 401 |                                             |
| A route calling `next()` leads to a 404               | One entry per key, so there is no other route to fall through to                                                                                | No Express-style fallthrough between routes |
| Duplicate routes throw                                | With one entry per key, the second one could never run                                                                                          |                                             |
| Freeze after compile                                  | A late registration would silently never be reachable                                                                                           |                                             |
| Matching lives only in `router/match.ts`              | Matching can change (params, a tree) without touching compile or the application                                                                |                                             |

## 9. Planned

Not implemented yet. This section records the intended design so the current structure stays compatible with it.

### Application API

`Application` needs the same `addMiddleware(path, handler)` and `addRouter(path, router)` forms as `Router`, and `Router` must be exported so users can create one.

### Route params

A map only handles exact keys. Params such as `/users/:id` need a lookup by path segment (a radix tree). Only `router/match.ts` and the lookup change; compile still produces one entry per route.
