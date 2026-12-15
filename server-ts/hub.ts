import { AuthoritativeRoom, ServerClient } from './room';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateRoomCode(len = 4): string {
  let out = '';
  for (let i = 0; i < len; i++) {
    out += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return out;
}

export class GameHub {
  private rooms = new Map<string, AuthoritativeRoom>();
  private seq = 0;

  public nextClientId(): string {
    this.seq += 1;
    return `p${this.seq}`;
  }

  public roomCount(): number {
    return this.rooms.size;
  }

  public createRoom(
    client: ServerClient,
    name: string,
    skinId: string,
    mapId: string,
    difficulty: string
  ): void {
    if (client.room) {
      client.room.leave(client);
    }

    let code = '';
    for (let i = 0; i < 20; i++) {
      const candidate = generateRoomCode(4);
      if (!this.rooms.has(candidate)) {
        code = candidate;
        break;
      }
    }
    if (!code) code = generateRoomCode(6);

    const room = new AuthoritativeRoom(code, mapId, difficulty, (emptyCode) => {
      this.rooms.delete(emptyCode);
    });
    this.rooms.set(code, room);
    room.join(client, name, skinId);
  }

  public joinRoom(client: ServerClient, code: string, name: string, skinId: string): void {
    const normalized = (code || '').trim().toUpperCase();
    const room = this.rooms.get(normalized);
    if (!room) {
      try {
        client.ws.send(
          JSON.stringify({
            type: 'error',
            payload: { code: 'room_not_found', message: 'No existe una sala con ese código' },
          })
        );
      } catch {
        // Ignore
      }
      return;
    }

    if (room.started) {
      try {
        client.ws.send(
          JSON.stringify({
            type: 'error',
            payload: {
              code: 'room_started',
              message: 'La partida ya comenzó. Esta sala está cerrada y no admite nuevos jugadores.',
            },
          })
        );
      } catch {
        // Ignore
      }
      return;
    }

    if (client.room && client.room !== room) {
      client.room.leave(client);
    }

    room.join(client, name, skinId);
  }
}
