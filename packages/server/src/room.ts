import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import type { Server } from 'socket.io';
import {
  MAX_PLAYERS,
  MIN_PLAYERS,
  REACTION_WINDOW_MS,
  SOCKET_EVENTS,
  TURN_TIMEOUT_MS,
  type GameAction,
  type GameEvent,
  type GameState,
  type GameUpdatePayload,
  type RoomStatePayload,
} from '@shellshock/shared';
import { applyAction, buildView, createGame, redactEventFor } from '@shellshock/engine';

const TURN_MS = Number(process.env.TURN_TIMEOUT_MS ?? TURN_TIMEOUT_MS);
const REACTION_MS = Number(process.env.REACTION_WINDOW_MS ?? REACTION_WINDOW_MS);

export interface RoomPlayer {
  id: string;
  name: string;
  socketId: string | null;
  sessionToken: string;
  rematchVote: boolean;
  joinedAt: number;
}

export type RoomStatus = 'lobby' | 'playing' | 'finished';

/**
 * One room = one lobby + one running game. The engine owns the rules; the
 * room owns timers, membership, redaction fan-out, and the rematch loop.
 */
export class Room {
  readonly code: string;
  hostId = '';
  status: RoomStatus = 'lobby';
  players = new Map<string, RoomPlayer>();
  game: GameState | null = null;
  seq = 0;
  deadline: number | null = null;
  lastActivity = Date.now();
  private timer: NodeJS.Timeout | null = null;

  constructor(
    code: string,
    private readonly io: Server,
  ) {
    this.code = code;
  }

  touch(): void {
    this.lastActivity = Date.now();
  }

  get connectedPlayers(): RoomPlayer[] {
    return [...this.players.values()].filter((p) => p.socketId !== null);
  }

  addPlayer(name: string, socketId: string): RoomPlayer | { error: string } {
    if (this.status !== 'lobby') return { error: 'game already in progress' };
    if (this.players.size >= MAX_PLAYERS) return { error: 'room is full' };
    const player: RoomPlayer = {
      id: randomUUID(),
      name,
      socketId,
      sessionToken: randomBytes(24).toString('hex'),
      rematchVote: false,
      joinedAt: Date.now(),
    };
    this.players.set(player.id, player);
    if (!this.hostId) this.hostId = player.id;
    this.touch();
    return player;
  }

  removePlayer(playerId: string): void {
    this.players.delete(playerId);
    if (this.hostId === playerId) {
      const next = [...this.players.values()].sort((a, b) => a.joinedAt - b.joinedAt)[0];
      this.hostId = next ? next.id : '';
    }
    this.touch();
  }

  findByToken(token: string): RoomPlayer | undefined {
    return [...this.players.values()].find((p) => p.sessionToken === token);
  }

  roomStateFor(playerId: string, includeToken = false): RoomStatePayload {
    const me = this.players.get(playerId);
    return {
      code: this.code,
      status: this.status,
      players: [...this.players.values()]
        .sort((a, b) => a.joinedAt - b.joinedAt)
        .map((p) => ({
          id: p.id,
          name: p.name,
          isHost: p.id === this.hostId,
          connected: p.socketId !== null,
          rematchVote: p.rematchVote,
        })),
      yourId: playerId,
      sessionToken: includeToken && me ? me.sessionToken : undefined,
    };
  }

  broadcastRoomState(): void {
    for (const p of this.players.values()) {
      if (p.socketId) {
        this.io.to(p.socketId).emit(SOCKET_EVENTS.roomState, this.roomStateFor(p.id));
      }
    }
  }

  startGame(): string | null {
    if (this.status === 'playing') return 'game already running';
    if (this.players.size < MIN_PLAYERS) return `need at least ${MIN_PLAYERS} players`;
    if (this.players.size > MAX_PLAYERS) return `at most ${MAX_PLAYERS} players`;

    const roster = [...this.players.values()].sort((a, b) => a.joinedAt - b.joinedAt);
    const { state, events } = createGame({
      players: roster.map((p) => ({ id: p.id, name: p.name })),
      seed: randomInt(0, 2 ** 31),
    });
    this.game = state;
    this.status = 'playing';
    for (const p of this.players.values()) p.rematchVote = false;
    this.touch();
    this.broadcastRoomState();
    this.afterEngineStep(events);
    return null;
  }

  /** Apply a player action through the engine and fan out the results. */
  act(action: GameAction): string | null {
    if (!this.game || this.status !== 'playing') return 'no game running';
    const result = applyAction(this.game, action);
    if (!result.ok) return result.error;
    this.touch();
    this.afterEngineStep(result.events);
    return null;
  }

  private afterEngineStep(events: GameEvent[]): void {
    if (!this.game) return;
    this.scheduleTimer();
    this.broadcastGame(events);
    if (this.game.phase === 'game_over') {
      this.status = 'finished';
      this.clearTimer();
      this.deadline = null;
      this.broadcastRoomState();
    }
  }

  private broadcastGame(events: GameEvent[]): void {
    if (!this.game) return;
    this.seq++;
    for (const p of this.players.values()) {
      if (!p.socketId) continue;
      const payload: GameUpdatePayload = {
        view: buildView(this.game, p.id),
        events: events.map((e) => redactEventFor(e, p.id, this.game as GameState)),
        deadline: this.deadline,
        seq: this.seq,
      };
      this.io.to(p.socketId).emit(SOCKET_EVENTS.gameUpdate, payload);
    }
  }

  /** Resend the current state to one player (reconnect). */
  resendTo(playerId: string): void {
    const p = this.players.get(playerId);
    if (!p || !p.socketId || !this.game) return;
    const payload: GameUpdatePayload = {
      view: buildView(this.game, p.id),
      events: [],
      deadline: this.deadline,
      seq: this.seq,
    };
    this.io.to(p.socketId).emit(SOCKET_EVENTS.gameUpdate, payload);
  }

  private scheduleTimer(): void {
    this.clearTimer();
    if (!this.game || this.game.phase === 'game_over') return;
    const ms = this.game.phase === 'reaction' ? REACTION_MS : TURN_MS;
    this.deadline = Date.now() + ms;
    this.timer = setTimeout(() => {
      if (!this.game || this.status !== 'playing') return;
      const action: GameAction =
        this.game.phase === 'reaction' ? { type: 'REACTION_TIMEOUT' } : { type: 'TURN_TIMEOUT' };
      const result = applyAction(this.game, action);
      if (result.ok) {
        this.afterEngineStep(result.events);
      }
    }, ms);
  }

  clearTimer(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  voteRematch(playerId: string): void {
    if (this.status !== 'finished') return;
    const p = this.players.get(playerId);
    if (!p) return;
    p.rematchVote = true;
    this.touch();
    const connected = this.connectedPlayers;
    const allVoted = connected.length >= MIN_PLAYERS && connected.every((q) => q.rematchVote);
    if (allVoted) {
      // Drop players who never came back, then relaunch instantly.
      for (const q of [...this.players.values()]) {
        if (q.socketId === null) this.removePlayer(q.id);
      }
      this.status = 'lobby';
      this.startGame();
    } else {
      this.broadcastRoomState();
    }
  }

  handleDisconnect(playerId: string): void {
    const p = this.players.get(playerId);
    if (!p) return;
    p.socketId = null;
    this.touch();
    if (this.status === 'lobby') {
      this.removePlayer(playerId);
    }
    this.broadcastRoomState();
  }

  get isAbandoned(): boolean {
    return this.connectedPlayers.length === 0;
  }

  dispose(): void {
    this.clearTimer();
  }
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // no I/O to avoid confusion

export function generateRoomCode(taken: (code: string) => boolean): string {
  for (let attempt = 0; attempt < 100; attempt++) {
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += CODE_ALPHABET[randomInt(0, CODE_ALPHABET.length)];
    }
    if (!taken(code)) return code;
  }
  throw new Error('could not allocate a room code');
}
