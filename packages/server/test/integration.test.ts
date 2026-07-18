import { createServer, type Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Server } from 'socket.io';
import { io as clientIo, type Socket as ClientSocket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  SOCKET_EVENTS,
  type GameUpdatePayload,
  type GameView,
  type RoomStatePayload,
} from '@shellshock/shared';
import { attachGameServer } from '../src/server';

interface AckRes {
  ok: boolean;
  error?: string;
  code?: string;
}

let httpServer: HttpServer;
let io: Server;
let dispose: () => void;
let url = '';

function connect(): ClientSocket {
  return clientIo(url, { transports: ['websocket'], forceNew: true });
}

function emitAck(sock: ClientSocket, event: string, payload?: unknown): Promise<AckRes> {
  return new Promise((resolve) => {
    if (payload === undefined) sock.emit(event, (res: AckRes) => resolve(res));
    else sock.emit(event, payload, (res: AckRes) => resolve(res));
  });
}

function nextEvent<T>(sock: ClientSocket, event: string): Promise<T> {
  return new Promise((resolve) => sock.once(event, (data: T) => resolve(data)));
}

class TrackedClient {
  sock: ClientSocket;
  id = '';
  token = '';
  latestRoom: RoomStatePayload | null = null;
  latestUpdate: GameUpdatePayload | null = null;

  constructor() {
    this.sock = connect();
    this.sock.on(SOCKET_EVENTS.roomState, (r: RoomStatePayload) => {
      this.latestRoom = r;
      this.id = r.yourId;
      if (r.sessionToken) this.token = r.sessionToken;
    });
    this.sock.on(SOCKET_EVENTS.gameUpdate, (u: GameUpdatePayload) => {
      this.latestUpdate = u;
    });
  }

  get view(): GameView {
    if (!this.latestUpdate) throw new Error('no game update yet');
    return this.latestUpdate.view as GameView;
  }
}

beforeAll(async () => {
  httpServer = createServer();
  io = new Server(httpServer, { cors: { origin: true } });
  const attached = attachGameServer(io);
  dispose = attached.dispose;
  await new Promise<void>((resolve) => httpServer.listen(0, resolve));
  const address = httpServer.address() as AddressInfo;
  url = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  dispose();
  io.close();
  await new Promise<void>((resolve) => httpServer.close(() => resolve()));
});

describe('full multiplayer flow over real sockets', () => {
  it('create -> join -> play to game over -> rematch -> reconnect', async () => {
    const a = new TrackedClient();
    const b = new TrackedClient();

    // --- lobby ---
    const created = await emitAck(a.sock, SOCKET_EVENTS.createRoom, { name: 'Alice' });
    expect(created.ok).toBe(true);
    const code = created.code as string;
    expect(code).toMatch(/^[A-Z]{4}$/);

    const joined = await emitAck(b.sock, SOCKET_EVENTS.joinRoom, { code, name: 'Bob' });
    expect(joined.ok).toBe(true);

    // both got room state with ids + tokens
    await new Promise((r) => setTimeout(r, 50));
    expect(a.id).toBeTruthy();
    expect(b.id).toBeTruthy();
    expect(a.token).toBeTruthy();
    expect(b.token).toBeTruthy();

    // non-host cannot start
    const denied = await emitAck(b.sock, SOCKET_EVENTS.startGame);
    expect(denied.ok).toBe(false);

    // --- start ---
    const started = await emitAck(a.sock, SOCKET_EVENTS.startGame);
    expect(started.ok).toBe(true);
    await new Promise((r) => setTimeout(r, 50));
    expect(a.view.phase).toBe('turn');
    expect(b.view.phase).toBe('turn');

    // hidden info never crosses the wire for living players
    expect(a.view.spectator).toBeNull();
    expect(JSON.stringify(a.latestUpdate)).not.toContain('shellOrder');

    // acting out of turn is rejected
    const wrongActor = a.view.turnPlayer === a.id ? b : a;
    const rejected = await emitAck(wrongActor.sock, SOCKET_EVENTS.action, {
      type: 'SHOOT',
      target: wrongActor.id,
    });
    expect(rejected.ok).toBe(false);

    // --- play: self-shots until game over ---
    // Wait for BOTH sockets' broadcasts each step: asserting on b.view below
    // with only A's update awaited is a race (B's last update may be in flight).
    for (let step = 0; step < 200 && a.view.phase !== 'game_over'; step++) {
      const actor = a.view.turnPlayer === a.id ? a : b;
      const waitA = nextEvent<GameUpdatePayload>(a.sock, SOCKET_EVENTS.gameUpdate);
      const waitB = nextEvent<GameUpdatePayload>(b.sock, SOCKET_EVENTS.gameUpdate);
      const res = await emitAck(actor.sock, SOCKET_EVENTS.action, { type: 'SHOOT', target: actor.id });
      expect(res.ok).toBe(true);
      await Promise.all([waitA, waitB]);
    }
    expect(a.view.phase).toBe('game_over');
    expect(a.view.winner).toBeTruthy();
    expect(b.view.phase).toBe('game_over');
    expect(a.view.winner).toBe(b.view.winner);

    // game over reveals everything (spectator view for all)
    expect(a.view.spectator).not.toBeNull();

    // --- rematch: both vote, game restarts in the same room ---
    const waitNewGameA = nextEvent<GameUpdatePayload>(a.sock, SOCKET_EVENTS.gameUpdate);
    await emitAck(a.sock, SOCKET_EVENTS.rematchVote);
    await emitAck(b.sock, SOCKET_EVENTS.rematchVote);
    const fresh = await waitNewGameA;
    const freshView = fresh.view as GameView;
    expect(freshView.phase).toBe('turn');
    expect(freshView.players.every((p) => p.lives === p.maxLives)).toBe(true);

    // --- reconnect: B drops and comes back with the session token ---
    b.sock.disconnect();
    await new Promise((r) => setTimeout(r, 50));

    const b2 = new TrackedClient();
    await new Promise<void>((resolve) => b2.sock.on('connect', () => resolve()));
    const reconnected = await emitAck(b2.sock, SOCKET_EVENTS.reconnect, {
      code,
      sessionToken: b.token,
    });
    expect(reconnected.ok).toBe(true);
    await new Promise((r) => setTimeout(r, 50));
    expect(b2.id).toBe(b.id);
    expect(b2.latestUpdate).not.toBeNull();
    expect((b2.latestUpdate as GameUpdatePayload).seq).toBeGreaterThan(0);

    // reconnecting with a bad token fails
    const badToken = await emitAck(connect(), SOCKET_EVENTS.reconnect, {
      code,
      sessionToken: 'x'.repeat(48),
    });
    expect(badToken.ok).toBe(false);

    a.sock.disconnect();
    b2.sock.disconnect();
  });

  it('rejects joining a full or running room and malformed payloads', async () => {
    const host = new TrackedClient();
    const created = await emitAck(host.sock, SOCKET_EVENTS.createRoom, { name: 'Host' });
    const code = created.code as string;

    const guests: TrackedClient[] = [];
    for (let i = 0; i < 4; i++) {
      const g = new TrackedClient();
      const res = await emitAck(g.sock, SOCKET_EVENTS.joinRoom, { code, name: `G${i}` });
      expect(res.ok).toBe(true);
      guests.push(g);
    }

    // 6th player: full
    const extra = new TrackedClient();
    const full = await emitAck(extra.sock, SOCKET_EVENTS.joinRoom, { code, name: 'Extra' });
    expect(full.ok).toBe(false);
    expect(full.error).toMatch(/full/);

    // malformed payloads never crash the server
    const bad1 = await emitAck(extra.sock, SOCKET_EVENTS.joinRoom, { code: 'toolongcode', name: '' });
    expect(bad1.ok).toBe(false);
    const bad2 = await emitAck(extra.sock, SOCKET_EVENTS.action, { type: 'NOT_A_THING' });
    expect(bad2.ok).toBe(false);

    // start with 5, then joining mid-game is rejected
    await emitAck(host.sock, SOCKET_EVENTS.startGame);
    const late = new TrackedClient();
    const mid = await emitAck(late.sock, SOCKET_EVENTS.joinRoom, { code, name: 'Late' });
    expect(mid.ok).toBe(false);
    expect(mid.error).toMatch(/in progress/);

    host.sock.disconnect();
    for (const g of guests) g.sock.disconnect();
    extra.sock.disconnect();
    late.sock.disconnect();
  });
});
