type NodeKind = 'static' | 'param' | 'wildcard';

type Token =
  | { kind: 'static'; text: string }
  | { kind: 'param'; name: string }
  | { kind: 'wildcard'; name: string };

export type RouteMatch<T> = { value: T; params: Record<string, string> };

const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

class RouteNode<T> {
  kind: NodeKind;
  label: string;
  paramName: string | null = null;
  staticChildren = new Map<string, RouteNode<T>>();
  paramChild: RouteNode<T> | null = null;
  wildcardChild: RouteNode<T> | null = null;
  value: T | undefined;

  constructor(kind: NodeKind, label: string) {
    this.kind = kind;
    this.label = label;
  }
}

/*
  '/'                 -> [static '/']
  '/users/:id/posts'  -> [static '/users/', param 'id', static '/posts']
  '/static/*path'     -> [static '/static/', wildcard 'path']
*/
export function tokenize(pattern: string): Array<Token> {
  const tokens: Array<Token> = [];
  const seen = new Set<string>();
  const segments = pattern.split('/');
  let text = '';

  for (let s = 1; s < segments.length; s++) {
    const segment = segments[s] ?? '';
    text += '/';

    const marker = segment[0];
    if (marker !== ':' && marker !== '*') {
      if (segment.includes(':') || segment.includes('*')) {
        throw new Error(`Invalid path "${pattern}": ':' and '*' must start a segment`);
      }
      text += segment;
      continue;
    }

    const name = segment.slice(1);
    if (!NAME.test(name)) {
      throw new Error(`Invalid path "${pattern}": bad name "${segment}"`);
    }
    if (seen.has(name)) {
      throw new Error(`Invalid path "${pattern}": "${name}" is used twice`);
    }
    if (marker === '*' && s !== segments.length - 1) {
      throw new Error(`Invalid path "${pattern}": a wildcard must be the last segment`);
    }
    seen.add(name);

    tokens.push({ kind: 'static', text });
    text = '';
    tokens.push(marker === ':' ? { kind: 'param', name } : { kind: 'wildcard', name });
  }

  if (text !== '') tokens.push({ kind: 'static', text });
  return tokens;
}

/*
  One tree per HTTP method. Lookup order at each node is
  static, then param, then wildcard, backtracking on a dead end:
    /users/new, /users/:id/posts  +  '/users/new/posts'  ->  :id = 'new'
*/
export class RouteTree<T> {
  private root = new RouteNode<T>('static', '');
  private method: string;

  constructor(method: string) {
    this.method = method;
  }

  insert(pattern: string, value: T) {
    let node = this.root;

    for (const token of tokenize(pattern)) {
      node =
        token.kind === 'static'
          ? this.insertStatic(node, token.text)
          : this.dynamicChild(node, token.kind, token.name, pattern);
    }

    if (node.value !== undefined) {
      throw new Error(`Route ${this.method} ${pattern} is registered more than once`);
    }
    node.value = value;
  }

  search(path: string): RouteMatch<T> | undefined {
    const params: Record<string, string> = {};
    const value = this.match(this.root, path, 0, params);
    return value === undefined ? undefined : { value, params };
  }

  private insertStatic(node: RouteNode<T>, text: string): RouteNode<T> {
    let i = 0;

    while (i < text.length) {
      const first = text[i] ?? '';
      const child = node.staticChildren.get(first);

      if (!child) {
        const leaf = new RouteNode<T>('static', text.slice(i));
        node.staticChildren.set(first, leaf);
        return leaf;
      }

      const label = child.label;
      let k = 1;
      while (k < label.length && i + k < text.length && text[i + k] === label[k]) k++;

      if (k === label.length) {
        node = child;
        i += k;
        continue;
      }

      // Only static text moves: child keeps its param/wildcard children and value.
      const mid = new RouteNode<T>('static', label.slice(0, k));
      child.label = label.slice(k);
      mid.staticChildren.set(child.label[0] ?? '', child);
      node.staticChildren.set(first, mid);

      node = mid;
      i += k;
    }

    return node;
  }

  private dynamicChild(
    node: RouteNode<T>,
    kind: 'param' | 'wildcard',
    name: string,
    pattern: string,
  ): RouteNode<T> {
    const slot = kind === 'param' ? 'paramChild' : 'wildcardChild';
    const existing = node[slot];

    if (existing) {
      if (existing.paramName !== name) {
        const mark = kind === 'param' ? ':' : '*';
        throw new Error(
          `Route ${this.method} ${pattern}: "${mark}${name}" conflicts with "${mark}${existing.paramName}"`,
        );
      }
      return existing;
    }

    const child = new RouteNode<T>(kind, '');
    child.paramName = name;
    node[slot] = child;
    return child;
  }

  private match(
    node: RouteNode<T>,
    path: string,
    i: number,
    params: Record<string, string>,
  ): T | undefined {
    if (i === path.length) return node.value;

    const child = node.staticChildren.get(path[i] ?? '');
    if (child && path.startsWith(child.label, i)) {
      const found = this.match(child, path, i + child.label.length, params);
      if (found !== undefined) return found;
    }

    const param = node.paramChild;
    if (param?.paramName) {
      const slash = path.indexOf('/', i);
      const end = slash === -1 ? path.length : slash;

      if (end > i) {
        params[param.paramName] = path.slice(i, end);
        const found = this.match(param, path, end, params);
        if (found !== undefined) return found;
        delete params[param.paramName];
      }
    }

    const wildcard = node.wildcardChild;
    if (wildcard?.paramName && wildcard.value !== undefined) {
      params[wildcard.paramName] = path.slice(i);
      return wildcard.value;
    }

    return undefined;
  }
}
