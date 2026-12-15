declare module 'bun' {
  export interface ServerWebSocket<T = unknown> {
    data: T;
    send(data: string | ArrayBufferView | ArrayBuffer): number;
    close(code?: number, reason?: string): void;
  }
}

declare namespace Bun {
  interface BunFile extends Blob {
    exists(): Promise<boolean>;
  }

  interface Server<T = unknown> {
    port: number;
    upgrade(req: Request, options?: { data?: T }): boolean;
  }

  function file(path: string): BunFile;

  function serve<T = unknown>(options: {
    port?: number;
    fetch(req: Request, server: Server<T>): Response | Promise<Response | undefined> | undefined;
    websocket: {
      idleTimeout?: number;
      sendPings?: boolean;
      open?(ws: import('bun').ServerWebSocket<T>): void;
      message(ws: import('bun').ServerWebSocket<T>, message: string | Uint8Array): void;
      close?(ws: import('bun').ServerWebSocket<T>, code: number, reason: string): void;
    };
  }): Server<T>;
}
