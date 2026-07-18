import { z } from 'zod';
import { ITEM_TYPES } from './constants';

/**
 * Wire protocol: zod schemas the server uses to validate every client
 * message before it touches the engine. The engine re-validates game
 * legality; these schemas only guarantee shape.
 */

export const zItemType = z.enum(ITEM_TYPES);
export const zPlayerName = z.string().trim().min(1).max(20);
export const zRoomCode = z
  .string()
  .trim()
  .length(4)
  .transform((s) => s.toUpperCase())
  .pipe(z.string().regex(/^[A-Z]{4}$/));

const zPlayerId = z.string().min(1).max(64);

/** Client -> server: in-game intent (server injects `actor`). */
export const zClientAction = z.discriminatedUnion('type', [
  z.object({ type: z.literal('SHOOT'), target: zPlayerId }),
  z.object({
    type: z.literal('PLAY_ITEM'),
    item: zItemType,
    target: zPlayerId.optional(),
    targets: z.tuple([zPlayerId, zPlayerId]).optional(),
  }),
  z.object({ type: z.literal('REACT_CANCEL') }),
  z.object({ type: z.literal('REACT_PASS') }),
  z.object({
    type: z.literal('PROPOSE_TRADE'),
    to: zPlayerId,
    offerItems: z.array(zItemType).max(6),
    offerTokens: z.number().int().min(0).max(10),
    requestItems: z.array(zItemType).max(6),
    requestTokens: z.number().int().min(0).max(10),
  }),
  z.object({ type: z.literal('RESPOND_TRADE'), accept: z.boolean() }),
  z.object({ type: z.literal('CANCEL_TRADE') }),
  z.object({ type: z.literal('REDEEM_GRUDGE'), item: zItemType }),
]);
export type ClientAction = z.infer<typeof zClientAction>;

export const zCreateRoom = z.object({ name: zPlayerName });
export const zJoinRoom = z.object({ code: zRoomCode, name: zPlayerName });
export const zReconnect = z.object({ code: zRoomCode, sessionToken: z.string().min(8).max(128) });

/** Socket.IO event names, single source of truth for client and server. */
export const SOCKET_EVENTS = {
  // client -> server
  createRoom: 'room:create',
  joinRoom: 'room:join',
  reconnect: 'room:reconnect',
  leaveRoom: 'room:leave',
  startGame: 'game:start',
  action: 'game:action',
  rematchVote: 'game:rematch',
  // server -> client
  roomState: 'room:state',
  gameUpdate: 'game:update',
  gameError: 'game:error',
  kicked: 'room:kicked',
} as const;

export interface LobbyPlayer {
  id: string;
  name: string;
  isHost: boolean;
  connected: boolean;
  rematchVote: boolean;
}

export interface RoomStatePayload {
  code: string;
  status: 'lobby' | 'playing' | 'finished';
  players: LobbyPlayer[];
  yourId: string;
  sessionToken?: string;
}

export interface GameUpdatePayload {
  /** Redacted view for this specific client. */
  view: unknown; // GameView — kept loose here to avoid circular import pain on clients
  /** Redacted events since the last update. */
  events: unknown[];
  /** Epoch ms when the current turn/reaction window times out (for UI countdowns). */
  deadline: number | null;
  seq: number;
}
