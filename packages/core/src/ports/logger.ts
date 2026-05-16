export interface ILogger {
  debug(msg: string, meta?: Record<string, unknown>): void;
  info(msg: string, meta?: Record<string, unknown>): void;
  warn(msg: string, meta?: Record<string, unknown>): void;
  error(msg: string, meta?: Record<string, unknown>): void;
}

export class ConsoleLogger implements ILogger {
  debug(msg: string, meta?: Record<string, unknown>): void {
    console.debug(`[DEBUG] ${msg}`, meta ? JSON.stringify(meta) : '');
  }

  info(msg: string, meta?: Record<string, unknown>): void {
    console.info(`[INFO] ${msg}`, meta ? JSON.stringify(meta) : '');
  }

  warn(msg: string, meta?: Record<string, unknown>): void {
    console.warn(`[WARN] ${msg}`, meta ? JSON.stringify(meta) : '');
  }

  error(msg: string, meta?: Record<string, unknown>): void {
    console.error(`[ERROR] ${msg}`, meta ? JSON.stringify(meta) : '');
  }
}