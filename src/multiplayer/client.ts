import { DifficultyLevel, MapId } from '../game/types';
import {
  ErrorPayload,
  GameStartedPayload,
  InactivityWarningPayload,
  KickedPayload,
  PlayerDamagedPayload,
  PlayerDiedPayload,
  PlayerLeftPayload,
  RemotePlayerSync,
  RoomStatePayload,
  WorldEventPayload,
  WorldSnapshotPayload,
} from './protocol';

export interface MultiplayerClientHandlers {
  onConnectionChange?: (connected: boolean) => void;
  onRoomState?: (state: RoomStatePayload) => void;
  onGameStarted?: (payload: GameStartedPayload) => void;
  onRemotePlayerState?: (fromId: string, state: RemotePlayerSync) => void;
  onRemotePlayerLeft?: (fromId: string, name: string, reason?: 'left' | 'inactivity') => void;
  onPlayerDied?: (payload: PlayerDiedPayload) => void;
  onTeamWiped?: (cause: string) => void;
  onInactivityWarning?: (payload: InactivityWarningPayload) => void;
  onKicked?: (payload: KickedPayload) => void;
  onWorldSnapshot?: (fromId: string, snapshot: WorldSnapshotPayload) => void;
  onWorldEvent?: (fromId: string, event: WorldEventPayload) => void;
  onPlayerDamaged?: (payload: PlayerDamagedPayload) => void;
  onError?: (err: ErrorPayload) => void;
}

export function resolveDefaultWsUrl(): string {
  if (typeof window === 'undefined') return 'ws://localhost:8080/ws';
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  // Uses Vite /ws proxy so both localhost and Cloudflare Tunnels work without a second port
  return `${proto}//${window.location.host}/ws`;
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private handlers: MultiplayerClientHandlers;
  private url: string;
  private connected = false;
  private pingTimer: ReturnType<typeof setInterval> | null = null;

  constructor(handlers: MultiplayerClientHandlers, customUrl?: string) {
    this.handlers = handlers;
    this.url = customUrl ?? resolveDefaultWsUrl();
  }

  public isConnected(): boolean {
    return this.connected && this.ws?.readyState === WebSocket.OPEN;
  }

  public connect(): Promise<void> {
    if (this.isConnected()) return Promise.resolve();

    return new Promise((resolve, reject) => {
      try {
        const ws = new WebSocket(this.url);
        this.ws = ws;

        let settled = false;
        ws.onopen = () => {
          this.connected = true;
          this.startKeepalive();
          this.handlers.onConnectionChange?.(true);
          if (!settled) {
            settled = true;
            resolve();
          }
        };

        ws.onerror = () => {
          if (!settled) {
            settled = true;
            reject(new Error('No se pudo conectar al servidor'));
          }
        };

        ws.onclose = () => {
          this.stopKeepalive();
          this.connected = false;
          this.handlers.onConnectionChange?.(false);
        };

        ws.onmessage = (ev) => {
          try {
            const msg = JSON.parse(String(ev.data)) as {
              type: string;
              fromId?: string;
              payload?: unknown;
            };
            this.handleIncoming(msg);
          } catch {
            // Ignore malformed packets
          }
        };
      } catch (err) {
        reject(err);
      }
    });
  }

  private startKeepalive(): void {
    this.stopKeepalive();
    this.pingTimer = setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.send('ping');
      }
    }, 10000);
  }

  private stopKeepalive(): void {
    if (this.pingTimer !== null) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  public disconnect(): void {
    this.stopKeepalive();
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore
      }
      this.ws = null;
    }
    this.connected = false;
    this.handlers.onConnectionChange?.(false);
  }

  private send(type: string, payload?: unknown): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify(payload !== undefined ? { type, payload } : { type }));
  }

  public createRoom(name: string, skinId: string, mapId: MapId, difficulty: DifficultyLevel): void {
    this.send('create_room', { name, skinId, mapId, difficulty });
  }

  public joinRoom(code: string, name: string, skinId: string): void {
    this.send('join_room', { code: code.trim().toUpperCase(), name, skinId });
  }

  public leaveRoom(): void {
    this.send('leave_room');
  }

  public updateSettings(mapId: MapId, difficulty: DifficultyLevel): void {
    this.send('update_settings', { mapId, difficulty });
  }

  public setReady(ready: boolean): void {
    this.send('set_ready', { ready });
  }

  public startGame(): void {
    this.send('start_game');
  }

  public sendPlayerState(state: RemotePlayerSync): void {
    this.send('player_state', state);
  }

  public sendWorldSnapshot(snapshot: WorldSnapshotPayload): void {
    this.send('world_snapshot', snapshot);
  }

  public sendWorldEvent(event: WorldEventPayload): void {
    this.send('world_event', event);
  }

  private handleIncoming(msg: { type: string; fromId?: string; payload?: unknown }): void {
    switch (msg.type) {
      case 'room_state':
        this.handlers.onRoomState?.(msg.payload as RoomStatePayload);
        break;
      case 'game_started':
        this.handlers.onGameStarted?.(msg.payload as GameStartedPayload);
        break;
      case 'player_state':
        if (msg.fromId && msg.payload) {
          this.handlers.onRemotePlayerState?.(msg.fromId, msg.payload as RemotePlayerSync);
        }
        break;
      case 'player_left':
        if (msg.fromId) {
          const leftPayload = msg.payload as PlayerLeftPayload | undefined;
          const leftName = leftPayload?.name ?? 'Un jugador';
          this.handlers.onRemotePlayerLeft?.(msg.fromId, leftName, leftPayload?.reason);
        }
        break;
      case 'player_died':
        if (msg.payload) {
          this.handlers.onPlayerDied?.(msg.payload as PlayerDiedPayload);
        }
        break;
      case 'team_wiped': {
        const cause = (msg.payload as { cause?: string } | undefined)?.cause ?? 'Equipo eliminado';
        this.handlers.onTeamWiped?.(cause);
        break;
      }
      case 'inactivity_warning':
        if (msg.payload) {
          this.handlers.onInactivityWarning?.(msg.payload as InactivityWarningPayload);
        }
        break;
      case 'kicked':
        if (msg.payload) {
          this.handlers.onKicked?.(msg.payload as KickedPayload);
        }
        break;
      case 'world_snapshot':
        if (msg.fromId && msg.payload) {
          this.handlers.onWorldSnapshot?.(msg.fromId, msg.payload as WorldSnapshotPayload);
        }
        break;
      case 'world_event':
        if (msg.fromId && msg.payload) {
          this.handlers.onWorldEvent?.(msg.fromId, msg.payload as WorldEventPayload);
        }
        break;
      case 'player_damaged':
        if (msg.payload) {
          this.handlers.onPlayerDamaged?.(msg.payload as PlayerDamagedPayload);
        }
        break;
      case 'error':
        this.handlers.onError?.(msg.payload as ErrorPayload);
        break;
    }
  }
}
