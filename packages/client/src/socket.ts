import { io } from 'socket.io-client';
import {
  SOCKET_EVENTS,
  type ClientAction,
  type GameUpdatePayload,
  type RoomStatePayload,
} from '@shellshock/shared';
import { useStore } from './store';

// Explicit VITE_SERVER_URL wins; otherwise dev talks to the local server and
// production builds assume the server also serves the client (same origin).
const URL =
  (import.meta.env.VITE_SERVER_URL as string | undefined) ??
  (import.meta.env.DEV ? 'http://localhost:8080' : window.location.origin);

export interface AckRes {
  ok: boolean;
  error?: string;
  code?: string;
}

const SESSION_KEY = 'shellshock.session';

interface StoredSession {
  code: string;
  token: string;
}

function saveSession(code: string, token: string): void {
  localStorage.setItem(SESSION_KEY, JSON.stringify({ code, token } satisfies StoredSession));
}

function loadSession(): StoredSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as StoredSession) : null;
  } catch {
    return null;
  }
}

export function clearSession(): void {
  localStorage.removeItem(SESSION_KEY);
}

export const socket = io(URL, { transports: ['websocket', 'polling'] });

function emitAck(event: string, payload?: unknown): Promise<AckRes> {
  return new Promise((resolve) => {
    const cb = (res: AckRes): void => resolve(res);
    if (payload === undefined) socket.emit(event, cb);
    else socket.emit(event, payload, cb);
  });
}

socket.on('connect', () => {
  useStore.getState().setConnected(true);
  // Resume a session after refresh / reconnect.
  const session = loadSession();
  if (session && !useStore.getState().room) {
    void emitAck(SOCKET_EVENTS.reconnect, { code: session.code, sessionToken: session.token }).then((res) => {
      if (!res.ok) clearSession();
    });
  }
});

socket.on('disconnect', () => useStore.getState().setConnected(false));

socket.on(SOCKET_EVENTS.roomState, (r: RoomStatePayload) => {
  if (r.sessionToken) saveSession(r.code, r.sessionToken);
  useStore.getState().setRoom(r);
});

socket.on(SOCKET_EVENTS.gameUpdate, (u: GameUpdatePayload) => {
  useStore.getState().applyUpdate(u);
});

socket.on(SOCKET_EVENTS.gameError, (payload: { error?: string }) => {
  if (payload?.error) useStore.getState().setError(payload.error);
});

export const api = {
  createRoom: (name: string): Promise<AckRes> => emitAck(SOCKET_EVENTS.createRoom, { name }),
  joinRoom: (code: string, name: string): Promise<AckRes> => emitAck(SOCKET_EVENTS.joinRoom, { code, name }),
  start: (): Promise<AckRes> => emitAck(SOCKET_EVENTS.startGame),
  rematch: (): Promise<AckRes> => emitAck(SOCKET_EVENTS.rematchVote),
  action: async (a: ClientAction): Promise<AckRes> => {
    const res = await emitAck(SOCKET_EVENTS.action, a);
    if (!res.ok && res.error) useStore.getState().setError(res.error);
    return res;
  },
  leave: (): void => {
    socket.emit(SOCKET_EVENTS.leaveRoom);
    clearSession();
    useStore.getState().reset();
  },
};
