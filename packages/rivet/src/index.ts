import { createServer } from 'node:http';

function createApp() {
  const server = createServer((req, res) => {
    const method = req.method;
    const path = req.url;
    console.log(req.headers['host']);

    res.writeHead(200, {
      'content-type': 'text/plain',
    });

    if (path === '/' && method === 'GET') {
      res.write(' GET Request');
      return res.end();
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

    return res.end();
  });

  server.listen(8001, () => {
    console.log('Server started at PORT 8001 listening');
  });
}

export default createApp;
