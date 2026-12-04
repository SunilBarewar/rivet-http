import { createServer, IncomingMessage, Server, ServerResponse } from 'node:http';

export class Application {
  private server: Server;

  constructor() {
    this.server = createServer(this.handleRequest);
  }

  private handleRequest(req: IncomingMessage, res: ServerResponse) {
    const method = req.method;
    const path = req.url;

    res.writeHead(200, {
      'content-type': 'text/plain',
    });

    if (path === '/' && method === 'GET') {
      res.write(' GET Request');
      //   return res.end();
    }

    if (path === '/' && method === 'POST') {
      res.write('POST Request');
      return res.end();
    }

    if (path === '/' && method === 'PUT') {
      res.write('PUT Request');
      return res.end();
    }

    if (path === '/' && method === 'PATCH') {
      res.write('PATCH Request');
      return res.end();
    }

    if (path === '/' && method === 'DELETE') {
      res.write('DELETE Request');
      return res.end();
    }

    res.write('Route Not Found');

    // return res.end();
  }

  public listen(port: number, cb: () => void) {
    this.server.listen(port, cb);
  }

  public close() {
    this.server.close();
  }
}
