import { serve } from '@hono/node-server';
import { createServer } from './server';

const port = Number(process.env.PORT ?? 3000);

serve({
  fetch: createServer().fetch,
  port,
});

console.log(`Project Babel server listening on http://localhost:${port}`);
