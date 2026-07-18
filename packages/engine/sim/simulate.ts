/**
 * Headless balance simulator.
 *
 * Runs thousands of matches with heuristic agents that only see their own
 * redacted view (same information a human has), then reports:
 *   - win rate by seat (should be flat: no positional advantage)
 *   - match length distribution (turns until game over)
 *   - item usage counts
 *   - grudge economy (flat shots vs banked tokens)
 *
 * Usage: npm run simulate [-- <matchesPerCount>]
 */
import { GRUDGE_CARD_COST, SCALING } from '@shellshock/shared';
import type { GameAction, GameView, ItemType, PlayerId } from '@shellshock/shared';
import { applyAction, buildView, createGame } from '../src';

const MATCHES = Number(process.argv[2] ?? 2000);
const MAX_ACTIONS = 3000;

interface Tally {
  matches: number;
  winsBySeat: number[];
  totalTurns: number;
  turnsMin: number;
  turnsMax: number;
  itemPlays: Map<ItemType, number>;
  /** Winner's plays vs everyone else's, per item — win-correlated usage. */
  winnerItemPlays: Map<ItemType, number>;
  loserItemPlays: Map<ItemType, number>;
  flatShots: number;
  banked: number;
  cancels: number;
  /** DDT copies dealt across all matches (vs `cancels` actually used). */
  ddtDealt: number;
  /** Wins where the winner was down to 1 life at some point (comebacks). */
  comebackWins: number;
  totalMagazines: number;
  /** Who gets knocked out first, by seat (kingmaker / turn-order check). */
  firstElimBySeat: number[];
  failures: number;
}

function freshTally(n: number): Tally {
  return {
    matches: 0,
    winsBySeat: Array(n).fill(0),
    totalTurns: 0,
    turnsMin: Infinity,
    turnsMax: 0,
    itemPlays: new Map(),
    winnerItemPlays: new Map(),
    loserItemPlays: new Map(),
    flatShots: 0,
    banked: 0,
    cancels: 0,
    ddtDealt: 0,
    comebackWins: 0,
    totalMagazines: 0,
    firstElimBySeat: Array(n).fill(0),
    failures: 0,
  };
}

/** Simple seeded RNG for agent decisions, separate from the game's RNG. */
function agentRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function chamberKnown(view: GameView): 'live' | 'blank' | null {
  const known = view.you?.knownShells.find((k) => k.index === view.shellCursor);
  return known ? known.shell : null;
}

function enemies(view: GameView, meId: PlayerId): { id: PlayerId; lives: number }[] {
  return view.players.filter((p) => !p.eliminated && p.id !== meId).map((p) => ({ id: p.id, lives: p.lives }));
}

/** Fisher-Yates with the agent's rng — kills seat-order bias in tie-breaks. */
function shuffled<T>(arr: T[], rand: () => number): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = out[i] as T;
    out[i] = out[j] as T;
    out[j] = tmp;
  }
  return out;
}

/** Pick a target: prefer low-lives enemies, avoid a flat reflex shot when possible. */
function pickTarget(view: GameView, meId: PlayerId, rand: () => number): PlayerId {
  const myMarkers = new Set(view.grudgeMarks.filter((m) => m.to === meId).map((m) => m.from));
  const candidates = enemies(view, meId);
  const nonMarkers = candidates.filter((c) => !myMarkers.has(c.id));
  const pool = shuffled(nonMarkers.length > 0 ? nonMarkers : candidates, rand);
  pool.sort((a, b) => a.lives - b.lives);
  const first = pool[0] as { id: PlayerId };
  return rand() < 0.75 ? first.id : (pool[Math.floor(rand() * pool.length)] as { id: PlayerId }).id;
}

/** Decide the turn player's next action from their own view only. */
function decide(view: GameView, rand: () => number): GameAction {
  const meId = view.turnPlayer;
  const you = view.you;
  const me = view.players.find((p) => p.id === meId);
  if (!you || !me) return { type: 'SHOOT', actor: meId, target: meId };

  const known = chamberKnown(view);
  const has = (item: ItemType): boolean => you.items.includes(item);
  const foes = enemies(view, meId);

  // Heal when hurt.
  if (has('bandage') && me.lives < me.maxLives && rand() < 0.9) {
    return { type: 'PLAY_ITEM', actor: meId, item: 'bandage' };
  }

  // Learn the chamber if we can.
  if (known === null && has('magnifying_glass') && rand() < 0.9) {
    return { type: 'PLAY_ITEM', actor: meId, item: 'magnifying_glass' };
  }
  // Banked enough grudge tokens: cash them in for a strong card.
  if (
    you.grudgeTokens >= GRUDGE_CARD_COST &&
    you.items.length < SCALING[view.players.length as 2 | 3 | 4 | 5].handCap &&
    rand() < 0.6
  ) {
    const pick = me.lives < me.maxLives ? 'bandage' : 'saw';
    return { type: 'REDEEM_GRUDGE', actor: meId, item: pick };
  }

  // Known blank: free spin.
  if (known === 'blank') {
    return { type: 'SHOOT', actor: meId, target: meId };
  }

  // Known live: hit hard.
  if (known === 'live') {
    if (has('saw') && view.sawActiveFor === null) {
      return { type: 'PLAY_ITEM', actor: meId, item: 'saw' };
    }
    if (has('double_barrel') && foes.length >= 2) {
      const sorted = shuffled(foes, rand).sort((a, b) => a.lives - b.lives);
      return {
        type: 'PLAY_ITEM',
        actor: meId,
        item: 'double_barrel',
        targets: [(sorted[0] as { id: PlayerId }).id, (sorted[1] as { id: PlayerId }).id],
      };
    }
    return { type: 'SHOOT', actor: meId, target: pickTarget(view, meId, rand) };
  }

  // Unknown chamber: odds-based play.
  const pLive = view.shellsRemaining > 0 ? view.liveRemaining / Math.max(view.shellsRemaining, 1) : 0.5;

  if (has('shell_swap') && pLive <= 0.3 && rand() < 0.5) {
    // Likely blank in chamber -> flipping it makes a likely live for a target.
    return { type: 'PLAY_ITEM', actor: meId, item: 'shell_swap' };
  }
  if (has('phone') && view.shellsRemaining >= 2 && rand() < 0.6) {
    return { type: 'PLAY_ITEM', actor: meId, item: 'phone' };
  }
  if (has('steal') && rand() < 0.4) {
    const withItems = shuffled(
      view.players.filter((p) => !p.eliminated && p.id !== meId && p.itemCount > 0),
      rand,
    );
    if (withItems.length > 0) {
      withItems.sort((a, b) => b.itemCount - a.itemCount);
      return { type: 'PLAY_ITEM', actor: meId, item: 'steal', target: (withItems[0] as { id: PlayerId }).id };
    }
  }
  if (has('handcuffs') && rand() < 0.4) {
    const cuffable = shuffled(
      view.players.filter((p) => !p.eliminated && p.id !== meId && !p.handcuffed),
      rand,
    );
    if (cuffable.length > 0) {
      cuffable.sort((a, b) => b.lives - a.lives);
      return { type: 'PLAY_ITEM', actor: meId, item: 'handcuffs', target: (cuffable[0] as { id: PlayerId }).id };
    }
  }
  if (has('ejector') && pLive >= 0.65 && rand() < 0.3) {
    return { type: 'PLAY_ITEM', actor: meId, item: 'ejector' };
  }
  if (has('saw') && pLive >= 0.6 && view.sawActiveFor === null && rand() < 0.6) {
    return { type: 'PLAY_ITEM', actor: meId, item: 'saw' };
  }

  if (pLive <= 0.38 && rand() < 0.85) {
    return { type: 'SHOOT', actor: meId, target: meId };
  }
  return { type: 'SHOOT', actor: meId, target: pickTarget(view, meId, rand) };
}

function runMatch(n: number, seed: number, tally: Tally): void {
  const players = Array.from({ length: n }, (_, i) => ({ id: `s${i}`, name: `Seat ${i}` }));
  const { state } = createGame({ players, seed });
  const rand = agentRng(seed ^ 0x9e3779b9);
  let turns = 0;
  let magazines = 0;
  let firstElimSeat: number | null = null;
  const minLives = new Map<PlayerId, number>();
  const playsBy = new Map<PlayerId, Map<ItemType, number>>();

  for (let i = 0; i < MAX_ACTIONS && state.phase !== 'game_over'; i++) {
    let action: GameAction;
    if (state.phase === 'reaction' && state.pendingPlay) {
      const pending = state.pendingPlay;
      const holder = state.players.find(
        (p) => !p.eliminated && p.id !== pending.actor && p.items.includes('dont_do_that') && !pending.passed.includes(p.id),
      );
      if (!holder) {
        action = { type: 'REACTION_TIMEOUT' };
      } else {
        const isScary = pending.item === 'double_barrel' || pending.item === 'shell_swap' || pending.item === 'saw';
        action =
          isScary && rand() < 0.7
            ? { type: 'REACT_CANCEL', actor: holder.id }
            : { type: 'REACT_PASS', actor: holder.id };
      }
    } else {
      const view = buildView(state, state.turnPlayer);
      action = decide(view, rand);
      if (action.type === 'SHOOT') turns++;
    }

    let res = applyAction(state, action);
    if (!res.ok) {
      // Heuristic picked an illegal move (e.g. re-cuff): fall back to a legal shot.
      res = applyAction(state, { type: 'SHOOT', actor: state.turnPlayer, target: state.turnPlayer });
      if (!res.ok) {
        tally.failures++;
        return;
      }
      turns++;
    }
    for (const e of res.events) {
      if (e.type === 'ITEM_PLAYED') {
        tally.itemPlays.set(e.item, (tally.itemPlays.get(e.item) ?? 0) + 1);
        let mine = playsBy.get(e.playerId);
        if (!mine) playsBy.set(e.playerId, (mine = new Map()));
        mine.set(e.item, (mine.get(e.item) ?? 0) + 1);
      }
      if (e.type === 'FLAT_SHOT') tally.flatShots++;
      if (e.type === 'GRUDGE_BANKED') tally.banked++;
      if (e.type === 'ITEM_CANCELED') tally.cancels++;
      if (e.type === 'MAGAZINE_LOADED') magazines++;
      if (e.type === 'LIFE_LOST') {
        const prev = minLives.get(e.playerId);
        if (prev === undefined || e.remaining < prev) minLives.set(e.playerId, e.remaining);
      }
      if (e.type === 'PLAYER_ELIMINATED' && firstElimSeat === null) {
        firstElimSeat = state.players.find((p) => p.id === e.playerId)?.seat ?? null;
      }
    }
  }

  if (state.phase !== 'game_over' || !state.winner) {
    tally.failures++;
    return;
  }
  const winner = state.winner;
  const winnerSeat = state.players.find((p) => p.id === winner)?.seat ?? 0;
  tally.matches++;
  tally.winsBySeat[winnerSeat] = (tally.winsBySeat[winnerSeat] ?? 0) + 1;
  tally.totalTurns += turns;
  tally.turnsMin = Math.min(tally.turnsMin, turns);
  tally.turnsMax = Math.max(tally.turnsMax, turns);
  tally.totalMagazines += magazines;
  tally.ddtDealt += state.ddtDealtTotal;
  if (minLives.get(winner) === 1) tally.comebackWins++;
  if (firstElimSeat !== null) tally.firstElimBySeat[firstElimSeat] = (tally.firstElimBySeat[firstElimSeat] ?? 0) + 1;
  for (const [pid, plays] of playsBy) {
    const bucket = pid === winner ? tally.winnerItemPlays : tally.loserItemPlays;
    for (const [item, n] of plays) bucket.set(item, (bucket.get(item) ?? 0) + n);
  }
}

let hardFail = false;

for (const n of [2, 3, 4, 5] as const) {
  const tally = freshTally(n);
  for (let seed = 1; seed <= MATCHES; seed++) {
    runMatch(n, seed * 7919 + n, tally);
  }

  const rates = tally.winsBySeat.map((w) => w / Math.max(tally.matches, 1));
  const skew = Math.max(...rates) - Math.min(...rates);
  const avgTurns = tally.totalTurns / Math.max(tally.matches, 1);

  console.log(`\n=== ${n} players — ${tally.matches} matches (${tally.failures} failures) ===`);
  console.log(
    `win rate by seat: ${rates.map((r, i) => `s${i}=${(r * 100).toFixed(1)}%`).join('  ')}  (skew ${(skew * 100).toFixed(1)}pp)`,
  );
  console.log(`turns/match: avg ${avgTurns.toFixed(1)}  min ${tally.turnsMin}  max ${tally.turnsMax}`);
  const mean = rates.reduce((a, b) => a + b, 0) / rates.length;
  const seat0Edge = ((rates[0] ?? 0) - mean) * 100;
  const comebackRate = tally.comebackWins / Math.max(tally.matches, 1);
  const avgMags = tally.totalMagazines / Math.max(tally.matches, 1);
  console.log(
    `seat 0 edge: ${seat0Edge >= 0 ? '+' : ''}${seat0Edge.toFixed(1)}pp vs mean  ·  comeback wins (winner hit 1 life): ${(comebackRate * 100).toFixed(1)}%  ·  magazines/match: ${avgMags.toFixed(1)}`,
  );
  if (n > 2) {
    console.log(
      `first eliminated by seat: ${tally.firstElimBySeat.map((w, i) => `s${i}=${((w / Math.max(tally.matches, 1)) * 100).toFixed(1)}%`).join('  ')}`,
    );
  }
  console.log(`grudges: flat shots ${tally.flatShots}, banked tokens ${tally.banked}, DDT cancels ${tally.cancels}`);
  console.log(`DDT economy: dealt ${tally.ddtDealt}, used ${tally.cancels}`);
  const plays = [...tally.itemPlays.entries()].sort((a, b) => b[1] - a[1]);
  console.log(`item plays: ${plays.map(([k, v]) => `${k}=${v}`).join('  ')}`);
  const impact = [...tally.itemPlays.keys()]
    .map((item) => {
      const w = tally.winnerItemPlays.get(item) ?? 0;
      const l = tally.loserItemPlays.get(item) ?? 0;
      // per-capita: one winner vs (n-1) losers per match
      const ratio = l > 0 ? (w / (l / (n - 1))).toFixed(2) : '—';
      return `${item}=${ratio}`;
    })
    .join('  ');
  console.log(`win-correlated usage (1.00 = neutral): ${impact}`);

  if (tally.failures > 0) {
    console.error(`FAIL: ${tally.failures} matches did not terminate cleanly`);
    hardFail = true;
  }
  if (skew > 0.05) {
    console.error(`WARN/FAIL: seat skew ${(skew * 100).toFixed(1)}pp exceeds 5pp threshold`);
    hardFail = true;
  }
  if (avgTurns < 8 || avgTurns > 80) {
    console.error(`WARN/FAIL: average match length ${avgTurns.toFixed(1)} turns is outside the 8-80 band`);
    hardFail = true;
  }
  if (comebackRate < 0.15) {
    console.error(
      `WARN/FAIL: comeback rate ${(comebackRate * 100).toFixed(1)}% below 15% floor — losing players can't claw back`,
    );
    hardFail = true;
  }
  if (avgMags < 1 || avgMags > 5) {
    console.error(`WARN/FAIL: ${avgMags.toFixed(1)} magazines/match outside the 1-5 pacing band`);
    hardFail = true;
  }
}

if (hardFail) {
  process.exitCode = 1;
} else {
  console.log('\nAll balance thresholds passed.');
}
