import { readFile } from 'node:fs';
import { ServerResponse } from 'node:http';
import { extname } from 'node:path';
import type { Request } from './request.ts';

const fileContentTypes: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
};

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

  /*
    onError is called only when the file can't be read, so passing `next`
    hands the error to the app's error handler:
      res.sendFile(join(import.meta.dirname, 'index.html'), next);
  */
  sendFile(filePath: string, onError?: (error: NodeJS.ErrnoException) => void) {
    readFile(filePath, (error, content) => {
      if (error) {
        if (onError) {
          onError(error);
          return;
        }
        const missing = error.code === 'ENOENT' || error.code === 'EISDIR';
        this.status(missing ? 404 : 500).send(missing ? 'Not Found' : 'Internal Server Error');
        return;
      }

      this.writeHead(this.statusCode, {
        'content-type':
          fileContentTypes[extname(filePath).toLowerCase()] ?? 'application/octet-stream',
        'content-length': content.length,
      });

      this.end(content);
    });
  }

  status(statusCode: number) {
    this.statusCode = statusCode;
    return this;
  }
}
