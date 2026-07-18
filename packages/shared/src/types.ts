export type PlayerId = string;
export type ShellType = 'live' | 'blank';
export type ItemTier = 'common' | 'uncommon' | 'rare';

export type ItemType =
  | 'magnifying_glass'
  | 'bandage'
  | 'ejector'
  | 'handcuffs'
  | 'saw'
  | 'steal'
  | 'phone'
  | 'shell_swap'
  | 'double_barrel'
  | 'dont_do_that';

/**
 * Reload happens atomically inside the reducer, so the only phases that
 * wait on player input are 'turn' and 'reaction'.
 */
export type Phase = 'turn' | 'reaction' | 'game_over';

export interface PlayerFull {
  id: PlayerId;
  name: string;
  seat: number;
  lives: number;
  maxLives: number;
  eliminated: boolean;
  /** Will skip their next turn (cleared when the skip happens). */
  handcuffed: boolean;
  grudgeTokens: number;
  /** Blocks the next shot aimed at them by another player. Public. */
  shieldActive: boolean;
  items: ItemType[];
  /** Flat-shot penalty: how many upcoming reload draws to skip. */
  skipNextDraws: number;
}

/** A shell identity privately known to one viewer (absolute index within the current magazine). */
export interface KnownShellRecord {
  viewer: PlayerId;
  index: number;
  shell: ShellType;
}

/** Active revenge mark for the current magazine: `from` shot at `to`. */
export interface GrudgeMark {
  from: PlayerId;
  to: PlayerId;
}

export interface PendingPlay {
  actor: PlayerId;
  item: ItemType;
  target?: PlayerId;
  targets?: [PlayerId, PlayerId];
  /** DDT holders who explicitly passed on cancelling. */
  passed: PlayerId[];
}

export interface PendingTrade {
  from: PlayerId;
  to: PlayerId;
  offerItems: ItemType[];
  offerTokens: number;
  /** Requested item TYPES — accepting fails if the target doesn't hold them all. */
  requestItems: ItemType[];
  requestTokens: number;
}

export interface GameState {
  phase: Phase;
  playerCount: 2 | 3 | 4 | 5;
  players: PlayerFull[];
  /** Whoever holds the gun; it is always their turn during 'turn' phase. */
  turnPlayer: PlayerId;
  /** Remaining shells; index 0 is the chamber. Hidden from clients. */
  shells: ShellType[];
  magazineNumber: number;
  liveRemaining: number;
  blankRemaining: number;
  initialLive: number;
  initialBlank: number;
  /**
   * Shells publicly seen leaving the gun (fired or ejected), by identity.
   * The client odds readout derives from these instead of the true
   * remaining counts so a Shell Swap doesn't leak the chamber to everyone.
   */
  publicLiveSpent: number;
  publicBlankSpent: number;
  /** Absolute index of the chamber since this magazine was loaded. */
  shellCursor: number;
  knownShells: KnownShellRecord[];
  grudgeMarks: GrudgeMark[];
  sawActiveFor: PlayerId | null;
  lastHandcuffTarget: PlayerId | null;
  pendingPlay: PendingPlay | null;
  pendingTrade: PendingTrade | null;
  tradeCompletedThisTurn: boolean;
  /** Copies of each rare dealt this magazine (Shell Swap / Double Barrel caps). */
  rareDealtThisMagazine: Partial<Record<ItemType, number>>;
  /** "Don't Do That" copies dealt across the whole match. */
  ddtDealtTotal: number;
  winner: PlayerId | null;
  /** Mulberry32 RNG state — advancing it is the only source of randomness. */
  rngState: number;
}

// ---------------------------------------------------------------------------
// Actions (server injects `actor` from the authenticated socket)
// ---------------------------------------------------------------------------

export type GameAction =
  | { type: 'SHOOT'; actor: PlayerId; target: PlayerId }
  | {
      type: 'PLAY_ITEM';
      actor: PlayerId;
      item: ItemType;
      target?: PlayerId;
      targets?: [PlayerId, PlayerId];
    }
  | { type: 'REACT_CANCEL'; actor: PlayerId }
  | { type: 'REACT_PASS'; actor: PlayerId }
  | { type: 'REACTION_TIMEOUT' }
  | {
      type: 'PROPOSE_TRADE';
      actor: PlayerId;
      to: PlayerId;
      offerItems: ItemType[];
      offerTokens: number;
      requestItems: ItemType[];
      requestTokens: number;
    }
  | { type: 'RESPOND_TRADE'; actor: PlayerId; accept: boolean }
  | { type: 'CANCEL_TRADE'; actor: PlayerId }
  | { type: 'REDEEM_GRUDGE'; actor: PlayerId; item: ItemType }
  | { type: 'TURN_TIMEOUT' };

// ---------------------------------------------------------------------------
// Events — the animation/broadcast stream. Fields marked "private" are
// stripped per-viewer by redactEventFor().
// ---------------------------------------------------------------------------

export type GunPassReason = 'blank_target' | 'next_seat' | 'go_again';

export type GameEvent =
  | { type: 'MAGAZINE_LOADED'; magazineNumber: number; total: number; live: number; blank: number }
  | { type: 'ITEMS_DEALT'; counts: Record<PlayerId, number> }
  | { type: 'TURN_STARTED'; playerId: PlayerId }
  | {
      type: 'SHOT_FIRED';
      shooter: PlayerId;
      targets: PlayerId[];
      shell: ShellType;
      damagePerTarget: number;
      flat: boolean;
      doubleBarrel: boolean;
      blocked: PlayerId[];
    }
  | { type: 'LIFE_LOST'; playerId: PlayerId; amount: number; remaining: number }
  | { type: 'PLAYER_ELIMINATED'; playerId: PlayerId }
  | { type: 'GUN_PASSED'; from: PlayerId; to: PlayerId; reason: GunPassReason }
  | { type: 'ITEM_PLAYED'; playerId: PlayerId; item: ItemType; target?: PlayerId; targets?: [PlayerId, PlayerId] }
  | { type: 'REACTION_OPENED'; playedBy: PlayerId; item: ItemType }
  | { type: 'ITEM_CANCELED'; playedBy: PlayerId; item: ItemType; canceledBy: PlayerId }
  | { type: 'CHAMBER_PEEKED'; playerId: PlayerId; shell?: ShellType } // shell private to peeker
  | { type: 'PHONE_PEEKED'; playerId: PlayerId; index?: number; shell?: ShellType } // private to peeker
  | { type: 'SHELL_EJECTED'; playerId: PlayerId; shell: ShellType }
  | { type: 'SHELL_SWAPPED'; playerId: PlayerId }
  | { type: 'HEALED'; playerId: PlayerId; amount: number; lives: number }
  | { type: 'HANDCUFFED'; by: PlayerId; target: PlayerId }
  | { type: 'TURN_SKIPPED'; playerId: PlayerId }
  | { type: 'SAW_ACTIVATED'; playerId: PlayerId }
  | { type: 'ITEM_STOLEN'; by: PlayerId; from: PlayerId; item?: ItemType } // item private to the two parties
  | { type: 'GRUDGE_MARKED'; from: PlayerId; to: PlayerId }
  | { type: 'GRUDGE_BANKED'; playerId: PlayerId; against: PlayerId }
  | { type: 'GRUDGE_REDEEMED'; playerId: PlayerId; item: ItemType }
  | { type: 'SHOT_BLOCKED'; playerId: PlayerId }
  | { type: 'FLAT_SHOT'; playerId: PlayerId; against: PlayerId }
  | { type: 'TRADE_PROPOSED'; from: PlayerId; to: PlayerId }
  | { type: 'TRADE_ACCEPTED'; from: PlayerId; to: PlayerId }
  | { type: 'TRADE_DECLINED'; from: PlayerId; to: PlayerId }
  | { type: 'TRADE_CANCELED'; from: PlayerId; to: PlayerId }
  | { type: 'GAME_OVER'; winner: PlayerId };

// ---------------------------------------------------------------------------
// Per-viewer redacted view
// ---------------------------------------------------------------------------

export interface PublicPlayerView {
  id: PlayerId;
  name: string;
  seat: number;
  lives: number;
  maxLives: number;
  eliminated: boolean;
  handcuffed: boolean;
  itemCount: number;
  /** Hands are fully public (Buckshot-style): everyone sees everyone's cards. */
  items: ItemType[];
  grudgeTokens: number;
  shieldActive: boolean;
  connected: boolean;
}

export interface YourView {
  id: PlayerId;
  items: ItemType[];
  knownShells: { index: number; shell: ShellType }[];
  grudgeTokens: number;
}

export interface PendingTradeView {
  from: PlayerId;
  to: PlayerId;
  /** Full contents only visible to the two parties (and spectators). */
  detail: Omit<PendingTrade, 'from' | 'to'> | null;
}

export interface GameView {
  phase: Phase;
  magazineNumber: number;
  turnPlayer: PlayerId;
  players: PublicPlayerView[];
  shellsRemaining: number;
  liveRemaining: number;
  blankRemaining: number;
  shellCursor: number;
  initialTotal: number;
  initialLive: number;
  initialBlank: number;
  grudgeMarks: GrudgeMark[];
  sawActiveFor: PlayerId | null;
  pendingPlay: {
    actor: PlayerId;
    item: ItemType;
    target?: PlayerId;
    targets?: [PlayerId, PlayerId];
    youCanCancel: boolean;
  } | null;
  pendingTrade: PendingTradeView | null;
  you: YourView | null;
  /** Full reveal for eliminated players — the schadenfreude view. */
  spectator: {
    hands: Record<PlayerId, ItemType[]>;
    shellOrder: ShellType[];
  } | null;
  winner: PlayerId | null;
}

export type ActionResult =
  | { ok: true; events: GameEvent[] }
  | { ok: false; error: string };
