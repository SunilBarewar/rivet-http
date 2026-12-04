import { createServer } from 'node:http';

const server = createServer((req, res) => {
  console.log(req.url);
  console.log(req.method);

  console.log(req.readableHighWaterMark);
  console.log(req.readableLength);

  req.on('data', (chunk) => {
    console.log('from data: ', req.readableLength);
  });

  res.end('Hellow');
});

server.listen(8001, () => {
  console.log('Server started at PORT 8001 listening');
});
