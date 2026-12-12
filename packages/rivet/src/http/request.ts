import { IncomingMessage } from 'node:http';

export class Request extends IncomingMessage {
  body: unknown;
  query: Record<string, unknown> = {};
  params: Record<string, string> = {};
  // The URL path without the query string.
  path: string = '/';
}
