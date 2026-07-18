import {
  GRUDGE_CARD_COST,
  SCALING,
  type ActionResult,
  type GameAction,
  type GameEvent,
  type GameState,
  type GunPassReason,
  type ItemType,
  type PlayerFull,
  type PlayerId,
} from '@shellshock/shared';
import { drawItemsForPlayer } from './items';
import { generateMagazine } from './magazine';
import { nextInt, pickOne } from './rng';

// ---------------------------------------------------------------------------
// Construction
// ---------------------------------------------------------------------------

export interface CreateGameConfig {
  players: { id: string; name: string }[];
  seed: number;
}

export interface CreateGameResult {
  state: GameState;
  events: GameEvent[];
}

export function createGame(config: CreateGameConfig): CreateGameResult {
  const count = config.players.length;
  if (count < 2 || count > 5) throw new Error('player count must be 2-5');
  const ids = new Set(config.players.map((p) => p.id));
  if (ids.size !== count) throw new Error('duplicate player ids');
  const playerCount = count as 2 | 3 | 4 | 5;
  const cfg = SCALING[playerCount];

  const players: PlayerFull[] = config.players.map((p, seat) => ({
    id: p.id,
    name: p.name,
    seat,
    lives: cfg.lives,
    maxLives: cfg.lives,
    eliminated: false,
    handcuffed: false,
    grudgeTokens: 0,
    shieldActive: false,
    items: [],
    skipNextDraws: 0,
  }));

  const state: GameState = {
    phase: 'turn',
    playerCount,
    players,
    turnPlayer: '',
    shells: [],
    magazineNumber: 0,
    liveRemaining: 0,
    blankRemaining: 0,
    initialLive: 0,
    initialBlank: 0,
    publicLiveSpent: 0,
    publicBlankSpent: 0,
    shellCursor: 0,
    knownShells: [],
    grudgeMarks: [],
    sawActiveFor: null,
    lastHandcuffTarget: null,
    pendingPlay: null,
    pendingTrade: null,
    tradeCompletedThisTurn: false,
    rareDealtThisMagazine: {},
    ddtDealtTotal: 0,
    winner: null,
    rngState: config.seed >>> 0,
  };

  const events: GameEvent[] = [];
  reload(state, events);
  state.turnPlayer = pickOne(state, players).id;
  events.push({ type: 'TURN_STARTED', playerId: state.turnPlayer });
  return { state, events };
}

export function cloneState(state: GameState): GameState {
  return structuredClone(state);
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

function err(error: string): ActionResult {
  return { ok: false, error };
}

function ok(events: GameEvent[]): ActionResult {
  return { ok: true, events };
}

function getPlayer(state: GameState, id: PlayerId): PlayerFull | undefined {
  return state.players.find((p) => p.id === id);
}

function alivePlayers(state: GameState): PlayerFull[] {
  return state.players.filter((p) => !p.eliminated);
}

function nextLivingSeatAfter(state: GameState, fromId: PlayerId): PlayerFull {
  const from = getPlayer(state, fromId);
  const fromSeat = from ? from.seat : -1;
  const n = state.players.length;
  for (let step = 1; step <= n; step++) {
    const seat = (fromSeat + step) % n;
    const p = state.players.find((q) => q.seat === seat);
    if (p && !p.eliminated) return p;
  }
  throw new Error('no living players');
}

function removeOneItem(player: PlayerFull, item: ItemType): boolean {
  const idx = player.items.indexOf(item);
  if (idx === -1) return false;
  player.items.splice(idx, 1);
  return true;
}

function ownsAllItems(player: PlayerFull, items: ItemType[]): boolean {
  const pool = [...player.items];
  for (const item of items) {
    const idx = pool.indexOf(item);
    if (idx === -1) return false;
    pool.splice(idx, 1);
  }
  return true;
}

function recordKnownShell(state: GameState, viewer: PlayerId, index: number, shell: 'live' | 'blank'): void {
  const existing = state.knownShells.find((k) => k.viewer === viewer && k.index === index);
  if (existing) existing.shell = shell;
  else state.knownShells.push({ viewer, index, shell });
}

function cancelPendingTrade(state: GameState, events: GameEvent[]): void {
  if (state.pendingTrade) {
    events.push({ type: 'TRADE_CANCELED', from: state.pendingTrade.from, to: state.pendingTrade.to });
    state.pendingTrade = null;
  }
}

// ---------------------------------------------------------------------------
// Turn / magazine flow
// ---------------------------------------------------------------------------

function reload(state: GameState, events: GameEvent[]): void {
  state.magazineNumber++;
  state.grudgeMarks = [];
  state.knownShells = [];
  state.shellCursor = 0;
  state.rareDealtThisMagazine = {};
  state.sawActiveFor = null;
  state.publicLiveSpent = 0;
  state.publicBlankSpent = 0;

  const mag = generateMagazine(state);
  state.shells = mag.shells;
  state.liveRemaining = mag.live;
  state.blankRemaining = mag.blank;
  state.initialLive = mag.live;
  state.initialBlank = mag.blank;

  events.push({
    type: 'MAGAZINE_LOADED',
    magazineNumber: state.magazineNumber,
    total: mag.live + mag.blank,
    live: mag.live,
    blank: mag.blank,
  });

  const counts: Record<PlayerId, number> = {};
  for (const p of alivePlayers(state)) {
    counts[p.id] = drawItemsForPlayer(state, p).length;
  }
  events.push({ type: 'ITEMS_DEALT', counts });
}

function startTurn(state: GameState, events: GameEvent[], playerId: PlayerId): void {
  cancelPendingTrade(state, events);
  state.turnPlayer = playerId;
  state.tradeCompletedThisTurn = false;
  events.push({ type: 'TURN_STARTED', playerId });
}

/** Hand the gun to `candidateId`, resolving handcuff skips along the way. */
function passGunTo(
  state: GameState,
  events: GameEvent[],
  fromId: PlayerId,
  candidateId: PlayerId,
  reason: GunPassReason,
): void {
  let current = getPlayer(state, candidateId);
  if (!current) throw new Error('gun passed to unknown player');
  for (let i = 0; i <= state.players.length; i++) {
    if (!current.handcuffed) break;
    current.handcuffed = false;
    events.push({ type: 'TURN_SKIPPED', playerId: current.id });
    current = nextLivingSeatAfter(state, current.id);
  }
  events.push({ type: 'GUN_PASSED', from: fromId, to: current.id, reason });
  startTurn(state, events, current.id);
}

function applyDamage(state: GameState, events: GameEvent[], targetId: PlayerId, amount: number): void {
  const t = getPlayer(state, targetId);
  if (!t || t.eliminated) return;
  const dealt = Math.min(amount, t.lives);
  t.lives -= dealt;
  events.push({ type: 'LIFE_LOST', playerId: targetId, amount: dealt, remaining: t.lives });
  if (t.lives <= 0) eliminate(state, events, t);
}

function eliminate(state: GameState, events: GameEvent[], p: PlayerFull): void {
  p.eliminated = true;
  p.items = [];
  p.grudgeTokens = 0;
  p.shieldActive = false;
  p.handcuffed = false;
  state.grudgeMarks = state.grudgeMarks.filter((m) => m.from !== p.id && m.to !== p.id);
  if (state.pendingTrade && (state.pendingTrade.from === p.id || state.pendingTrade.to === p.id)) {
    cancelPendingTrade(state, events);
  }
  events.push({ type: 'PLAYER_ELIMINATED', playerId: p.id });
}

function checkWin(state: GameState, events: GameEvent[]): boolean {
  const living = alivePlayers(state);
  if (living.length === 1 && state.phase !== 'game_over') {
    state.phase = 'game_over';
    state.winner = (living[0] as PlayerFull).id;
    events.push({ type: 'GAME_OVER', winner: state.winner });
    return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// The shot — heart of the game (design doc §1 turn-resolution table)
// ---------------------------------------------------------------------------

function doShoot(
  state: GameState,
  events: GameEvent[],
  shooterId: PlayerId,
  rawTargets: PlayerId[],
  isDoubleBarrel: boolean,
): void {
  const shooter = getPlayer(state, shooterId) as PlayerFull;
  // Resolve non-self targets first so a double-barrel that kills both the
  // shooter and another player crowns the survivor correctly.
  const targets = [...rawTargets].sort((a, b) => (a === shooterId ? 1 : 0) - (b === shooterId ? 1 : 0));

  const shell = state.shells.shift();
  if (!shell) throw new Error('fired on empty magazine');
  state.shellCursor++;
  if (shell === 'live') {
    state.liveRemaining--;
    state.publicLiveSpent++;
  } else {
    state.blankRemaining--;
    state.publicBlankSpent++;
  }

  // Grudge marks against the shooter resolve NOW (design doc: Grudge system).
  // Reflex shot straight back at a marker -> flat. Anything else -> banked token.
  let flat = false;
  const marksOnShooter = state.grudgeMarks.filter((m) => m.to === shooterId);
  for (const mark of marksOnShooter) {
    if (targets.includes(mark.from)) {
      if (!isDoubleBarrel) {
        flat = true;
        events.push({ type: 'FLAT_SHOT', playerId: shooterId, against: mark.from });
      }
      // Double-barrel including your marker: mark expires, no flat, no bank.
    } else {
      shooter.grudgeTokens++;
      events.push({ type: 'GRUDGE_BANKED', playerId: shooterId, against: mark.from });
    }
  }
  state.grudgeMarks = state.grudgeMarks.filter((m) => m.to !== shooterId);

  // Saw is consumed by the next shot whether it connects or not.
  let damage = shell === 'live' ? 1 : 0;
  if (state.sawActiveFor === shooterId) {
    if (shell === 'live' && !flat) damage = 2;
    state.sawActiveFor = null;
  }

  // Grudge-token shields: block the next shot aimed at you by someone else.
  const blocked: PlayerId[] = [];
  for (const tid of targets) {
    if (tid === shooterId) continue;
    const t = getPlayer(state, tid) as PlayerFull;
    if (t.shieldActive) {
      t.shieldActive = false;
      blocked.push(tid);
    }
  }

  events.push({
    type: 'SHOT_FIRED',
    shooter: shooterId,
    targets,
    shell,
    damagePerTarget: damage,
    flat,
    doubleBarrel: isDoubleBarrel,
    blocked,
  });
  for (const b of blocked) events.push({ type: 'SHOT_BLOCKED', playerId: b });

  if (shell === 'live') {
    for (const tid of targets) {
      if (blocked.includes(tid)) continue;
      applyDamage(state, events, tid, damage);
      if (checkWin(state, events)) return;
    }
  }

  // Shooting at another player plants a grudge mark, live or blank.
  for (const tid of targets) {
    if (tid === shooterId) continue;
    const t = getPlayer(state, tid) as PlayerFull;
    if (t.eliminated) continue;
    if (!state.grudgeMarks.some((m) => m.from === shooterId && m.to === tid)) {
      state.grudgeMarks.push({ from: shooterId, to: tid });
      events.push({ type: 'GRUDGE_MARKED', from: shooterId, to: tid });
    }
  }

  // Flat-shot penalty: the reflex shooter draws one fewer item next reload.
  if (flat) shooter.skipNextDraws = Math.min(shooter.skipNextDraws + 1, 2);

  if (state.shells.length === 0) reload(state, events);

  const firstTarget = targets[0] as PlayerId;
  if (shell === 'blank' && !isDoubleBarrel) {
    if (firstTarget === shooterId) {
      // Self-blank: go again.
      passGunTo(state, events, shooterId, shooterId, 'go_again');
      return;
    }
    if (!blocked.includes(firstTarget)) {
      // Blank at someone else: the gun goes to them.
      passGunTo(state, events, shooterId, firstTarget, 'blank_target');
      return;
    }
  }
  // Live shot, double-barrel result, or blocked blank: next seat in order.
  const next = nextLivingSeatAfter(state, shooterId);
  passGunTo(state, events, shooterId, next.id, 'next_seat');
}

// ---------------------------------------------------------------------------
// Item plays + reaction window
// ---------------------------------------------------------------------------

function validateItemPlay(
  state: GameState,
  actor: PlayerFull,
  item: ItemType,
  target?: PlayerId,
  targets?: [PlayerId, PlayerId],
): string | null {
  switch (item) {
    case 'magnifying_glass':
    case 'ejector':
    case 'shell_swap':
      return null;
    case 'bandage':
      return actor.lives < actor.maxLives ? null : 'already at full health';
    case 'saw':
      return state.sawActiveFor === null ? null : 'a saw is already active';
    case 'phone':
      return state.shells.length >= 2 ? null : 'no shells beyond the chamber';
    case 'handcuffs': {
      if (!target) return 'handcuffs need a target';
      const t = getPlayer(state, target);
      if (!t || t.eliminated) return 'invalid target';
      if (t.id === actor.id) return 'cannot cuff yourself';
      if (t.handcuffed) return 'target is already cuffed';
      if (state.lastHandcuffTarget === t.id) return 'cannot cuff the same player twice in a row';
      return null;
    }
    case 'steal': {
      if (!target) return 'steal needs a target';
      const t = getPlayer(state, target);
      if (!t || t.eliminated) return 'invalid target';
      if (t.id === actor.id) return 'cannot steal from yourself';
      if (t.items.length === 0) return 'target has no items';
      return null;
    }
    case 'double_barrel': {
      if (!targets) return 'double barrel needs two targets';
      const [a, b] = targets;
      if (a === b) return 'targets must be different';
      for (const tid of targets) {
        const t = getPlayer(state, tid);
        if (!t || t.eliminated) return 'invalid target';
      }
      return null;
    }
    case 'dont_do_that':
      return "Don't Do That can only be played in reaction to another card";
  }
}

function resolveItemEffect(
  state: GameState,
  events: GameEvent[],
  actorId: PlayerId,
  item: ItemType,
  target?: PlayerId,
  targets?: [PlayerId, PlayerId],
): void {
  const actor = getPlayer(state, actorId) as PlayerFull;
  switch (item) {
    case 'magnifying_glass': {
      const shell = state.shells[0];
      if (!shell) return;
      recordKnownShell(state, actorId, state.shellCursor, shell);
      events.push({ type: 'CHAMBER_PEEKED', playerId: actorId, shell });
      return;
    }
    case 'bandage': {
      if (actor.lives < actor.maxLives) {
        actor.lives++;
        events.push({ type: 'HEALED', playerId: actorId, amount: 1, lives: actor.lives });
      }
      return;
    }
    case 'ejector': {
      const shell = state.shells.shift();
      if (!shell) return;
      state.shellCursor++;
      if (shell === 'live') {
        state.liveRemaining--;
        state.publicLiveSpent++;
      } else {
        state.blankRemaining--;
        state.publicBlankSpent++;
      }
      events.push({ type: 'SHELL_EJECTED', playerId: actorId, shell });
      if (state.shells.length === 0) reload(state, events);
      return;
    }
    case 'handcuffs': {
      const t = getPlayer(state, target as PlayerId) as PlayerFull;
      t.handcuffed = true;
      state.lastHandcuffTarget = t.id;
      events.push({ type: 'HANDCUFFED', by: actorId, target: t.id });
      return;
    }
    case 'saw': {
      state.sawActiveFor = actorId;
      events.push({ type: 'SAW_ACTIVATED', playerId: actorId });
      return;
    }
    case 'steal': {
      const t = getPlayer(state, target as PlayerId) as PlayerFull;
      if (t.items.length === 0) return; // nothing left by resolve time
      const idx = nextInt(state, t.items.length);
      const stolen = t.items.splice(idx, 1)[0] as ItemType;
      actor.items.push(stolen);
      events.push({ type: 'ITEM_STOLEN', by: actorId, from: t.id, item: stolen });
      return;
    }
    case 'phone': {
      if (state.shells.length < 2) return;
      const rel = 1 + nextInt(state, state.shells.length - 1);
      const shell = state.shells[rel] as 'live' | 'blank';
      const absolute = state.shellCursor + rel;
      recordKnownShell(state, actorId, absolute, shell);
      events.push({ type: 'PHONE_PEEKED', playerId: actorId, index: absolute, shell });
      return;
    }
    case 'shell_swap': {
      const current = state.shells[0];
      if (!current) return;
      const flipped = current === 'live' ? 'blank' : 'live';
      state.shells[0] = flipped;
      if (flipped === 'live') {
        state.liveRemaining++;
        state.blankRemaining--;
      } else {
        state.liveRemaining--;
        state.blankRemaining++;
      }
      // The swap is public, so anyone who knew the chamber now knows the flip.
      for (const k of state.knownShells) {
        if (k.index === state.shellCursor) k.shell = flipped;
      }
      events.push({ type: 'SHELL_SWAPPED', playerId: actorId });
      return;
    }
    case 'double_barrel': {
      doShoot(state, events, actorId, targets as [PlayerId, PlayerId], true);
      return;
    }
    case 'dont_do_that':
      return; // never resolves as a proactive effect
  }
}

function ddtHolders(state: GameState, excludeId: PlayerId): PlayerFull[] {
  return alivePlayers(state).filter((p) => p.id !== excludeId && p.items.includes('dont_do_that'));
}

function resolvePendingPlay(state: GameState, events: GameEvent[]): void {
  const pending = state.pendingPlay;
  if (!pending) return;
  state.pendingPlay = null;
  state.phase = 'turn';
  resolveItemEffect(state, events, pending.actor, pending.item, pending.target, pending.targets);
}

// ---------------------------------------------------------------------------
// Action handlers
// ---------------------------------------------------------------------------

function handleShoot(state: GameState, action: Extract<GameAction, { type: 'SHOOT' }>): ActionResult {
  if (state.phase !== 'turn') return err('not in turn phase');
  if (action.actor !== state.turnPlayer) return err('not your turn');
  const target = getPlayer(state, action.target);
  if (!target || target.eliminated) return err('invalid target');

  const events: GameEvent[] = [];
  cancelPendingTrade(state, events);
  doShoot(state, events, action.actor, [action.target], false);
  return ok(events);
}

function handlePlayItem(state: GameState, action: Extract<GameAction, { type: 'PLAY_ITEM' }>): ActionResult {
  if (state.phase !== 'turn') return err('not in turn phase');
  if (action.actor !== state.turnPlayer) return err('not your turn');
  const actor = getPlayer(state, action.actor);
  if (!actor || actor.eliminated) return err('invalid actor');
  if (!actor.items.includes(action.item)) return err('you do not hold that item');

  const invalid = validateItemPlay(state, actor, action.item, action.target, action.targets);
  if (invalid) return err(invalid);

  const events: GameEvent[] = [];
  cancelPendingTrade(state, events);

  // The card is spent the moment it hits the table — cancelled cards are lost.
  removeOneItem(actor, action.item);
  events.push({
    type: 'ITEM_PLAYED',
    playerId: actor.id,
    item: action.item,
    target: action.target,
    targets: action.targets,
  });

  if (ddtHolders(state, actor.id).length > 0) {
    state.phase = 'reaction';
    state.pendingPlay = {
      actor: actor.id,
      item: action.item,
      target: action.target,
      targets: action.targets,
      passed: [],
    };
    events.push({ type: 'REACTION_OPENED', playedBy: actor.id, item: action.item });
    return ok(events);
  }

  resolveItemEffect(state, events, actor.id, action.item, action.target, action.targets);
  return ok(events);
}

function handleReactCancel(state: GameState, action: Extract<GameAction, { type: 'REACT_CANCEL' }>): ActionResult {
  if (state.phase !== 'reaction' || !state.pendingPlay) return err('nothing to react to');
  const pending = state.pendingPlay;
  if (action.actor === pending.actor) return err('cannot cancel your own card');
  const actor = getPlayer(state, action.actor);
  if (!actor || actor.eliminated) return err('invalid actor');
  if (!actor.items.includes('dont_do_that')) return err("you don't hold Don't Do That");

  removeOneItem(actor, 'dont_do_that');
  const events: GameEvent[] = [
    { type: 'ITEM_CANCELED', playedBy: pending.actor, item: pending.item, canceledBy: actor.id },
  ];
  state.pendingPlay = null;
  state.phase = 'turn'; // the original player's turn continues
  return ok(events);
}

function handleReactPass(state: GameState, action: Extract<GameAction, { type: 'REACT_PASS' }>): ActionResult {
  if (state.phase !== 'reaction' || !state.pendingPlay) return err('nothing to react to');
  const pending = state.pendingPlay;
  const actor = getPlayer(state, action.actor);
  if (!actor || actor.eliminated) return err('invalid actor');
  if (action.actor === pending.actor) return err('you are the one playing the card');
  if (pending.passed.includes(action.actor)) return err('already passed');
  pending.passed.push(action.actor);

  const events: GameEvent[] = [];
  const holders = ddtHolders(state, pending.actor);
  if (holders.every((h) => pending.passed.includes(h.id))) {
    resolvePendingPlay(state, events);
  }
  return ok(events);
}

function handleReactionTimeout(state: GameState): ActionResult {
  if (state.phase !== 'reaction' || !state.pendingPlay) return err('no reaction pending');
  const events: GameEvent[] = [];
  resolvePendingPlay(state, events);
  return ok(events);
}

function handleProposeTrade(state: GameState, action: Extract<GameAction, { type: 'PROPOSE_TRADE' }>): ActionResult {
  if (state.phase !== 'turn') return err('not in turn phase');
  if (action.actor !== state.turnPlayer) return err('trades can only be proposed on your turn');
  if (state.tradeCompletedThisTurn) return err('only one completed trade per turn');
  if (state.pendingTrade) return err('a trade is already on the table');
  const actor = getPlayer(state, action.actor);
  const to = getPlayer(state, action.to);
  if (!actor || actor.eliminated) return err('invalid actor');
  if (!to || to.eliminated || to.id === actor.id) return err('invalid trade partner');
  if (
    action.offerItems.length === 0 &&
    action.offerTokens === 0 &&
    action.requestItems.length === 0 &&
    action.requestTokens === 0
  ) {
    return err('empty trade');
  }
  if (!ownsAllItems(actor, action.offerItems)) return err('you do not hold those items');
  if (action.offerTokens > actor.grudgeTokens) return err('not enough grudge tokens');

  state.pendingTrade = {
    from: actor.id,
    to: to.id,
    offerItems: [...action.offerItems],
    offerTokens: action.offerTokens,
    requestItems: [...action.requestItems],
    requestTokens: action.requestTokens,
  };
  return ok([{ type: 'TRADE_PROPOSED', from: actor.id, to: to.id }]);
}

function handleRespondTrade(state: GameState, action: Extract<GameAction, { type: 'RESPOND_TRADE' }>): ActionResult {
  const trade = state.pendingTrade;
  if (!trade) return err('no trade pending');
  if (action.actor !== trade.to) return err('this trade is not for you');
  const from = getPlayer(state, trade.from) as PlayerFull;
  const to = getPlayer(state, trade.to) as PlayerFull;

  if (!action.accept) {
    state.pendingTrade = null;
    return ok([{ type: 'TRADE_DECLINED', from: trade.from, to: trade.to }]);
  }

  if (!ownsAllItems(to, trade.requestItems)) return err('you do not hold the requested items');
  if (trade.requestTokens > to.grudgeTokens) return err('not enough grudge tokens');
  if (!ownsAllItems(from, trade.offerItems)) return err('proposer no longer holds the offer');
  if (trade.offerTokens > from.grudgeTokens) return err('proposer no longer has those tokens');

  const cap = SCALING[state.playerCount].handCap;
  const fromAfter = from.items.length - trade.offerItems.length + trade.requestItems.length;
  const toAfter = to.items.length - trade.requestItems.length + trade.offerItems.length;
  if (fromAfter > cap || toAfter > cap) return err('trade would overflow a hand');

  for (const item of trade.offerItems) {
    removeOneItem(from, item);
    to.items.push(item);
  }
  for (const item of trade.requestItems) {
    removeOneItem(to, item);
    from.items.push(item);
  }
  from.grudgeTokens += trade.requestTokens - trade.offerTokens;
  to.grudgeTokens += trade.offerTokens - trade.requestTokens;

  state.pendingTrade = null;
  state.tradeCompletedThisTurn = true;
  return ok([{ type: 'TRADE_ACCEPTED', from: trade.from, to: trade.to }]);
}

function handleCancelTrade(state: GameState, action: Extract<GameAction, { type: 'CANCEL_TRADE' }>): ActionResult {
  const trade = state.pendingTrade;
  if (!trade) return err('no trade pending');
  if (action.actor !== trade.from) return err('only the proposer can cancel');
  const events: GameEvent[] = [];
  cancelPendingTrade(state, events);
  return ok(events);
}

function handleRedeemGrudge(state: GameState, action: Extract<GameAction, { type: 'REDEEM_GRUDGE' }>): ActionResult {
  if (state.phase !== 'turn') return err('not in turn phase');
  if (action.actor !== state.turnPlayer) return err('redeem tokens on your own turn');
  const actor = getPlayer(state, action.actor);
  if (!actor || actor.eliminated) return err('invalid actor');
  if (actor.grudgeTokens < GRUDGE_CARD_COST) {
    return err(`need ${GRUDGE_CARD_COST} grudge tokens`);
  }
  if (actor.items.length >= SCALING[state.playerCount].handCap) return err('your hand is full');

  // Spend the tokens for any card of your choice — rarity caps don't apply,
  // this is the reward for banking instead of taking flat revenge.
  actor.grudgeTokens -= GRUDGE_CARD_COST;
  actor.items.push(action.item);
  return ok([{ type: 'GRUDGE_REDEEMED', playerId: actor.id, item: action.item }]);
}

function handleTurnTimeout(state: GameState): ActionResult {
  if (state.phase === 'reaction') return handleReactionTimeout(state);
  if (state.phase !== 'turn') return err('no turn to time out');
  const events: GameEvent[] = [];
  cancelPendingTrade(state, events);
  // AFK policy: the gun answers for you — you shoot yourself.
  doShoot(state, events, state.turnPlayer, [state.turnPlayer], false);
  return ok(events);
}

// ---------------------------------------------------------------------------
// Dispatcher
// ---------------------------------------------------------------------------

export function applyAction(state: GameState, action: GameAction): ActionResult {
  if (state.phase === 'game_over') return err('game is over');
  switch (action.type) {
    case 'SHOOT':
      return handleShoot(state, action);
    case 'PLAY_ITEM':
      return handlePlayItem(state, action);
    case 'REACT_CANCEL':
      return handleReactCancel(state, action);
    case 'REACT_PASS':
      return handleReactPass(state, action);
    case 'REACTION_TIMEOUT':
      return handleReactionTimeout(state);
    case 'PROPOSE_TRADE':
      return handleProposeTrade(state, action);
    case 'RESPOND_TRADE':
      return handleRespondTrade(state, action);
    case 'CANCEL_TRADE':
      return handleCancelTrade(state, action);
    case 'REDEEM_GRUDGE':
      return handleRedeemGrudge(state, action);
    case 'TURN_TIMEOUT':
      return handleTurnTimeout(state);
  }
}
