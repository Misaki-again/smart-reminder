import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import sirv from 'sirv';

/** Serve only the production bundle. Expo Router handles /new and /reminder/:id on refresh. */
export function webServer() {
  const dist = new URL('../dist/', import.meta.url);
  if (!existsSync(new URL('index.html', dist))) {
    throw new Error('没有找到网页构建产物，请先运行 npm run build:web');
  }
  return createServer(sirv(fileURLToPath(dist), {
    single: true,
    etag: true,
    setHeaders(res) {
      res.setHeader('Referrer-Policy', 'no-referrer');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'no-cache');
    },
  }));
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: {
      host: { type: 'string', default: '127.0.0.1' },
      port: { type: 'string', default: '3000' },
    },
  });
  webServer().listen(Number(values.port), values.host, () => {
    console.log('Smart Reminder is listening on ' + values.host + ':' + values.port);
  });
}
