import type { Server, Socket } from 'socket.io';
import {
  DISCONNECT_GRACE_MS,
  SOCKET_EVENTS,
  zClientAction,
  zCreateRoom,
  zJoinRoom,
  zReconnect,
  type GameAction,
} from '@shellshock/shared';
import { generateRoomCode, Room } from './room';

type Ack = (res: { ok: boolean; error?: string; code?: string }) => void;

function ack(cb: unknown, res: { ok: boolean; error?: string; code?: string }): void {
  if (typeof cb === 'function') (cb as Ack)(res);
}

interface SocketData {
  roomCode?: string;
  playerId?: string;
}

/**
 * Wires the whole multiplayer surface onto a Socket.IO server.
 * Every inbound payload is zod-validated before it touches a Room,
 * and every game intent gets its `actor` injected from the socket —
 * a client can never act as someone else.
 */
export function attachGameServer(io: Server): { rooms: Map<string, Room>; dispose: () => void } {
  const rooms = new Map<string, Room>();

  const gc = setInterval(() => {
    const now = Date.now();
    for (const [code, room] of rooms) {
      if (room.isAbandoned && now - room.lastActivity > DISCONNECT_GRACE_MS * 5) {
        room.dispose();
        rooms.delete(code);
      }
    }
  }, 60_000);
  gc.unref?.();

  io.on('connection', (socket: Socket) => {
    const data = socket.data as SocketData;

    const currentRoom = (): Room | null => (data.roomCode ? (rooms.get(data.roomCode) ?? null) : null);

    socket.on(SOCKET_EVENTS.createRoom, (raw: unknown, cb?: unknown) => {
      const parsed = zCreateRoom.safeParse(raw);
      if (!parsed.success) return ack(cb, { ok: false, error: 'invalid name' });
      const code = generateRoomCode((c) => rooms.has(c));
      const room = new Room(code, io);
      rooms.set(code, room);
      const player = room.addPlayer(parsed.data.name, socket.id);
      if ('error' in player) return ack(cb, { ok: false, error: player.error });
      data.roomCode = code;
      data.playerId = player.id;
      void socket.join(code);
      ack(cb, { ok: true, code });
      socket.emit(SOCKET_EVENTS.roomState, room.roomStateFor(player.id, true));
      room.broadcastRoomState();
    });

    socket.on(SOCKET_EVENTS.joinRoom, (raw: unknown, cb?: unknown) => {
      const parsed = zJoinRoom.safeParse(raw);
      if (!parsed.success) return ack(cb, { ok: false, error: 'invalid room code or name' });
      const room = rooms.get(parsed.data.code);
      if (!room) return ack(cb, { ok: false, error: 'room not found' });
      const player = room.addPlayer(parsed.data.name, socket.id);
      if ('error' in player) return ack(cb, { ok: false, error: player.error });
      data.roomCode = room.code;
      data.playerId = player.id;
      void socket.join(room.code);
      ack(cb, { ok: true, code: room.code });
      socket.emit(SOCKET_EVENTS.roomState, room.roomStateFor(player.id, true));
      room.broadcastRoomState();
    });

    socket.on(SOCKET_EVENTS.reconnect, (raw: unknown, cb?: unknown) => {
      const parsed = zReconnect.safeParse(raw);
      if (!parsed.success) return ack(cb, { ok: false, error: 'invalid reconnect payload' });
      const room = rooms.get(parsed.data.code);
      if (!room) return ack(cb, { ok: false, error: 'room not found' });
      const player = room.findByToken(parsed.data.sessionToken);
      if (!player) return ack(cb, { ok: false, error: 'unknown session' });
      player.socketId = socket.id;
      data.roomCode = room.code;
      data.playerId = player.id;
      void socket.join(room.code);
      room.touch();
      ack(cb, { ok: true, code: room.code });
      socket.emit(SOCKET_EVENTS.roomState, room.roomStateFor(player.id, true));
      room.broadcastRoomState();
      room.resendTo(player.id);
    });

    socket.on(SOCKET_EVENTS.startGame, (cb?: unknown) => {
      const room = currentRoom();
      if (!room || !data.playerId) return ack(cb, { ok: false, error: 'not in a room' });
      if (data.playerId !== room.hostId) return ack(cb, { ok: false, error: 'only the host can start' });
      const error = room.startGame();
      ack(cb, error ? { ok: false, error } : { ok: true });
      if (error) socket.emit(SOCKET_EVENTS.gameError, { error });
    });

    socket.on(SOCKET_EVENTS.action, (raw: unknown, cb?: unknown) => {
      const room = currentRoom();
      if (!room || !data.playerId) return ack(cb, { ok: false, error: 'not in a room' });
      const parsed = zClientAction.safeParse(raw);
      if (!parsed.success) return ack(cb, { ok: false, error: 'malformed action' });
      const action = { ...parsed.data, actor: data.playerId } as GameAction;
      const error = room.act(action);
      ack(cb, error ? { ok: false, error } : { ok: true });
      if (error) socket.emit(SOCKET_EVENTS.gameError, { error });
    });

    socket.on(SOCKET_EVENTS.rematchVote, (cb?: unknown) => {
      const room = currentRoom();
      if (!room || !data.playerId) return ack(cb, { ok: false, error: 'not in a room' });
      room.voteRematch(data.playerId);
      ack(cb, { ok: true });
    });

    socket.on(SOCKET_EVENTS.leaveRoom, () => {
      const room = currentRoom();
      if (room && data.playerId) {
        room.handleDisconnect(data.playerId);
        void socket.leave(room.code);
      }
      data.roomCode = undefined;
      data.playerId = undefined;
    });

    socket.on('disconnect', () => {
      const room = currentRoom();
      if (room && data.playerId) {
        room.handleDisconnect(data.playerId);
      }
    });
  });

  return {
    rooms,
    dispose: () => clearInterval(gc),
  };
}
