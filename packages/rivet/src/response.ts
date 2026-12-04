import type { ServerResponse } from 'node:http';

export class Response {
  private serverResponse: ServerResponse;
  private statusCode: number = 200;
  constructor(response: ServerResponse) {
    this.serverResponse = response;
  }
  json(data: Record<string, unknown>) {
    this.serverResponse.writeHead(this.statusCode, {
      'content-type': 'application/json',
    });

    this.serverResponse.write(JSON.stringify(data));

    this.serverResponse.end();
  }

  send(data: string) {
    this.serverResponse.writeHead(this.statusCode, {
      'content-type': 'text/plain',
    });

    this.serverResponse.write(data);

    this.serverResponse.end();
  }

  status(statusCode: number) {
    this.statusCode = statusCode;
    return this;
  }
}
