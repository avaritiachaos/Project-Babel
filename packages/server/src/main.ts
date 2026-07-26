import { serve } from '@hono/node-server';
import { ILLMAdapter } from '@project-babel/core';
import { AnthropicAdapter, DEFAULT_ANTHROPIC_MODEL, MockLLMAdapter } from '@project-babel/tool-layer';
import { createAppContext } from './bootstrap';
import { createServer } from './server';

async function main() {
  const provider = process.env.BABEL_LLM ?? (process.env.ANTHROPIC_API_KEY ? 'anthropic' : 'mock');
  const dbPath = process.env.BABEL_DB_PATH ?? './babel.db';

  let llm: ILLMAdapter;
  let model: string;
  if (provider === 'anthropic') {
    llm = new AnthropicAdapter();
    model = process.env.BABEL_MODEL ?? DEFAULT_ANTHROPIC_MODEL;
  } else {
    llm = new MockLLMAdapter();
    model = 'mock';
  }

  const ctx = await createAppContext({ dbPath, llm, engineConfig: { model } });

  const port = Number(process.env.PORT ?? 3000);
  serve({
    fetch: createServer(ctx).fetch,
    port,
  });

  console.log(`Project Babel server listening on http://localhost:${port}`);
  console.log(`  llm=${provider} model=${model} db=${dbPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
