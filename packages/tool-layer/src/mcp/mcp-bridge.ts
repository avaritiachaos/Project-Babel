import { ITool } from '../interfaces/tool';

export class MCPBridge {
  private tools: Map<string, ITool> = new Map();

  constructor() {}

  async registerTool(tool: ITool): Promise<void> {
    this.tools.set(tool.id, tool);
  }

  async executeTool(toolId: string, params: unknown): Promise<unknown> {
    const tool = this.tools.get(toolId);
    if (!tool) {
      throw new Error(`Tool "${toolId}" not found`);
    }
    return tool.execute(params);
  }

  listTools(): ITool[] {
    return Array.from(this.tools.values());
  }
}