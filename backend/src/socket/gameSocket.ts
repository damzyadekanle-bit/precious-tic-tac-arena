import type { Server, Socket } from 'socket.io';
import { roomService } from '../services/roomService.js';
import { nextDrawing } from '../games/drawAndGuess.js';
import { blackjackMinimum, nextBlackjackHand } from '../games/blackjack.js';
import { nextPokerHand, pokerMinimum } from '../games/poker.js';
import { memoryMatch } from '../games/memoryMatch.js';
import { getGame } from '../games/registry.js';
import type { GameAction, GameType, MemoryLevel, Room } from '../types/game.js';

interface IdentityPayload {
  playerId: string;
  nickname: string;
  avatar: string;
}
interface CreateRoomPayload extends IdentityPayload {
  gameType?: GameType;
  memoryLevel?: MemoryLevel;
}
interface RoomPayload extends IdentityPayload {
  code: string;
  reconnectToken?: string;
}
interface VoiceSignalPayload {
  code: string;
  targetPlayerId: string;
  signal: unknown;
}
type Ack = (response: {
  ok: boolean;
  room?: ReturnType<typeof roomService.publicRoom>;
  reconnectToken?: string;
  error?: string;
}) => void;

function reply(callback: unknown, response: Parameters<Ack>[0]): void {
  if (typeof callback === 'function') (callback as Ack)(response);
}

function broadcastRoom(
  io: Server,
  room: NonNullable<ReturnType<typeof roomService.get>>,
  event = 'game-update',
) {
  for (const player of room.players) {
    if (player.connected)
      io.to(player.socketId).emit(event, roomService.publicRoom(room, player.seat));
  }
}

const drawRoundTimers = new WeakMap<Room, ReturnType<typeof setTimeout>>();

function clearDrawRoundTimer(room: Room) {
  clearTimeout(drawRoundTimers.get(room));
  drawRoundTimers.delete(room);
}

function scheduleDrawRoundExpiry(io: Server, room: Room) {
  if (room.game.type !== 'draw-and-guess' || !room.game.endsAt || drawRoundTimers.has(room)) return;

  const timer = setTimeout(
    () => {
      drawRoundTimers.delete(room);
      if (roomService.get(room.code) !== room || room.status !== 'playing') return;
      room.game = getGame(room.gameType).applyAction(room.game, -1, {
        type: 'expire-draw-round',
      });
      room.status = 'finished';
      room.scores.draws += 1;
      broadcastRoom(io, room, 'game-over');
    },
    Math.max(0, room.game.endsAt - Date.now()),
  );
  drawRoundTimers.set(room, timer);
}

const mismatchRevealMs = 1_200;

function scheduleMismatchHide(io: Server, room: Room) {
  const mismatch = room.game;
  if (mismatch.type !== 'memory-match' || !mismatch.pendingMismatch) return;

  setTimeout(() => {
    if (roomService.get(room.code) !== room || room.game !== mismatch) return;
    room.game = getGame(room.gameType).applyAction(mismatch, -1, { type: 'hide-mismatch' });
    broadcastRoom(io, room);
  }, mismatchRevealMs);
}

function scheduleRoomCleanup(room: Room) {
  setTimeout(() => {
    if (roomService.get(room.code) !== room) return;
    roomService.deleteIfAbandoned(room.code);
    if (!roomService.get(room.code)) clearDrawRoundTimer(room);
  }, 30_000);
}

function advanceDisconnectedCaller(room: NonNullable<ReturnType<typeof roomService.get>>) {
  if (room.game.type !== 'i-call-on' || room.game.phase !== 'ROUND_SETUP') return;
  const game = room.game;
  const caller = room.players.find((player) => player.seat === game.callerSeat);
  if (caller?.connected) return;
  const active = room.players.filter((player) => player.connected);
  if (active.length)
    game.callerSeat =
      active.find((player) => player.seat > game.callerSeat)?.seat ?? active[0].seat;
}

export function registerGameSocket(io: Server, socket: Socket) {
  socket.on('voice-signal', (payload: VoiceSignalPayload) => {
    const room = roomService.get(payload.code);
    if (!room || !payload.signal) return;
    const sender = room.players.find((player) => player.socketId === socket.id && player.connected);
    const target = room.players.find(
      (player) => player.id === payload.targetPlayerId && player.connected,
    );
    if (!sender || !target || sender.id === target.id) return;
    io.to(target.socketId).emit('voice-signal', {
      fromPlayerId: sender.id,
      signal: payload.signal,
    });
  });

  socket.on('create-room', (payload: CreateRoomPayload, callback) => {
    try {
      if (payload.memoryLevel !== undefined && ![1, 2, 3].includes(payload.memoryLevel))
        throw new Error('Choose a valid Memory Match level');
      const room = roomService.createRoom(
        {
          id: payload.playerId,
          socketId: socket.id,
          nickname: payload.nickname,
          avatar: payload.avatar,
        },
        payload.gameType ?? 'tic-tac-toe',
        payload.memoryLevel,
      );
      socket.join(room.code);
      reply(callback, {
        ok: true,
        room: roomService.publicRoom(room, 0),
        reconnectToken: room.players[0].reconnectToken,
      });
    } catch (error) {
      reply(callback, { ok: false, error: (error as Error).message });
    }
  });

  socket.on('join-room', (payload: RoomPayload, callback) => {
    try {
      const room = roomService.joinRoom(
        payload.code,
        {
          id: payload.playerId,
          socketId: socket.id,
          nickname: payload.nickname,
          avatar: payload.avatar,
        },
        payload.reconnectToken,
      );
      socket.join(room.code);
      scheduleDrawRoundExpiry(io, room);
      socket.to(room.code).emit('voice-peer-joined', { playerId: payload.playerId });
      broadcastRoom(io, room, 'player-joined');
      const player = room.players.find((candidate) => candidate.socketId === socket.id)!;
      reply(callback, {
        ok: true,
        room: roomService.publicRoom(room, player.seat),
        reconnectToken: player.reconnectToken,
      });
    } catch (error) {
      reply(callback, { ok: false, error: (error as Error).message });
    }
  });

  socket.on('game-action', ({ code, action }: { code: string; action: GameAction }, callback) => {
    try {
      const room = roomService.get(code);
      if (!room) throw new Error('Room not found');
      const player = room.players.find((p) => p.socketId === socket.id && p.connected);
      if (!player) throw new Error('Player not found');
      if (room.status !== 'playing' && room.gameType !== 'i-call-on')
        throw new Error('Game is not active');
      const adapter = getGame(room.gameType);
      if (
        room.gameType === 'i-call-on' &&
        action.type === 'start-game' &&
        room.players.filter((candidate) => candidate.connected).length < 2
      )
        throw new Error('At least 2 connected players are required');
      const previous = room.game;
      if (
        previous.type === 'draw-and-guess' &&
        previous.endsAt !== null &&
        Date.now() >= previous.endsAt
      )
        throw new Error('Time is up');
      room.game = adapter.applyAction(previous, player.seat, action, {
        playerCount: room.players.length,
        now: Date.now(),
      });
      if (room.gameType === 'i-call-on' && action.type === 'start-game') room.status = 'playing';
      const result = adapter.getResult(room.game);
      if (result.winner !== null) {
        clearDrawRoundTimer(room);
        if (result.winner === 'draw') room.scores.draws += 1;
        else room.scores.wins[result.winner] += 1;
        if (room.game.type === 'rock-paper-scissors') {
          room.game = {
            ...room.game,
            previous: { choices: room.game.choices, winner: result.winner },
            choices: [null, null],
            winner: null,
            round: room.game.round + 1,
          };
          broadcastRoom(io, room);
        } else {
          room.status = 'finished';
          broadcastRoom(io, room, 'game-over');
        }
      } else if (
        action.type === 'draw-strokes' &&
        previous.type === 'draw-and-guess' &&
        room.game.type === 'draw-and-guess'
      ) {
        io.to(room.code).emit('draw-strokes', {
          code: room.code,
          round: room.game.endsAt,
          offset: previous.strokes.length,
          strokes: room.game.strokes.slice(previous.strokes.length),
        });
      } else {
        broadcastRoom(io, room);
        scheduleMismatchHide(io, room);
      }
      if (
        room.gameType === 'i-call-on' &&
        action.type === 'start-round' &&
        room.game.type === 'i-call-on' &&
        room.game.endsAt
      ) {
        const expectedEnd = room.game.endsAt;
        setTimeout(
          () => {
            const current = roomService.get(room.code);
            if (
              !current ||
              current.game.type !== 'i-call-on' ||
              current.game.endsAt !== expectedEnd ||
              current.game.phase !== 'PLAYING'
            )
              return;
            current.game = adapter.applyAction(
              current.game,
              -1,
              { type: 'expire-round' },
              { playerCount: current.players.length, now: Date.now() },
            );
            broadcastRoom(io, current);
          },
          Math.max(0, expectedEnd - Date.now()),
        );
      }
      reply(callback, { ok: true });
    } catch (error) {
      reply(callback, { ok: false, error: (error as Error).message });
    }
  });

  socket.on('request-rematch', ({ code }, callback) => {
    try {
      const room = roomService.get(code);
      if (!room) throw new Error('Room not found');
      if (room.status !== 'finished')
        throw new Error('Rematches are only available after the game');
      const player = room.players.find((p) => p.socketId === socket.id && p.connected);
      if (!player) throw new Error('Player not found');
      if (
        room.game.type === 'blackjack' &&
        room.game.stacks.some((stack) => stack < blackjackMinimum)
      )
        throw new Error('A player is below the table minimum. Start a new room for fresh chips.');
      if (room.game.type === 'poker' && room.game.stacks.some((stack) => stack < pokerMinimum))
        throw new Error('A player cannot cover the big blind. Start a new room for fresh chips.');
      player.rematchRequested = true;
      broadcastRoom(io, room, 'rematch-requested');
      if (room.players.length === 2 && room.players.every((p) => p.rematchRequested)) {
        const rounds = room.scores.wins[0] + room.scores.wins[1] + room.scores.draws;
        const startingSeat = rounds % 2;
        if (room.game.type === 'memory-match') {
          room.game = memoryMatch.createInitialState(startingSeat, room.game.level);
        } else if (room.game.type === 'draw-and-guess') {
          room.game = nextDrawing(startingSeat, room.game);
        } else if (room.game.type === 'poker') {
          room.game = nextPokerHand(startingSeat, room.game.stacks);
        } else if (room.game.type === 'blackjack') {
          room.game = nextBlackjackHand(startingSeat, room.game.stacks);
        } else {
          room.game = getGame(room.gameType).createInitialState(startingSeat);
        }
        room.status = 'playing';
        if (room.game.type === 'draw-and-guess') room.game.endsAt = Date.now() + 60_000;
        room.players.forEach((p) => (p.rematchRequested = false));
        scheduleDrawRoundExpiry(io, room);
        broadcastRoom(io, room, 'accept-rematch');
      }
      reply(callback, { ok: true });
    } catch (error) {
      reply(callback, { ok: false, error: (error as Error).message });
    }
  });

  socket.on('leave-room', ({ code }) => {
    const room = roomService.get(code);
    if (!room) return;
    const player = room.players.find((p) => p.socketId === socket.id);
    if (!player) return;
    player.connected = false;
    player.rematchRequested = false;
    socket.leave(code);
    socket.to(code).emit('voice-peer-left', { playerId: player.id });
    advanceDisconnectedCaller(room);
    broadcastRoom(io, room, 'player-left');
    scheduleRoomCleanup(room);
  });

  socket.on('disconnect', () => {
    const room = roomService.removeSocket(socket.id);
    if (!room) return;
    const player = room.players.find((candidate) => candidate.socketId === socket.id);
    if (player) socket.to(room.code).emit('voice-peer-left', { playerId: player.id });
    advanceDisconnectedCaller(room);
    broadcastRoom(io, room, 'player-left');
    scheduleRoomCleanup(room);
  });
}
