import type {
  ActionResult,
  GameEvent,
  GameState,
  ItemType,
  PlayerFull,
  PlayerId,
  ShellType,
} from '@shellshock/shared';
import { applyAction, createGame } from '../src';

export function makeGame(n: number, seed = 42): GameState {
  const players = Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}`, name: `Player ${i + 1}` }));
  return createGame({ players, seed }).state;
}

export interface RigOptions {
  shells?: ShellType[];
  turn?: PlayerId;
  /** Wipe every hand (initial deal randomness out of the way). */
  clearItems?: boolean;
  /** Explicit hands per player id. Implies nothing about others. */
  items?: Partial<Record<PlayerId, ItemType[]>>;
}

/** Force a known mid-game situation onto a freshly created state. */
export function rig(state: GameState, opts: RigOptions): void {
  if (opts.shells) {
    const live = opts.shells.filter((s) => s === 'live').length;
    state.shells = [...opts.shells];
    state.liveRemaining = live;
    state.blankRemaining = opts.shells.length - live;
    state.initialLive = live;
    state.initialBlank = opts.shells.length - live;
    state.publicLiveSpent = 0;
    state.publicBlankSpent = 0;
    state.shellCursor = 0;
    state.knownShells = [];
  }
  if (opts.turn) state.turnPlayer = opts.turn;
  if (opts.clearItems) {
    for (const p of state.players) p.items = [];
  }
  if (opts.items) {
    for (const [id, items] of Object.entries(opts.items)) {
      const p = state.players.find((q) => q.id === id);
      if (!p) throw new Error(`rig: unknown player ${id}`);
      p.items = [...(items as ItemType[])];
    }
  }
}

export function must(res: ActionResult): GameEvent[] {
  if (!res.ok) throw new Error(`expected ok action, got: ${res.error}`);
  return res.events;
}

export function mustFail(res: ActionResult): string {
  if (res.ok) throw new Error('expected action to fail, but it succeeded');
  return res.error;
}

export function getP(state: GameState, id: PlayerId): PlayerFull {
  const p = state.players.find((q) => q.id === id);
  if (!p) throw new Error(`no player ${id}`);
  return p;
}

export function shoot(state: GameState, actor: PlayerId, target: PlayerId): ActionResult {
  return applyAction(state, { type: 'SHOOT', actor, target });
}

export function play(
  state: GameState,
  actor: PlayerId,
  item: ItemType,
  target?: PlayerId,
  targets?: [PlayerId, PlayerId],
): ActionResult {
  return applyAction(state, { type: 'PLAY_ITEM', actor, item, target, targets });
}

export function eventTypes(events: GameEvent[]): string[] {
  return events.map((e) => e.type);
}
