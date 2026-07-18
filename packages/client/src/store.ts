import { create } from 'zustand';
import {
  ITEM_DEFS,
  type GameEvent,
  type GameUpdatePayload,
  type GameView,
  type RoomStatePayload,
} from '@shellshock/shared';

export interface LogEntry {
  key: string;
  text: string;
}

interface AppState {
  connected: boolean;
  room: RoomStatePayload | null;
  view: GameView | null;
  deadline: number | null;
  log: LogEntry[];
  error: string | null;
  /** Redacted events from the most recent game:update, for animation drivers. */
  lastEvents: GameEvent[];
  /** Monotonic sequence number of the most recent game:update (0 = none yet). */
  lastSeq: number;
  /**
   * Presentation state: the newest view whose events have FINISHED animating.
   * Plaques/hearts/overlays render from this so results never appear before
   * the gunshot resolves; controls keep using the authoritative `view`.
   */
  displayView: GameView | null;
  displaySeq: number;
  /** True while the fx director is playing queued animations. Used to hold the
   *  game-over screen until the killing animation has actually finished. */
  directorBusy: boolean;
  setConnected: (c: boolean) => void;
  setRoom: (r: RoomStatePayload | null) => void;
  applyUpdate: (u: GameUpdatePayload) => void;
  /** Called by the fx director once a batch's animations are done (or skipped). */
  commitView: (view: GameView, seq: number) => void;
  setDirectorBusy: (b: boolean) => void;
  setError: (e: string | null) => void;
  reset: () => void;
}

export function humanize(e: GameEvent, name: (id: string) => string): string | null {
  switch (e.type) {
    case 'MAGAZINE_LOADED':
      return `— Magazine ${e.magazineNumber}: ${e.live} live / ${e.blank} blank loaded —`;
    case 'ITEMS_DEALT':
      return 'Items dealt.';
    case 'TURN_STARTED':
      return `${name(e.playerId)}'s turn.`;
    case 'SHOT_FIRED': {
      const self = e.targets.length === 1 && e.targets[0] === e.shooter;
      const t = self ? 'themself' : e.targets.map(name).join(' & ');
      return `${name(e.shooter)} fires at ${t}: ${e.shell.toUpperCase()}${e.flat ? ' (flat)' : ''}${
        e.doubleBarrel ? ' [double barrel]' : ''
      }`;
    }
    case 'LIFE_LOST':
      return `${name(e.playerId)} loses ${e.amount} life (${e.remaining} left).`;
    case 'PLAYER_ELIMINATED':
      return `☠ ${name(e.playerId)} is ELIMINATED.`;
    case 'GUN_PASSED':
      return e.reason === 'go_again' ? `${name(e.to)} keeps the gun.` : `The gun passes to ${name(e.to)}.`;
    case 'ITEM_PLAYED': {
      const target = e.target ? ` on ${name(e.target)}` : e.targets ? ` on ${e.targets.map(name).join(' & ')}` : '';
      return `${name(e.playerId)} plays ${ITEM_DEFS[e.item].name}${target}.`;
    }
    case 'REACTION_OPENED':
      return `…the table holds its breath…`;
    case 'ITEM_CANCELED':
      return `${name(e.canceledBy)} slams DON'T DO THAT — ${ITEM_DEFS[e.item].name} is canceled!`;
    case 'CHAMBER_PEEKED':
      return e.shell
        ? `You peek the chamber: ${e.shell.toUpperCase()}.`
        : `${name(e.playerId)} peeks at the chamber.`;
    case 'PHONE_PEEKED':
      return e.shell !== undefined && e.index !== undefined
        ? `The phone whispers: shell +${e.index} is ${e.shell.toUpperCase()}.`
        : `${name(e.playerId)} listens to the phone.`;
    case 'SHELL_EJECTED':
      return `${name(e.playerId)} ejects the chamber: it was ${e.shell.toUpperCase()}.`;
    case 'SHELL_SWAPPED':
      return `${name(e.playerId)} SWAPS the chambered shell!`;
    case 'HEALED':
      return `${name(e.playerId)} bandages up (${e.lives} lives).`;
    case 'HANDCUFFED':
      return `${name(e.by)} cuffs ${name(e.target)}.`;
    case 'TURN_SKIPPED':
      return `${name(e.playerId)} is cuffed — turn skipped.`;
    case 'SAW_ACTIVATED':
      return `${name(e.playerId)} racks the saw. Next live shot deals 2.`;
    case 'ITEM_STOLEN':
      return e.item
        ? `${name(e.by)} steals ${ITEM_DEFS[e.item].name} from ${name(e.from)}.`
        : `${name(e.by)} steals an item from ${name(e.from)}.`;
    case 'GRUDGE_MARKED':
      return `Grudge marked: ${name(e.from)} → ${name(e.to)}.`;
    case 'GRUDGE_BANKED':
      return `${name(e.playerId)} banks a grudge token (against ${name(e.against)}).`;
    case 'GRUDGE_REDEEMED':
      return `${name(e.playerId)} cashes in 4 grudge tokens for ${ITEM_DEFS[e.item].name}.`;
    case 'SHOT_BLOCKED':
      return `${name(e.playerId)}'s shield BLOCKS the shot!`;
    case 'FLAT_SHOT':
      return `${name(e.playerId)} takes the flat revenge shot at ${name(e.against)}.`;
    case 'TRADE_PROPOSED':
      return `${name(e.from)} proposes a trade to ${name(e.to)}.`;
    case 'TRADE_ACCEPTED':
      return `Trade completed: ${name(e.from)} ⇄ ${name(e.to)}.`;
    case 'TRADE_DECLINED':
      return `${name(e.to)} declines the trade.`;
    case 'TRADE_CANCELED':
      return `The trade is off.`;
    case 'GAME_OVER':
      return `★ ${name(e.winner)} WINS ★`;
    default:
      return null;
  }
}

export const useStore = create<AppState>((set, get) => ({
  connected: false,
  room: null,
  view: null,
  deadline: null,
  log: [],
  error: null,
  lastEvents: [],
  lastSeq: 0,
  displayView: null,
  displaySeq: 0,
  directorBusy: false,

  setConnected: (connected) => set({ connected }),
  setRoom: (room) => set({ room }),

  applyUpdate: (u) => {
    const view = u.view as GameView;
    const events = u.events as GameEvent[];
    const nameOf = (id: string): string => view.players.find((p) => p.id === id)?.name ?? '???';
    const fresh = events
      .map((e, i) => {
        const text = humanize(e, nameOf);
        return text ? { key: `${u.seq}:${i}`, text } : null;
      })
      .filter((x): x is LogEntry => x !== null);
    const prev = get().log;
    set({
      view,
      deadline: u.deadline,
      log: [...prev, ...fresh].slice(-120),
      lastEvents: events,
      lastSeq: u.seq,
    });
    // Nothing to animate (reconnect snapshots) — sync presentation now.
    if (events.length === 0) get().commitView(view, u.seq);
  },

  commitView: (view, seq) =>
    set((st) => (seq >= st.displaySeq ? { displayView: view, displaySeq: seq } : {})),

  setDirectorBusy: (directorBusy) => set({ directorBusy }),

  setError: (error) => set({ error }),
  reset: () =>
    set({
      room: null,
      view: null,
      deadline: null,
      log: [],
      error: null,
      lastEvents: [],
      lastSeq: 0,
      displayView: null,
      displaySeq: 0,
      directorBusy: false,
    }),
}));
