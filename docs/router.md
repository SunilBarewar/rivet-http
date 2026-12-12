# Router internals

How Rivet turns registered routes and middleware into one route tree per HTTP method, and how a request runs through it. This document describes the algorithms; the code is in `packages/rivet/src/`, mostly under `router/`. File paths below are relative to `src/`.

| Section                                                | Covers                                     |
| ------------------------------------------------------ | ------------------------------------------ |
| [1. Overview](#1-overview)                             | The two phases and the files involved      |
| [2. Data structures](#2-data-structures)               | `Layer`, `Router`, `CompiledRoutes`        |
| [3. Registration](#3-registration)                     | Recording layers and freezing              |
| [4. Compile](#4-compile)                               | Building the route trees                   |
| [5. Route tree](#5-route-tree)                         | Pattern syntax, nodes, insert and search   |
| [6. Lookup](#6-lookup)                                 | Finding the chain and params for a request |
| [7. Chain runner and `next`](#7-chain-runner-and-next) | Running handlers in order                  |
| [8. Request lifecycle](#8-request-lifecycle)           | One request, end to end                    |
| [9. Design decisions](#9-design-decisions)             | Trade-offs and why                         |
| [10. Planned](#10-planned)                             | 405, `HEAD`, `all`, and other follow-ups   |

## 1. Overview

Rivet splits routing into two phases that never overlap:

| Phase       | When                                | What happens                                                                                                   |
| ----------- | ----------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| **Build**   | Once, when `app.listen()` is called | Registrations are compiled into one route tree per method; each route stores the full list of handlers it runs |
| **Request** | Every request                       | One tree search, then the handlers in that list run in order                                                   |

Routers only record registrations. They never see a request. All the work of deciding which handlers apply to which route happens once, in the build phase.

| File                   | Role                                                                                |
| ---------------------- | ----------------------------------------------------------------------------------- |
| `router/layer.ts`      | Shape of one registration                                                           |
| `router/router.ts`     | Records registrations in order; can be frozen                                       |
| `router/compile.ts`    | `compileRoutes` turns a router's registrations into `CompiledRoutes`                |
| `router/route-tree.ts` | `RouteTree`: pattern tokenizer, insert, and search with params and wildcards        |
| `router/match.ts`      | Path rules and `findChain`, which picks the chain and params for a request          |
| `router/chain.ts`      | `runChain` runs a list of handlers with `next`                                      |
| `application.ts`       | Compiles on startup; per request, looks up the chain, decodes params, runs it       |
| `http/request.ts`      | `Request` class: adds `path`, `query`, `params`, `body` to Node's `IncomingMessage` |
| `http/response.ts`     | `Response` class: adds `status`, `json`, `send` to Node's `ServerResponse`          |

## 2. Data structures

### Layer

A layer is a plain record of one registration. It has no behavior.

| Kind         | Fields                       | Created by                                                               |
| ------------ | ---------------------------- | ------------------------------------------------------------------------ |
| `middleware` | `path`, `handler`            | `router.addMiddleware(handler)` or `router.addMiddleware(path, handler)` |
| `route`      | `method`, `path`, `handlers` | `router.get/post/put/patch/delete(path, ...handlers)` (at least one)     |
| `router`     | `path`, `router`             | `router.addRouter(path, router)`                                         |

### Router

- `stack`: the layers, in registration order. Exposed read-only as `layers`.
- `frozen`: set once the router has been compiled.

### Handler

Routes and middleware share one signature: `(req, res, next)`. A route handler usually responds and ignores `next`; a middleware usually does its work and calls `next()`. A route can have several handlers (`get('/users', authenticate, list)`); all but the last usually call `next()`.

### CompiledRoutes

The output of the build phase.

| Field       | Type                                | Meaning                                                                                                                                   |
| ----------- | ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `trees`     | `Map<method, RouteTree<Handler[]>>` | One tree per method that has routes. Each route's value is every handler to run: the middleware that applies to it, then its own handlers |
| `unmatched` | `Handler[]`                         | Middleware for every path (full prefix `/`), in walk order. Runs before the 404 when no route matches                                     |

## 3. Registration

1. Each call to `addMiddleware`, `addRouter`, `get`, `post`, etc. builds a layer and appends it to the router's stack.
2. If the router is frozen, the call throws `Cannot register routes or middleware after the app has started`.

**Why freeze:** the trees are built once. A route registered after that would never be in a tree and would silently return 404. Throwing makes the mistake visible.

## 4. Compile

**Function:** `compileRoutes(root)`. **Input:** the root router. **Output:** `CompiledRoutes`.

### Algorithm

The walk is recursive: a mounted router is compiled where its mount layer sits. Every level writes into the same shared trees, so duplicates are caught across routers.

```
trees = empty map                            // method -> RouteTree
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
            chain = handlers of middlewares whose prefix matches fullPath, in order
            tree = trees[layer.method], created if missing
            tree.insert(fullPath, chain followed by layer.handlers)   // throws on duplicates

walk(root, '', [], [])
return { trees, unmatched }
```

### Invariants

- **A route gets only the middleware registered before it.** `middlewares` only grows as the walk moves forward, and each route takes a snapshot of it at its own position.
- **The snapshot is a copy.** Middleware appended to `middlewares` later must not appear in an earlier route's list.
- **Order is preserved.** Middleware appears in each list in registration order, and the route's own handlers always come last, in the order they were given.
- **Routes are unique.** A duplicate method and pattern fails the build instead of being shadowed, including across routers (`/admin` + `/users` clashes with a root `/admin/users`). The tree's `insert` does this check (see [section 5](#5-route-tree)).
- **Scoped middleware applies by whole segments.** `/admin` middleware reaches `/admin/dashboard`, not `/administrator` (see `matchesPrefix`). The comparison is between patterns, so `/users` middleware also reaches `/users/:id`.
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

| Step | Layer               | `middlewares` after | Route inserted           |
| ---- | ------------------- | ------------------- | ------------------------ |
| 1    | route `GET /a`      | `[]`                | `GET /a` → `[a]`         |
| 2    | route `GET /b`      | `[]`                | `GET /b` → `[b]`         |
| 3    | middleware `logger` | `[logger]`          |                          |
| 4    | route `GET /c`      | `[logger]`          | `GET /c` → `[logger, c]` |
| 5    | middleware `timer`  | `[logger, timer]`   |                          |

Result:

- `trees`: a `GET` tree holding `/a` → `[a]`, `/b` → `[b]`, `/c` → `[logger, c]`
- `unmatched`: `[logger, timer]`

`timer` is in no route's list, because no route was registered after it. It still runs for unmatched requests.

### Nested example

```
users:  get('/list', list)
admin:  addMiddleware(auth), get('/dashboard', dashboard), addRouter('/users', users)
app:    addMiddleware(logger), addRouter('/admin', admin), get('/health', health)
```

| Route                   | Chain                       |
| ----------------------- | --------------------------- |
| `GET /admin/dashboard`  | `[logger, auth, dashboard]` |
| `GET /admin/users/list` | `[logger, auth, list]`      |
| `GET /health`           | `[logger, health]`          |

`auth` is stored with prefix `/admin`, so it is not in `/health`'s chain. `unmatched` is `[logger]`: `auth` applies only under `/admin`, so it never runs for a 404.

Mounting records where a router sits, not what is in it: routes added to a child after `addRouter` still compile, because nothing is read until `listen()`.

### When it runs

`Application.compile()` builds the trees the first time they are needed. `compileRoutes` freezes every router it walks. `listen()` calls it before the server starts, so build errors (a duplicate route, a bad pattern, a param name conflict) happen at startup, not on the first request.

## 5. Route tree

`RouteTree<T>` in `router/route-tree.ts` maps patterns to values. The router stores handler chains in it, but the tree knows nothing about handlers or middleware. It is a radix tree for the static parts of a pattern, with separate nodes for params and wildcards.

**Pattern** means a registered string with placeholders (`/users/:id`). **Path** means a real request path (`/users/42`). `insert` takes patterns; `search` takes paths.

### Pattern syntax

| Syntax  | Example         | Matches                                                   | Param value         |
| ------- | --------------- | --------------------------------------------------------- | ------------------- |
| Static  | `/users/new`    | Exactly that text                                         |                     |
| `:name` | `/users/:id`    | One non-empty segment (up to the next `/`)                | `id: '42'`          |
| `*name` | `/static/*path` | The rest of the path, at least one character, `/` allowed | `path: 'css/a.css'` |

A name is a letter or `_` followed by letters, digits or `_`. These patterns are rejected at startup:

| Pattern             | Error                                 |
| ------------------- | ------------------------------------- |
| `/users/user-:id`   | `':' and '*' must start a segment`    |
| `/users/:`, `/:1d`  | `bad name`                            |
| `/:id/x/:id`        | `"id" is used twice`                  |
| `/files/*path/meta` | `a wildcard must be the last segment` |

### Node

```
RouteNode
    kind            'static' | 'param' | 'wildcard'
    label           static: the edge text ("users/"); param and wildcard: ''
    paramName       param and wildcard: the name ('id', 'path')
    staticChildren  Map<first char of label, RouteNode>
    paramChild      at most one per node
    wildcardChild   at most one per node
    value           the stored value if a route ends here, otherwise undefined
```

Params and wildcards don't go into `staticChildren`, for two reasons: they don't begin with a known character, and search must try them in a fixed order after static children. A node has at most one param child, because two param names at the same position (`/users/:id` and `/users/:userId`) can't be told apart. That case throws.

### Example tree

The `GET` tree for `/`, `/users`, `/users/new`, `/users/:id`, `/users/:id/posts`, `/static/*path`:

```
root (static, "")
└── "/"                       /
    ├── "users"               /users
    │   └── "/"
    │       ├── "new"         /users/new
    │       └── :id           /users/:id
    │           └── "/posts"  /users/:id/posts
    └── "static/"
        └── *path             /static/*path
```

### Tokenize

`tokenize(pattern)` splits a pattern into static, param and wildcard tokens:

```
'/'                 -> [static '/']
'/users/:id/posts'  -> [static '/users/', param 'id', static '/posts']
'/static/*path'     -> [static '/static/', wildcard 'path']
```

It also enforces the syntax rules above. Because every param and wildcard is preceded by a static token ending in `/`, a param or wildcard node always hangs off a node whose label ends in `/`. Search relies on this.

### Insert

Insert keeps a cursor, `node`, starting at the root. Each token moves it forward: a helper takes the node to start from and returns the node where its token ends. The next token is attached there.

```
insert(pattern, value):
    node = root
    for each token in tokenize(pattern):
        if token is static:   node = insertStatic(node, token.text)
        else:                 node = dynamicChild(node, token.kind, token.name)
    if node.value is set:
        throw "Route <method> <pattern> is registered more than once"
    node.value = value
```

**`insertStatic(node, text)`** walks static edges and returns the node whose label ends exactly where `text` ends, creating it if needed:

```
i = 0
while i < length of text:
    child = node.staticChildren[text[i]]
    if no child:
        add a leaf with label text[i..] and return it
    k = length of the common prefix of child.label and text[i..]
    if k is the whole label:
        node = child; i += k; continue               // follow the edge
    split child: mid gets label[0..k], child keeps label[k..] under mid
    node = mid; i += k                               // next pass adds a leaf if text remains
return node
```

The split is what lets a param attach partway into an existing edge. Splitting moves only static text: `child` keeps its param child, wildcard child and value, because they hang off the end of its label, which doesn't move.

**`dynamicChild(node, kind, name)`** reuses `node.paramChild` (or `wildcardChild`) if it has the same name, throws if the name differs, and otherwise creates it. It consumes no text.

Inserting `/users/:id/posts` into a tree holding `/users` and `/users/new`:

| Token            | Start at | What happens                                                                 | Cursor after |
| ---------------- | -------- | ---------------------------------------------------------------------------- | ------------ |
| static `/users/` | root     | Follow `"/users"`; `"/new"` matches 1 char, so split it into `"/"` → `"new"` | `"/"`        |
| param `id`       | `"/"`    | No param child yet, so create `:id`                                          | `:id`        |
| static `/posts`  | `:id`    | No static children, so add leaf `"/posts"`                                   | `"/posts"`   |
| (end)            |          | Set the value on `"/posts"`                                                  |              |

### Search

The search cursor is a node plus a position `i` in the path. `match` is called once the node's own label has been matched, so `path[i]` is the first character not yet matched. It tries the children in a fixed order, and returns `undefined` from a dead end so the caller can try its next option.

```
search(path):
    params = {}
    value = match(root, path, 0, params)
    return value is undefined ? undefined : { value, params }

match(node, path, i, params):
    if i == length of path:
        return node.value                            // param and wildcard can't match ''

    1. static:   child = node.staticChildren[path[i]]
                 if child and path continues with child.label at i:
                     found = match(child, path, i + label length, params)
                     if found: return found

    2. param:    end = next '/' after i, or end of path
                 if end > i:
                     params[name] = path[i..end]
                     found = match(paramChild, path, end, params)
                     if found: return found
                     delete params[name]             // undo a failed branch

    3. wildcard: if wildcardChild has a value:
                     params[name] = path[i..]
                     return its value

    return undefined
```

**Priority:** static, then param, then wildcard. `/users/new` matches the static route even though `:id` could also match it.

**Backtracking:** a static branch can match for a while and then dead-end. Recursion handles it, because each call still holds its own `node` and `i` when a deeper call returns `undefined`. With the example tree, `/users/new/posts`:

```
match(root,     i=0)    static "/users"                        → i=6
  match("/users", i=6)  static "/"                             → i=7
    match("/",    i=7)  static "new"                           → i=10
      match("new", i=10)  no children                          → undefined
    back at "/",  i=7   param: id = "new"                      → i=10
      match(:id,  i=10) static "/posts"                        → i=16
        match("/posts", i=16)  end of path, has a value        → found
result: /users/:id/posts with { id: 'new' }
```

**Clean params:** each level deletes only the param it added when its branch fails. Together with the "no name twice" rule, this means the params returned are exactly those along the matching branch.

**Strict paths:** `/users/` doesn't match `/users`, and `/users//posts` doesn't match `/users/:id/posts`, because a param needs at least one character. `/static/` doesn't match `/static/*path`.

**Cost:** without params, a search is one map lookup and one label compare per edge. Backtracking only happens where a static child and a param or wildcard child share a node, so real route sets stay close to linear in the path length.

## 6. Lookup

**Function:** `findChain(compiled, method, path)` in `router/match.ts`. The application calls only this; it knows nothing about trees or prefixes. It returns `{ value, params }`.

1. Search the tree for `method`. If there is a match, return its chain and params.
2. Otherwise (no tree for the method, or no match), return `unmatched` with empty params: only middleware for every path. The chain ends without a route, so the not-found handler runs after it.

| Request (for the nested example in section 4) | Chain                                           |
| --------------------------------------------- | ----------------------------------------------- |
| `GET /admin/dashboard`                        | `[logger, auth, dashboard]` (from the tree)     |
| `GET /admin/nope`                             | `[logger]`, then 404                            |
| `GET /blog`                                   | `[logger]`, then 404                            |
| `POST /admin/dashboard`                       | `[logger]`, then 404 (known path, wrong method) |

Middleware registered after every route (like `timer` in the first example) is in `unmatched`, so it still runs for 404s.

`req.path` is the URL path without the query string. `/users?page=2` searches for `/users`. A trailing slash is significant: `/users/` does not match `/users`.

### Params

The tree returns raw param values. The application decodes each one with `decodeURIComponent` and sets `req.params`:

| Route        | Request                | `req.params`            |
| ------------ | ---------------------- | ----------------------- |
| `/users/:id` | `/users/42`            | `{ id: '42' }`          |
| `/users/:id` | `/users/hello%20world` | `{ id: 'hello world' }` |
| `/files/*p`  | `/files/a/b.txt`       | `{ p: 'a/b.txt' }`      |
| any          | no match               | `{}`                    |

A malformed escape such as `/users/%E0` throws a `URIError`, which goes to the error handler before any handler runs.

## 7. Chain runner and `next`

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
        result = handler(req, res, next)
        if result is a promise:
            on rejection: fail(reason)
    catch thrown:
        fail(thrown)

fail(error):
    done(error, or a new Error if error is undefined)

next()                             // start the chain
```

### How `next` behaves

| What a handler does                       | Result                                                   |
| ----------------------------------------- | -------------------------------------------------------- |
| Calls `next()`                            | The next handler in the list runs                        |
| Responds and does not call `next`         | The chain stops. `done` is never called.                 |
| Calls `next()` and it is the last handler | `done()` is called with no error                         |
| Calls `next(error)`                       | The rest of the list is skipped; `done(error)` is called |
| Throws synchronously                      | Caught and passed to `done` as an error                  |
| Is `async` and its promise rejects        | Caught and passed to `done` as an error                  |

### What `done` means

`runChain` does not know about 404s or error responses. It reports back through `done`, and the caller decides:

| `done` called with | The application runs        |
| ------------------ | --------------------------- |
| No error           | The not-found handler (404) |
| An error           | The error handler           |

### Known edge cases

- **Async errors are caught only through the returned promise.** A rejection from an `async` handler reaches `done`. An error thrown later in a plain callback (a timer, an event listener) that doesn't call `next(error)` is not caught.
- **`next(undefined)` means "continue".** The check is `error !== undefined`, so it moves to the next handler like `next()`. A thrown or rejected `undefined` is still reported: `fail` replaces it with `Error('Handler failed without an error')`.
- **Calling `next` twice** is not guarded against. `index` moves forward on every call, so the second call runs the handler after the one the first call ran. Both run, and the chain skips ahead.

## 8. Request lifecycle

```
request arrives
  → Node creates Request and Response (custom classes passed to createServer)
  → parse URL: set req.path and req.query
  → compile() returns the trees (already built at startup)
  → { chain, params } = findChain(compiled, method, path)
  → decode params into req.params     (malformed escape → error handler)
  → runChain(chain, req, res, done)
      → handlers run in order through next
      → a handler responds          → finished
      → chain runs out              → done()      → not-found handler
      → next(error) or a throw      → done(error) → error handler
```

## 9. Design decisions

| Decision                                                | Why                                                                                                                                             | Trade-off                                                     |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Compile once instead of walking routers per request     | One search per request; routing logic is easy to test without HTTP                                                                              | Routes can't be added after startup                           |
| Middleware order decided at build time (snapshots)      | Registration order becomes execution order, with no per-request checks                                                                          | A route's list is fixed once built                            |
| Unmatched requests run only middleware for every path   | Loggers and CORS still see 404s; scoped middleware (auth, validation) never runs for a path with no route, so `/admin/nope` is a 404, not a 401 |                                                               |
| A route calling `next()` leads to a 404                 | One value per pattern, so there is no other route to fall through to                                                                            | No Express-style fallthrough between routes                   |
| Duplicate routes throw                                  | With one value per pattern, the second one could never run                                                                                      |                                                               |
| Freeze after compile                                    | A late registration would silently never be reachable                                                                                           |                                                               |
| One tree per method                                     | Each search only looks at routes for that method; `/users` as `GET` and `POST` don't share a node                                               | A 405 needs a search in the other trees                       |
| Radix tree instead of a map                             | A map only matches exact keys; params and wildcards need a lookup by segment                                                                    | For static-only routes a map would be just as fast            |
| Params and wildcards in their own child slots           | They have no known first character, and search has to try them after static children                                                            | Two param names at the same position can't coexist            |
| Static, then param, then wildcard, with backtracking    | The most specific route wins, regardless of registration order                                                                                  | A pathological route set can make search try several branches |
| Pattern errors throw at startup                         | A bad pattern or a name conflict is a programming mistake, better caught before the first request                                               |                                                               |
| The tree returns raw params; the application decodes    | The tree stays a plain string structure; decoding errors go through the normal error handler                                                    |                                                               |
| Matching lives in `router/route-tree.ts` and `match.ts` | Matching can change without touching compile or the application                                                                                 |                                                               |

## 10. Planned

Not implemented yet.

### 405 Method Not Allowed

When the tree for the request's method has no match, search the other trees. If any of them match, respond 405 with an `Allow` header listing those methods instead of 404.

### `HEAD` and `all`

- `HEAD` falls back to the `GET` chain when there is no `HEAD` route.
- `app.all(path, ...handlers)` inserts the same chain into every method's tree.

### Bad escapes as 400

A malformed escape in a param currently reaches the error handler as a `URIError`, and the default handler responds 500. It should be 400, which needs errors to carry a status code.

### Param constraints

`:id(\d+)` would add an optional regex to a param node. A node would then need a list of param children, tried in order, instead of one.
