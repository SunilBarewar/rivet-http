import { ServerResponse } from 'node:http';
import type { Request } from './request.ts';

export class Response extends ServerResponse<Request> {
  json(data: Record<string, unknown>) {
    this.writeHead(this.statusCode, {
      'content-type': 'application/json',
    });

    this.write(JSON.stringify(data));

    this.end();
  }

  send(data: string) {
    this.writeHead(this.statusCode, {
      'content-type': 'text/plain',
    });

    this.write(data);

    this.end();
  }

  status(statusCode: number) {
    this.statusCode = statusCode;
    return this;
  }
}
