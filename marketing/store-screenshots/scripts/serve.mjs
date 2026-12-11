// Review page + artboards on one local server. node marketing/store-screenshots/scripts/serve.mjs [port]
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const port = Number(process.argv[2] ?? 5292);
const server = await createServer({ configFile: fileURLToPath(new URL('../vite.config.mjs', import.meta.url)), server: { port, strictPort: true } });
await server.listen();
console.log(`검수 페이지:  http://127.0.0.1:${port}/preview/`);
console.log(`아트보드:     http://127.0.0.1:${port}/compose/?concept=floating-memories&pair=12`);
