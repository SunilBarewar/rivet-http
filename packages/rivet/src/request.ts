import { IncomingMessage } from 'node:http';

export class Request extends IncomingMessage {
  body: unknown;
  query: Record<string, unknown> = {};
}
