import { readFileSync } from 'node:fs';
import { request } from 'node:http';
import { createServer } from 'node:https';

const host = '127.0.0.1';
const [keyFile, certFile] = process.argv.slice(2);
const tls = { key: readFileSync(keyFile), cert: readFileSync(certFile) };

createServer(tls, (incoming, outgoing) => {
  const api = /^\/api(?:\/|$)/.test(incoming.url);
  const upstream = request(
    {
      hostname: host,
      port: api ? 3001 : 3000,
      path: incoming.url,
      method: incoming.method,
      headers: {
        ...incoming.headers,
        'x-forwarded-proto': 'https',
        'x-forwarded-for': host,
      },
    },
    (response) => {
      outgoing.writeHead(response.statusCode, response.headers);
      response.pipe(outgoing);
    },
  );
  upstream.on('error', (error) => {
    console.error(
      `${new Date().toISOString()} 502 ${incoming.method} ${incoming.url}: ${error.code ?? error.message}`,
    );
    outgoing.writeHead(502).end();
  });
  incoming.pipe(upstream);
}).listen(3443, host);
