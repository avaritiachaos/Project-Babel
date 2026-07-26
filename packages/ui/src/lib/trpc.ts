import { createTRPCClient, httpBatchLink } from '@trpc/client';
import type { inferRouterOutputs } from '@trpc/server';
import type { AppRouter } from '@project-babel/server';

/**
 * Vanilla tRPC client. In dev, vite proxies /trpc to the server
 * (see vite.config.ts); in production put both behind one origin.
 */
export const trpc = createTRPCClient<AppRouter>({
  links: [httpBatchLink({ url: '/trpc' })],
});

export type RouterOutputs = inferRouterOutputs<AppRouter>;
export type Project = RouterOutputs['project']['list'][number];
export type Run = RouterOutputs['run']['get'];
export type RunStep = RouterOutputs['run']['steps'][number];
export type RunLogEntry = RouterOutputs['runLog']['list'][number];
export type ArtifactListItem = RouterOutputs['artifact']['listByProject'][number];
export type ArtifactVersion = RouterOutputs['artifact']['versions'][number];
export type PackManifest = RouterOutputs['pack']['list'][number];

/** Dates cross the wire as ISO strings (no transformer); format defensively. */
export function fmtDate(value: unknown): string {
  const date = new Date(value as string);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString();
}
