/**
 * Mulberry32 PRNG. The 32-bit state lives inside GameState.rngState so a
 * (seed, action-list) pair fully determines a match — the backbone of
 * deterministic replays and tests.
 */

interface HasRng {
  rngState: number;
}

export function nextFloat(state: HasRng): number {
  state.rngState = (state.rngState + 0x6d2b79f5) >>> 0;
  let t = state.rngState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Integer in [0, maxExclusive). */
export function nextInt(state: HasRng, maxExclusive: number): number {
  return Math.floor(nextFloat(state) * maxExclusive);
}

export function pickOne<T>(state: HasRng, arr: readonly T[]): T {
  const item = arr[nextInt(state, arr.length)];
  if (item === undefined) throw new Error('pickOne from empty array');
  return item;
}

export function pickWeighted<T>(state: HasRng, items: readonly T[], weights: readonly number[]): T {
  const total = weights.reduce((a, b) => a + b, 0);
  let roll = nextFloat(state) * total;
  for (let i = 0; i < items.length; i++) {
    roll -= weights[i] ?? 0;
    if (roll <= 0) return items[i] as T;
  }
  return items[items.length - 1] as T;
}

export function shuffleInPlace<T>(state: HasRng, arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = nextInt(state, i + 1);
    const tmp = arr[i] as T;
    arr[i] = arr[j] as T;
    arr[j] = tmp;
  }
  return arr;
}
