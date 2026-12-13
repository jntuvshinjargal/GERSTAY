/**
 * A tiny S3 stand-in for tests: PUT, GET and DELETE of objects under
 * /<bucket>/<key> (path-style), kept in memory. Requests without a SigV4
 * Authorization header are refused with 403, like S3.
 */
// eslint-disable-next-line @typescript-eslint/no-require-imports -- plain Node script
const http = require('node:http');

function start(port = 4030) {
  const objects = new Map();
  const log = [];
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const body = Buffer.concat(chunks);
      log.push({ method: req.method, url: req.url, headers: req.headers });
      if (!/^AWS4-HMAC-SHA256 Credential=/.test(req.headers.authorization ?? '')) {
        res.writeHead(403).end('<Error><Code>AccessDenied</Code></Error>');
        return;
      }
      const key = decodeURIComponent(req.url.split('?')[0]);
      if (req.method === 'PUT') {
        objects.set(key, { body, type: req.headers['content-type'] ?? 'application/octet-stream' });
        res.writeHead(200, { ETag: '"x"' }).end();
      } else if (req.method === 'GET') {
        const o = objects.get(key);
        if (!o) return res.writeHead(404).end('<Error><Code>NoSuchKey</Code></Error>');
        res.writeHead(200, { 'Content-Type': o.type }).end(o.body);
      } else if (req.method === 'DELETE') {
        objects.delete(key);
        res.writeHead(204).end();
      } else res.writeHead(405).end();
    });
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve({ server, objects, log, close: () => server.close() }));
  });
}

module.exports = { start };
if (require.main === module) start(Number(process.argv[2]) || 4030).then(() => console.log('s3 stand-in on 4030'));
