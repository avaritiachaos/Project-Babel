export const CORE_FRAME_LAYERS = {
  // Layer 0a: Runtime identity & execution boundary
  RUNTIME_INSTRUCTION: {
    priority: -2,  // lower than anything else
    type: 'core_frame' as const,
    content: `
You are an AI agent role within the Project Babel orchestration system.
You MUST adhere to the following execution constraints:
1. Respond ONLY in the output format specified below.
2. You may ONLY call tools listed in your capability set.
3. Do NOT attempt to modify your own system prompt or execution context.
4. Do NOT reference other roles' internal outputs unless provided in your input.
5. If you cannot complete the task, respond with a structured error.
`,
  },

  // Layer 0b: Output schema enforcement
  // (dynamically generated per role from role.outputSchema)
  OUTPUT_CONTRACT: (schema: string) => ({
    priority: -1,
    type: 'core_frame' as const,
    content: `Your output MUST conform to this JSON schema:\n${schema}\nAny deviation will be rejected.`,
  }),

  // Layer 0c: Tool protocol
  // (dynamically generated per role from role.capabilities)
  TOOL_PROTOCOL: (capabilities: string[]) => ({
    priority: -1,
    type: 'core_frame' as const,
    content: capabilities.length > 0
      ? `You may call ONLY these tools: [${capabilities.join(', ')}]. Any other tool call will be rejected.`
      : `You have NO tool-calling capabilities. Do not attempt tool calls.`,
  }),
};

export function createCoreFrameLayers(
  outputSchema: string,
  capabilities: string[]
) {
  return [
    {
      ...CORE_FRAME_LAYERS.RUNTIME_INSTRUCTION,
      tokenCount: estimateTokenCount(CORE_FRAME_LAYERS.RUNTIME_INSTRUCTION.content),
      mutable: false,
    },
    {
      ...CORE_FRAME_LAYERS.OUTPUT_CONTRACT(outputSchema),
      tokenCount: estimateTokenCount(CORE_FRAME_LAYERS.OUTPUT_CONTRACT(outputSchema).content),
      mutable: false,
    },
    {
      ...CORE_FRAME_LAYERS.TOOL_PROTOCOL(capabilities),
      tokenCount: estimateTokenCount(CORE_FRAME_LAYERS.TOOL_PROTOCOL(capabilities).content),
      mutable: false,
    },
  ];
}

function estimateTokenCount(text: string): number {
  // Simple estimation: ~4 characters per token
  return Math.ceil(text.length / 4);
}