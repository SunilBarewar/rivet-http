export function routeKey(method: string, path: string): string {
  return `${method} ${path}`;
}
