import type { Handler } from 'rivet';

/*
  'application/json'                  -> 'application/json'
  'Application/JSON; charset=utf-8'   -> 'application/json'
*/
function mediaType(contentType: string | undefined): string {
  return (contentType ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
}

export const bodyParser = (): Handler => {
  return (req, _res, next) => {
    const chunks: Buffer[] = [];
    const contentType = mediaType(req.headers['content-type']);

    req.on('data', (chunk: Buffer) => {
      chunks.push(chunk);
    });
    req.on('end', () => {
      const data = Buffer.concat(chunks).toString();
      if (contentType === 'application/json') {
        try {
          req.body = JSON.parse(data);
        } catch {
          return next(new Error('Invalid JSON body'));
        }
      } else {
        req.body = data;
      }

      next();
    });

    req.on('error', (err) => {
      next(err);
    });
  };
};
