import fs from 'node:fs';
import path from 'node:path';
import { GameHub } from './hub';
import { ServerClient, WsData } from './room';

const IS_PROD = process.argv.includes('--prod') || process.env.NODE_ENV === 'production';
const PORT = Number(process.env.PORT || (IS_PROD ? 3000 : 8080));
const DIST_DIR = path.resolve(process.cwd(), 'dist');

const hub = new GameHub();
const clients = new Map<string, ServerClient>();

async function serveStatic(pathname: string): Promise<Response> {
  if (!fs.existsSync(DIST_DIR)) {
    return new Response(
      'Noche de Purga Bun Server active. Run "bun run build" to serve dist/ or use Vite dev on :3000.',
      { status: 200 }
    );
  }

  const decoded = decodeURIComponent(pathname === '/' ? '/index.html' : pathname);
  const relPath = decoded.replace(/^\/+/, '');
  const resolved = path.resolve(DIST_DIR, relPath);

  // Prevent directory traversal outside dist/
  if (!resolved.startsWith(DIST_DIR + path.sep) && resolved !== DIST_DIR) {
    return new Response('Forbidden', { status: 403 });
  }

  const targetPath =
    fs.existsSync(resolved) && fs.statSync(resolved).isFile()
      ? resolved
      : path.join(DIST_DIR, 'index.html');

  const file = Bun.file(targetPath);
  if (!(await file.exists())) {
    return new Response('Not Found', { status: 404 });
  }

  const headers: Record<string, string> = {};
  if (pathname.startsWith('/assets/')) {
    headers['Cache-Control'] = 'public, max-age=31536000, immutable';
  } else if (
    targetPath.endsWith('index.html') ||
    targetPath.endsWith('sw.js') ||
    targetPath.endsWith('manifest.json')
  ) {
    headers['Cache-Control'] = 'no-cache';
  }

  return new Response(file, { headers });
}

const server = Bun.serve<WsData>({
  port: PORT,
  fetch(req, srv) {
    const url = new URL(req.url);
    if (url.pathname === '/health') {
      return Response.json(
        {
          status: 'ok',
          engine: 'bun-authoritative',
          mode: IS_PROD ? 'production' : 'dev-ws',
          rooms: hub.roomCount(),
        },
        {
          headers: { 'Access-Control-Allow-Origin': '*' },
        }
      );
    }

    if (url.pathname === '/ws') {
      const clientId = hub.nextClientId();
      if (srv.upgrade(req, { data: { clientId } })) {
        return undefined;
      }
      return new Response('WebSocket upgrade failed', { status: 400 });
    }

    if (IS_PROD || fs.existsSync(DIST_DIR)) {
      return serveStatic(url.pathname);
    }

    return new Response('Noche de Purga Bun Authoritative WS Server', { status: 200 });
  },
  websocket: {
    idleTimeout: 120,
    sendPings: true,
    open(ws) {
      const id = ws.data.clientId;
      clients.set(id, {
        id,
        name: 'Superviviente',
        skinId: 'survivor',
        ready: false,
        room: null,
        ws,
        player: null,
        sync: null,
        lastActivityAt: Date.now(),
        lastActX: 0,
        lastActY: 0,
        lastActFacing: 0,
        inactivityWarned: false,
        dead: false,
        escaped: false,
        paused: false,
        swingTimer: 0,
        swingDuration: 0.22,
        swingDir: 0,
        muzzleFlashTimer: 0,
      });
    },
    message(ws, message) {
      const client = clients.get(ws.data.clientId);
      if (!client) return;

      let env: { type: string; payload?: Record<string, unknown> };
      try {
        env = JSON.parse(typeof message === 'string' ? message : new TextDecoder().decode(message));
      } catch {
        return;
      }

      const p = env.payload ?? {};
      switch (env.type) {
        case 'ping':
          ws.send(JSON.stringify({ type: 'pong' }));
          break;
        case 'create_room':
          hub.createRoom(
            client,
            String(p.name ?? 'Superviviente'),
            String(p.skinId ?? 'survivor'),
            String(p.mapId ?? 'vecindario'),
            String(p.difficulty ?? 'dificil')
          );
          break;
        case 'join_room':
          hub.joinRoom(
            client,
            String(p.code ?? ''),
            String(p.name ?? 'Superviviente'),
            String(p.skinId ?? 'survivor')
          );
          break;
        case 'leave_room':
          client.room?.leave(client, 'left', true);
          break;
        case 'update_settings':
          client.room?.updateSettings(
            client,
            typeof p.mapId === 'string' ? p.mapId : undefined,
            typeof p.difficulty === 'string' ? p.difficulty : undefined
          );
          break;
        case 'set_ready':
          client.room?.setReady(client, Boolean(p.ready));
          break;
        case 'start_game':
          client.room?.startGame(client);
          break;
        case 'player_state':
          client.room?.handlePlayerState(client, p as never);
          break;
        case 'world_event':
          client.room?.handleWorldEvent(client, p as never);
          break;
      }
    },
    close(ws) {
      const client = clients.get(ws.data.clientId);
      if (!client) return;
      client.room?.leave(client, 'left', false);
      clients.delete(client.id);
    },
  },
});

console.log(
  `Noche de Purga — Bun Authoritative Server (${IS_PROD ? 'PROD dist/ + /ws' : 'DEV /ws'}) listening on :${server.port}`
);
