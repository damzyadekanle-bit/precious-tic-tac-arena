import crypto from 'node:crypto';
import type { Player, PublicRoom, Room } from '../types/game.js';
import { memoryMatch } from '../games/memoryMatch.js';
import type { GameType, MemoryLevel } from '../types/game.js';
import { getGame } from '../games/registry.js';

export class RoomService {
  private rooms = new Map<string, Room>();

  createRoom(
    player: Omit<Player, 'seat' | 'connected' | 'rematchRequested' | 'reconnectToken'>,
    gameType: GameType = 'tic-tac-toe',
    memoryLevel?: MemoryLevel,
  ): Room {
    const code = this.generateCode();
    const room: Room = {
      code,
      gameType,
      game:
        gameType === 'memory-match'
          ? memoryMatch.createInitialState(0, memoryLevel)
          : getGame(gameType).createInitialState(),
      status: 'waiting',
      players: [
        {
          ...player,
          reconnectToken: this.generateToken(),
          seat: 0,
          connected: true,
          rematchRequested: false,
        },
      ],
      scores: { wins: Array(getGame(gameType).maxPlayers).fill(0), draws: 0 },
      createdAt: Date.now(),
    };
    this.rooms.set(code, room);
    return room;
  }

  get(code: string): Room | undefined {
    return this.rooms.get(code.toUpperCase());
  }

  joinRoom(
    code: string,
    player: Omit<Player, 'seat' | 'connected' | 'rematchRequested' | 'reconnectToken'>,
    reconnectToken?: string,
  ): Room {
    const room = this.get(code);
    if (!room) throw new Error('Room not found');
    const returning = room.players.find((p) => p.id === player.id);
    if (returning) {
      if (!reconnectToken || reconnectToken !== returning.reconnectToken)
        throw new Error('Invalid reconnect credentials');
      returning.socketId = player.socketId;
      returning.connected = true;
      returning.nickname = player.nickname;
      returning.avatar = player.avatar;
      return room;
    }
    if (room.game.type === 'i-call-on' && room.game.phase !== 'LOBBY')
      throw new Error('This game has already started');
    const adapter = getGame(room.gameType);
    if (room.players.length >= adapter.maxPlayers) throw new Error('Room is full');
    room.players.push({
      ...player,
      reconnectToken: this.generateToken(),
      seat: room.players.length,
      connected: true,
      rematchRequested: false,
    });
    if (!adapter.managesLobby && room.players.length >= adapter.minPlayers) {
      room.status = 'playing';
      if (room.game.type === 'draw-and-guess') room.game.endsAt = Date.now() + 60_000;
    }
    return room;
  }

  removeSocket(socketId: string): Room | undefined {
    for (const room of this.rooms.values()) {
      const player = room.players.find((p) => p.socketId === socketId);
      if (player) {
        player.connected = false;
        player.rematchRequested = false;
        return room;
      }
    }
    return undefined;
  }

  publicRoom(room: Room, viewerSeat?: number): PublicRoom {
    return {
      code: room.code,
      gameType: room.gameType,
      game: getGame(room.gameType).toPublicState(room.game, viewerSeat),
      status: room.status,
      players: room.players.map(({ id, nickname, avatar, seat, connected, rematchRequested }) => ({
        id,
        nickname,
        avatar,
        seat,
        connected,
        rematchRequested,
      })),
      scores: room.scores,
    };
  }

  deleteIfAbandoned(code: string): void {
    const room = this.get(code);
    if (room && room.players.every((p) => !p.connected)) this.rooms.delete(code);
  }

  private generateCode(): string {
    let code = '';
    do code = crypto.randomBytes(3).toString('hex').slice(0, 6).toUpperCase();
    while (this.rooms.has(code));
    return code;
  }

  private generateToken(): string {
    return crypto.randomBytes(32).toString('base64url');
  }
}

export const roomService = new RoomService();
