import { Hono } from 'hono';
import { trpcServer } from '@hono/trpc-server';
import { appRouter } from './router';
import { AppContext } from './bootstrap';

export function createServer(ctx: AppContext) {
  const app = new Hono();

  // Health endpoint (REST convenience; tRPC has its own health query)
  app.get('/health', (c) => {
    return c.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  // tRPC endpoint with the app context injected
  app.use(
    '/trpc/*',
    trpcServer({
      router: appRouter,
      // @hono/trpc-server types createContext as Record<string, unknown>
      createContext: () => ctx as unknown as Record<string, unknown>,
    })
  );

  return app;
}
