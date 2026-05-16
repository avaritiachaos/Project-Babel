export interface ITool {
  id: string;
  name: string;
  description: string;
  execute(params: unknown): Promise<unknown>;
}

export interface IToolCall {
  toolId: string;
  params: unknown;
}

export interface IToolResult {
  toolId: string;
  result: unknown;
  error?: string;
}