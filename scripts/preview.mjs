import http from 'node:http';
import { pathToFileURL } from 'node:url';
const worker = (await import(pathToFileURL(process.cwd() + '/dist/server/index.js'))).default;
http
  .createServer(async (req, res) => {
    try {
      const response = await worker.fetch(
        new Request('http://localhost:8787' + req.url, { method: req.method })
      );
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(Buffer.from(await response.arrayBuffer()));
    } catch (err) {
      res.writeHead(500);
      res.end(err.message);
    }
  })
  .listen(8787, '127.0.0.1', () => console.log('Local: http://127.0.0.1:8787'));
