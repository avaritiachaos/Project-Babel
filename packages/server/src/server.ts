import { Hono } from 'hono';
import { trpcServer } from '@hono/trpc-server';
import { appRouter } from './router';

export function createServer() {
  const app = new Hono();

  // Health endpoint
  app.get('/health', (c) => {
    return c.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  // tRPC endpoint
  app.use('/trpc/*', trpcServer({
    router: appRouter,
  }));

  return app;
}