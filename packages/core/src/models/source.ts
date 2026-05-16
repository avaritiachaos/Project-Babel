import { z } from 'zod';

export const SourceFormatEnum = z.enum([
  'plaintext', 'markdown', 'epub', 'pdf', 'json', 'custom'
]);

export const SourceSchema = z.object({
  id:        z.string().uuid(),
  projectId: z.string().uuid(),
  uri:       z.string(),            // file path or URL
  format:    SourceFormatEnum,
  metadata:  z.record(z.unknown()), // title, author, language, etc.
  createdAt: z.coerce.date(),
});

export type Source = z.infer<typeof SourceSchema>;

export const SourceChunkSchema = z.object({
  id:         z.string().uuid(),
  sourceId:   z.string().uuid(),
  seq:        z.number().int().nonnegative(),
  content:    z.string(),
  tokenCount: z.number().int(),
  metadata:   z.record(z.unknown()),  // chapter, section, page, etc.
});

export type SourceChunk = z.infer<typeof SourceChunkSchema>;
