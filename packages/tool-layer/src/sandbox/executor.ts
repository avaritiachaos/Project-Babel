import { ITool, IToolCall, IToolResult } from '../interfaces/tool';
import { ILogger } from '@project-babel/core';

export class ToolExecutor {
  private tools: Map<string, ITool> = new Map();

  constructor(private logger: ILogger) {}

  registerTool(tool: ITool): void {
    this.tools.set(tool.id, tool);
    this.logger.info('Tool registered', { toolId: tool.id });
  }

  async execute(call: IToolCall): Promise<IToolResult> {
    const tool = this.tools.get(call.toolId);
    if (!tool) {
      this.logger.error('Tool not found', { toolId: call.toolId });
      return {
        toolId: call.toolId,
        result: null,
        error: `Tool "${call.toolId}" not found`,
      };
    }

    try {
      this.logger.debug('Executing tool', { toolId: call.toolId, params: call.params });
      const result = await tool.execute(call.params);
      this.logger.debug('Tool executed successfully', { toolId: call.toolId });
      return {
        toolId: call.toolId,
        result,
      };
    } catch (error) {
      this.logger.error('Tool execution failed', { toolId: call.toolId, error });
      return {
        toolId: call.toolId,
        result: null,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  async executeAll(calls: IToolCall[]): Promise<IToolResult[]> {
    return Promise.all(calls.map(call => this.execute(call)));
  }

  listTools(): ITool[] {
    return Array.from(this.tools.values());
  }
}